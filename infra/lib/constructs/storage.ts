import * as cdk from 'aws-cdk-lib';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface StorageProps {
  readonly key: kms.IKey;
  /** Web app origins that may upload and download files with a presigned URL (browser CORS). */
  readonly allowedOrigins: string[];
  /** Prod: deleting or replacing the stack must never delete the data. */
  readonly keepData: boolean;
}

/**
 * Encrypted documents bucket and a demo secret.
 */
export class Storage extends Construct {
  public readonly bucket: s3.Bucket;
  public readonly demoSecret: secretsmanager.Secret;
  public readonly anthropicKeySecret: secretsmanager.Secret;

  constructor(scope: Construct, id: string, props: StorageProps) {
    super(scope, id);

    this.bucket = new s3.Bucket(this, 'DocsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: props.key,
      bucketKeyEnabled: true,
      enforceSSL: true,
      removalPolicy: props.keepData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: !props.keepData,
      // Only our web app may upload (PUT) and read downloads (GET) in the browser.
      // CORS gives no access to the files: every request still needs a valid presigned URL.
      // No origins yet (first deploy of a stage, before its web address exists): no rule, so no browser access.
      cors: props.allowedOrigins.length === 0 ? undefined : [{
        allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET],
        allowedOrigins: props.allowedOrigins,
        allowedHeaders: ['content-type'],
        maxAge: 3000, // seconds the browser may cache the preflight answer
      }],
    });

    // Send object events to EventBridge, so the Stateless stack can react to uploads.
    // Set on the L1: the L2 option (eventBridgeEnabled) adds a helper Lambda just to flip this switch.
    const cfnBucket = this.bucket.node.defaultChild as s3.CfnBucket;
    cfnBucket.notificationConfiguration = {
      eventBridgeConfiguration: { eventBridgeEnabled: true },
    };

    // AWS generates the value; it never appears in code
    this.demoSecret = new secretsmanager.Secret(this, 'DemoSecret', {
      description: 'CareDesk practice secret (demo API key)',
      generateSecretString: { passwordLength: 32, excludePunctuation: true },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Anthropic API key for the assistant. CDK creates it with a random placeholder;
    // the real key is put in by hand (CLI/console), so it never appears in code or CloudFormation.
    this.anthropicKeySecret = new secretsmanager.Secret(this, 'AnthropicApiKey', {
      description: 'CareDesk assistant: Anthropic API key (set the value manually)',
      encryptionKey: props.key, // our customer-managed KMS key
      generateSecretString: { passwordLength: 32, excludePunctuation: true },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
  }
}