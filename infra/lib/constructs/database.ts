import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface DatabaseProps {
  readonly vpc: ec2.IVpc;
  /** Prod: deleting or replacing the stack must never delete the data. */
  readonly keepData: boolean;
}

/**
 * Aurora MySQL Serverless v2 cluster with the Data API enabled.
 *
 * Three credentials, one per privilege level:
 * - admin (cluster secret): schema changes and user management only
 * - reader: SELECT only
 * - writer: SELECT / INSERT / UPDATE on app tables, no DELETE
 * The MySQL users and grants are created by scripts/db-users.ts.
 */
export class Database extends Construct {
  public readonly cluster: rds.DatabaseCluster;
  public readonly adminSecret: secretsmanager.ISecret;
  public readonly readerSecret: rds.DatabaseSecret;
  public readonly writerSecret: rds.DatabaseSecret;

  constructor(scope: Construct, id: string, props: DatabaseProps) {
    super(scope, id);

    // Auto-pauses to 0 ACU after 5 idle minutes; max 1 ACU caps the cost
    this.cluster = new rds.DatabaseCluster(this, 'Cluster', {
      engine: rds.DatabaseClusterEngine.auroraMysql({ version: rds.AuroraMysqlEngineVersion.VER_3_10_4 }),
      writer: rds.ClusterInstance.serverlessV2('writer'),
      serverlessV2MinCapacity: 0,
      serverlessV2MaxCapacity: 1,
      serverlessV2AutoPauseDuration: cdk.Duration.minutes(5),
      vpc: props.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      credentials: rds.Credentials.fromGeneratedSecret('caredesk_admin'),
      defaultDatabaseName: 'caredesk',
      storageEncrypted: true,
      enableDataApi: true,
      backup: { retention: cdk.Duration.days(props.keepData ? 7 : 1) },
      deletionProtection: props.keepData,
      removalPolicy: props.keepData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });
    this.adminSecret = this.cluster.secret!;

    this.readerSecret = this.userSecret('ReaderSecret', 'caredesk_reader');
    this.writerSecret = this.userSecret('WriterSecret', 'caredesk_writer');
  }

  /** Generated password for an app DB user, attached to the cluster (adds host/port). */
  private userSecret(id: string, username: string): rds.DatabaseSecret {
    const secret = new rds.DatabaseSecret(this, id, {
      username,
      dbname: 'caredesk',
      masterSecret: this.adminSecret,
    });
    secret.attach(this.cluster);
    return secret;
  }
}
