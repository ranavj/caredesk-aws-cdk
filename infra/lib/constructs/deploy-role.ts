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
}

/**
 * Lets GitHub Actions deploy to this account without access keys.
 *
 * The role cannot change anything by itself. It may only hand over to the roles that
 * `cdk bootstrap` created in this account, and those do the deploy.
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

    new cdk.CfnOutput(this, 'RoleArn', { value: this.role.roleArn });
  }
}