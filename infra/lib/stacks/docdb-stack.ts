import * as cdk from 'aws-cdk-lib';
import * as docdb from 'aws-cdk-lib/aws-docdb';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';
import { AppFunction } from '../constructs/app-function';

export interface DocDbStackProps extends cdk.StackProps {
  readonly vpc: ec2.IVpc;
  readonly key: kms.IKey;
}

/**
 * Temporary, expensive DocumentDB lab. DocumentDB has no Data API and no auto-pause,
 * so the Lambda runs inside the VPC. Deploy, test, then destroy this stack the same day.
 */
export class DocDbStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: DocDbStackProps) {
    super(scope, id, props);
    const { vpc, key } = props;
    const isolated = { subnetType: ec2.SubnetType.PRIVATE_ISOLATED };

    // ---------- Security groups: no outbound by default, every rule is explicit ----------
    const lambdaSg = new ec2.SecurityGroup(this, 'NotesFnSg', {
      vpc, description: 'NotesFn: egress only to DocumentDB and Secrets Manager', allowAllOutbound: false,
    });
    const dbSg = new ec2.SecurityGroup(this, 'DocDbSg', {
      vpc, description: 'DocumentDB: inbound only from NotesFn', allowAllOutbound: false,
    });

    // ---------- DocumentDB cluster (one small instance) ----------
    const cluster = new docdb.DatabaseCluster(this, 'Cluster', {
      engineVersion: '5.0.0',
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MEDIUM),
      instances: 1,
      masterUser: { username: 'caredesk_admin' }, // password generated into Secrets Manager
      vpc,
      vpcSubnets: isolated,
      securityGroup: dbSg,
      storageEncrypted: true,
      deletionProtection: false,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // ---------- Secrets Manager endpoint: private subnets have no internet ----------
        // Created in THIS stack (not vpc.addInterfaceEndpoint, which would place it in the
    // Stateful stack and create a cross-stack cycle with NotesFnSg)
    const secretsEndpoint = new ec2.InterfaceVpcEndpoint(this, 'SecretsEndpoint', {
      vpc,
      service: ec2.InterfaceVpcEndpointAwsService.SECRETS_MANAGER,
      subnets: { subnets: [vpc.isolatedSubnets[0]] }, // one AZ only, to halve the cost
      privateDnsEnabled: true,
      open: false, // do not allow the whole VPC; access is granted below
    });

    // ---------- Notes Lambda inside the VPC ----------
    const notesFn = new AppFunction(this, 'NotesFn', {
      entry: 'notes.ts',
      logKey: key,
      timeout: cdk.Duration.seconds(30),
      environment: { SECRET_ARN: cluster.secret!.secretArn },
      vpc,
      vpcSubnets: isolated,
      securityGroups: [lambdaSg],
      bundling: {
        // Optional driver add-ons we do not use; leaving them out keeps the bundle buildable
        externalModules: ['@aws-sdk/*', 'kerberos', '@mongodb-js/zstd', 'snappy', 'socks',
          'aws4', 'mongodb-client-encryption', 'gcp-metadata'],
        commandHooks: {
          beforeBundling: () => [],
          beforeInstall: () => [],
          // Ship the AWS CA bundle so the driver can verify the TLS certificate
          afterBundling: (inputDir: string, outputDir: string) => [
            `cp ${inputDir}/lib/lambda/certs/global-bundle.pem ${outputDir}/global-bundle.pem`,
          ],
        },
      },
    });
    cluster.secret!.grantRead(notesFn);

    // ---------- Network rules: SG-to-SG only ----------
    cluster.connections.allowDefaultPortFrom(lambdaSg, 'NotesFn to DocumentDB');
    secretsEndpoint.connections.allowDefaultPortFrom(lambdaSg, 'NotesFn to Secrets Manager');

    new cdk.CfnOutput(this, 'NotesFunctionName', { value: notesFn.functionName });
    new cdk.CfnOutput(this, 'DocDbEndpoint', { value: cluster.clusterEndpoint.hostname });
  }
}