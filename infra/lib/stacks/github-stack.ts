import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { DeployRole } from '../constructs/deploy-role';

export interface GitHubStackProps extends cdk.StackProps {
  /**
   * The repository as GitHub writes it in its tokens: owner@ownerId/repo@repoId.
   * The numeric ids never change, so nobody can take over access by re-using a deleted name.
   */
  readonly repository: string;
  /** Our stacks start with this, e.g. "CareDesk-". The roles reach only these stacks. */
  readonly stackPrefix: string;

  /** GitHub environment that may deploy to this account: "dev" or "production". */
  readonly environment: string;
  /** False in Prod: pull request code is not reviewed yet, so it gets no way in. */
  readonly allowPullRequests: boolean;
}

/**
 * Lets GitHub Actions sign in to AWS with OIDC: GitHub proves who it is with a signed token
 * and gets temporary credentials. No access key is stored in GitHub.
 */
export class GitHubStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: GitHubStackProps) {
    super(scope, id, props);

    const issuer = 'token.actions.githubusercontent.com';
    const provider = new iam.OidcProviderNative(this, 'GitHubOidc', {
      url: `https://${issuer}`,
      clientIds: ['sts.amazonaws.com'],
    });

    new DeployRole(this, 'Deploy', {
      providerArn: provider.oidcProviderArn,
      repository: props.repository,
      environment: props.environment,
      stackPrefix: props.stackPrefix,
    });

    if (!props.allowPullRequests) return;
    
    // For pull request checks. Each check adds only what it needs.
    // Pull request code is not reviewed yet, so this role must never be able to change anything.
    const pullRequestRole = new iam.Role(this, 'PullRequestRole', {
      description: 'GitHub Actions: pull request checks (read only)',
      maxSessionDuration: cdk.Duration.hours(1), // the lowest value IAM allows
      assumedBy: new iam.WebIdentityPrincipal(provider.oidcProviderArn, {
        // Exact match, no wildcards. Checking only the issuer would let in every GitHub repository.
        StringEquals: {
          [`${issuer}:aud`]: 'sts.amazonaws.com',
          [`${issuer}:sub`]: `repo:${props.repository}:pull_request`,
        },
      }),
    });

    // cdk diff: read the deployed templates of our own stacks. Templates hold resource settings,
    // never secret values or patient data.
    pullRequestRole.addToPolicy(new iam.PolicyStatement({
      actions: ['cloudformation:DescribeStacks', 'cloudformation:GetTemplate'],
      resources: [this.formatArn({
        service: 'cloudformation', resource: 'stack', resourceName: `${props.stackPrefix}*/*`,
      })],
    }));

    new cdk.CfnOutput(this, 'PullRequestRoleArn', { value: pullRequestRole.roleArn });
  }
}
