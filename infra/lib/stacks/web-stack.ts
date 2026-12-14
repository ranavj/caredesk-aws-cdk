import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { WebHosting } from '../constructs/web-hosting';

export interface WebStackProps extends cdk.StackProps {
  /** AppSync endpoint hosts the app talks to; the only API hosts allowed by the CSP. */
  readonly graphqlHost: string;
  readonly realtimeHost: string;
  /** Docs bucket host; the browser PUTs files there with a presigned URL. */
  readonly uploadHost: string;
}

/**
 * Frontend hosting only. Separate from the backend so a UI deploy never touches Lambda or data,
 * and this stack can be destroyed and recreated at any time.
 */
export class WebStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);

    const site = new WebHosting(this, 'Site', {
      graphqlHost: props.graphqlHost,
      realtimeHost: props.realtimeHost,
      uploadHost: props.uploadHost,
    });

    new cdk.CfnOutput(this, 'SiteBucketName', { value: site.bucket.bucketName });
    new cdk.CfnOutput(this, 'DistributionId', { value: site.distribution.distributionId });
    new cdk.CfnOutput(this, 'SiteUrl', { value: `https://${site.distribution.distributionDomainName}` });
  }
}
