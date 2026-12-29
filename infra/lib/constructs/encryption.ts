import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';

export interface EncryptionProps {
  /** Log groups whose name starts with this prefix may use the key (e.g. "CareDesk-"). */
  readonly logGroupPrefix: string;
  /** Prod: without this key, encrypted files and logs can never be read again. */
  readonly keepData: boolean;
}

/**
 * Customer-managed KMS key for documents and CloudWatch Logs.
 */
export class Encryption extends Construct {
  public readonly key: kms.Key;

  constructor(scope: Construct, id: string, props: EncryptionProps) {
    super(scope, id);
    const stack = cdk.Stack.of(this);

    this.key = new kms.Key(this, 'DocsKey', {
      alias: 'caredesk/docs',
      description: 'CareDesk key for documents and logs',
      enableKeyRotation: true,
      pendingWindow: cdk.Duration.days(7),
      removalPolicy: props.keepData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    // Allow the CloudWatch Logs service to use the key, only for our log groups
    this.key.addToResourcePolicy(new iam.PolicyStatement({
      sid: 'AllowCloudWatchLogs',
      principals: [new iam.ServicePrincipal(`logs.${stack.region}.amazonaws.com`)],
      actions: ['kms:Encrypt', 'kms:Decrypt', 'kms:ReEncrypt*', 'kms:GenerateDataKey*', 'kms:DescribeKey'],
      resources: ['*'],
      conditions: {
        ArnLike: {
          'kms:EncryptionContext:aws:logs:arn':
            `arn:${stack.partition}:logs:${stack.region}:${stack.account}:log-group:${props.logGroupPrefix}*`,
        },
      },
    }));
  }
}