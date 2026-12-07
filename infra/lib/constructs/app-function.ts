import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { BundlingOptions, NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import * as path from 'path';

export interface AppFunctionProps {
  /** Handler file name inside lib/lambda, e.g. "read-doc.ts". */
  readonly entry: string;
  /** Key used to encrypt the function's log group. */
  readonly logKey: kms.IKey;
  readonly environment?: Record<string, string>;
  /** Defaults to 10 seconds. */
  readonly timeout?: cdk.Duration;
  readonly vpc?: ec2.IVpc;
  readonly vpcSubnets?: ec2.SubnetSelection;
  readonly securityGroups?: ec2.ISecurityGroup[];
  /** Extra esbuild options, e.g. copying a certificate file into the bundle. */
  readonly bundling?: BundlingOptions;
}

/**
 * Standard CareDesk Lambda: Node 22, 256 MB, bundled with esbuild,
 * and its own KMS-encrypted log group kept for one week.
 * Permissions are NOT added here; each caller grants only what it needs.
 */
export class AppFunction extends NodejsFunction {
  constructor(scope: Construct, id: string, props: AppFunctionProps) {
    // The log group is created in the parent scope because `this` is not available before super()
    const logGroup = new logs.LogGroup(scope, `${id}Logs`, {
      encryptionKey: props.logKey,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    super(scope, id, {
      entry: path.join(__dirname, '..', 'lambda', props.entry),
      runtime: lambda.Runtime.NODEJS_22_X,
      memorySize: 256,
      timeout: props.timeout ?? cdk.Duration.seconds(10),
      environment: props.environment,
      vpc: props.vpc,
      vpcSubnets: props.vpcSubnets,
      securityGroups: props.securityGroups,
      bundling: props.bundling,
      logGroup,
    });
  }
}
