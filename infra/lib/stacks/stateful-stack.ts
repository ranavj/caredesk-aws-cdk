import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as events from 'aws-cdk-lib/aws-events';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';
import { Auth } from '../constructs/auth';
import { Database } from '../constructs/database';
import { Encryption } from '../constructs/encryption';
import { Network } from '../constructs/network';
import { Storage } from '../constructs/storage';
import { Audit } from '../constructs/audit';
import { DeniedAccessAlarm } from '../constructs/denied-access-alarm';

export interface StatefulStackProps extends cdk.StackProps {
  /** Log groups starting with this prefix may use the KMS key (covers both stacks). */
  readonly logGroupPrefix: string;
  /** Web app addresses that may upload and download files. */
  readonly webOrigins: string[];
  /** True in Prod: database, files, key and users survive a stack delete or replace. */
  readonly keepData: boolean;
}

/**
 * Long-lived resources that hold data or identity: network, key, bucket, users, database.
 * Changes here are rare and reviewed carefully.
 */
export class StatefulStack extends cdk.Stack {
  public readonly vpc: ec2.IVpc;
  public readonly key: kms.IKey;
  public readonly bucket: s3.IBucket;
  public readonly demoSecret: secretsmanager.ISecret;
  public readonly cluster: rds.IDatabaseCluster;
  public readonly readerSecret: secretsmanager.ISecret;
  public readonly writerSecret: secretsmanager.ISecret;
  public readonly userPool: cognito.IUserPool;
  public readonly anthropicKeySecret: secretsmanager.ISecret;
  public readonly auditBus: events.IEventBus;

  // Fixed on purpose. CDK would otherwise look the zones up in AWS and keep the answer in
  // cdk.context.json, which is not in git, so CI would need extra permissions.
  // Do not change or reorder: subnets, and the database in them, are tied to these zones.
  get availabilityZones(): string[] {
    return ['ap-southeast-2a', 'ap-southeast-2b'];
  }

  constructor(scope: Construct, id: string, props: StatefulStackProps) {
    super(scope, id, props);

    const { keepData } = props;
    const network = new Network(this, 'Network');
    const encryption = new Encryption(this, 'Encryption', { logGroupPrefix: props.logGroupPrefix, keepData });
    const storage = new Storage(this, 'Storage', {
      key: encryption.key,
      allowedOrigins: props.webOrigins,
      keepData,
    });
    const audit = new Audit(this, 'Audit', { key: encryption.key, logGroupPrefix: props.logGroupPrefix });
    new DeniedAccessAlarm(this, 'DeniedAccessAlarm', { auditLogGroup: audit.logGroup });
    const auth = new Auth(this, 'Auth', { bucket: storage.bucket, key: encryption.key, keepData });
    const database = new Database(this, 'Database', { vpc: network.vpc, keepData });

    this.vpc = network.vpc;
    this.key = encryption.key;
    this.bucket = storage.bucket;
    this.demoSecret = storage.demoSecret;
    this.cluster = database.cluster;
    this.readerSecret = database.readerSecret;
    this.writerSecret = database.writerSecret;
    this.userPool = auth.userPool;
    this.anthropicKeySecret = storage.anthropicKeySecret;
    this.auditBus = audit.bus;

    new cdk.CfnOutput(this, 'BucketName', { value: storage.bucket.bucketName });
    new cdk.CfnOutput(this, 'UserPoolId', { value: auth.userPool.userPoolId });
    new cdk.CfnOutput(this, 'WebClientId', { value: auth.webClient.userPoolClientId });
    new cdk.CfnOutput(this, 'IdentityPoolId', { value: auth.identityPool.identityPoolId });
    new cdk.CfnOutput(this, 'DbClusterArn', { value: database.cluster.clusterArn });
    new cdk.CfnOutput(this, 'DbSecretArn', { value: database.adminSecret.secretArn });
    new cdk.CfnOutput(this, 'ReaderSecretArn', { value: database.readerSecret.secretArn });
    new cdk.CfnOutput(this, 'WriterSecretArn', { value: database.writerSecret.secretArn });
    new cdk.CfnOutput(this, 'AnthropicKeySecretArn', { value: storage.anthropicKeySecret.secretArn });
  }
}
