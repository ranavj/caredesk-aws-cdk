import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { AppFunction } from './app-function';

export interface DataApiFunctionProps {
  /** Handler file name inside lib/lambda. */
  readonly entry: string;
  readonly logKey: kms.IKey;
  readonly cluster: rds.IDatabaseCluster;
  /** DB user credentials; pick the least-privileged user that fits the feature. */
  readonly dbSecret: secretsmanager.ISecret;
}

/**
 * Lambda that talks to Aurora through the Data API (no VPC needed).
 *
 * Least privilege by design:
 * - only rds-data:ExecuteStatement on this cluster (no batch, no transactions)
 * - read access to exactly one DB user secret
 * The SQL it may run is limited by that DB user's grants, not by IAM.
 */
export class DataApiFunction extends AppFunction {
  constructor(scope: Construct, id: string, props: DataApiFunctionProps) {
    super(scope, id, {
      entry: props.entry,
      logKey: props.logKey,
      // Covers a paused DB resuming (~15 s) plus retries
      timeout: cdk.Duration.seconds(30),
      environment: {
        CLUSTER_ARN: props.cluster.clusterArn,
        SECRET_ARN: props.dbSecret.secretArn,
      },
    });

    this.addToRolePolicy(new iam.PolicyStatement({
      actions: ['rds-data:ExecuteStatement'],
      resources: [props.cluster.clusterArn],
    }));
    props.dbSecret.grantRead(this);
  }
}
