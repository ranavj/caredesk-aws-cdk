import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface DeployRoleProps {
  /** The GitHub OIDC provider of this account. */
  readonly providerArn: string;
  /** "owner@ownerId/repo@repoId", as GitHub writes it in the token. */
  readonly repository: string;
  /** GitHub environment that may deploy here, e.g. "production". */
  readonly environment: string;
  /** Our stacks start with this, e.g. "CareDesk-". */
  readonly stackPrefix: string;
}

/**
 * Lets GitHub Actions deploy to this account without access keys.
 *
 * Backend: the role hands over to the roles that `cdk bootstrap` created in this account,
 * and those do the deploy.
 * Website: `npm run deploy` in web/ uses the AWS CLI directly, so the role itself may replace
 * the website files. It has no direct access to patient files or the database.
 */
export class DeployRole extends Construct {
  public readonly role: iam.Role;

  constructor(scope: Construct, id: string, props: DeployRoleProps) {
    super(scope, id);
    const issuer = 'token.actions.githubusercontent.com';

    this.role = new iam.Role(this, 'Role', {
      description: `GitHub Actions: deploy from the ${props.environment} environment`,
      maxSessionDuration: cdk.Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(props.providerArn, {
        // Exact match: a pull request, or a job of another environment, gets no credentials
        StringEquals: {
          [`${issuer}:aud`]: 'sts.amazonaws.com',
          [`${issuer}:sub`]: `repo:${props.repository}:environment:${props.environment}`,
        },
      }),
    });

    // "hnb659fds" is the default name that `cdk bootstrap` puts in its roles
    const { account, region } = cdk.Stack.of(this);
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['sts:AssumeRole'],
      resources: ['deploy', 'file-publishing', 'lookup'].map(
        (name) => `arn:aws:iam::${account}:role/cdk-hnb659fds-${name}-role-${account}-${region}`,
      ),
    }));

    // Website: read the stack outputs (API address, user pool, bucket name)
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['cloudformation:DescribeStacks'],
      resources: [`arn:aws:cloudformation:${region}:${account}:stack/${props.stackPrefix}*/*`],
    }));

    // Website: replace the files. CloudFormation names the bucket after its stack, in lower case.
    // Matching the name keeps this stack independent: in a new account it is deployed first,
    // before the website bucket exists.
    const siteBucket = `arn:aws:s3:::${props.stackPrefix.toLowerCase()}web-*`;
    // Bucket names are global, so also require that the bucket is in our own account
    const conditions = { StringEquals: { 's3:ResourceAccount': account } };
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:ListBucket'], resources: [siteBucket], conditions,
    }));
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['s3:PutObject', 's3:DeleteObject'], resources: [`${siteBucket}/*`], conditions,
    }));

    // Website: clear cached copies. The distribution id is random, so this allows every
    // distribution of the account. The action only makes CloudFront fetch the files again.
    this.role.addToPolicy(new iam.PolicyStatement({
      actions: ['cloudfront:CreateInvalidation'],
      resources: [`arn:aws:cloudfront::${account}:distribution/*`],
    }));

    new cdk.CfnOutput(this, 'RoleArn', { value: this.role.roleArn });
  }
}