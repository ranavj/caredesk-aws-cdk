import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { GitHubStack } from '../lib/stacks/github-stack';

const synth = (environment: string, allowPullRequests: boolean) => Template.fromStack(
  new GitHubStack(new cdk.App(), 'Test', {
    repository: 'owner@1/repo@2', stackPrefix: 'CareDesk-', environment, allowPullRequests,
  }),
);
const dev = synth('dev', true);
const prod = synth('production', false);

/** Who may use each role: the exact conditions of its trust policy. */
const trusted = (template: Template) => Object.values(template.findResources('AWS::IAM::Role'))
  .map((role) => {
    const statements = role.Properties.AssumeRolePolicyDocument.Statement;
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatchObject({ Effect: 'Allow', Action: 'sts:AssumeRoleWithWebIdentity' });
    return statements[0].Condition;
  });

/** Every action that the roles of this stack allow. */
const actions = (template: Template) => Object.values(template.findResources('AWS::IAM::Policy'))
  .flatMap((policy) => policy.Properties.PolicyDocument.Statement)
  .flatMap((statement) => statement.Action);

// The whole condition block: an extra StringLike or a missing sub must fail the tests
const only = (subject: string) => ({
  StringEquals: {
    'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
    'token.actions.githubusercontent.com:sub': `repo:owner@1/repo@2:${subject}`,
  },
});

it('Prod trusts only the production environment, never a pull request', () => {
  expect(trusted(prod)).toEqual([only('environment:production')]);
});

it('Dev trusts the dev environment and pull requests', () => {
  const conditions = trusted(dev);
  expect(conditions).toHaveLength(2);
  expect(conditions).toEqual(expect.arrayContaining([only('environment:dev'), only('pull_request')]));
});

it('gives the roles nothing more than they need', () => {
  // Deploy role: hand over to the CDK bootstrap roles, and replace the website files
  const deploy = [
    'cloudformation:DescribeStacks', 'cloudfront:CreateInvalidation',
    's3:DeleteObject', 's3:ListBucket', 's3:PutObject', 'sts:AssumeRole',
  ];
  expect(actions(prod).sort()).toEqual(deploy);
  // Pull request role: read our templates. Its code runs before review, so a new action needs a very good reason
  expect(actions(dev).sort()).toEqual([
    ...deploy, 'cloudformation:DescribeStacks', 'cloudformation:GetTemplate',
  ].sort());
});

it('names every role and stack it may reach, without a plain wildcard', () => {
  for (const template of [dev, prod]) {
    template.resourceCountIs('AWS::IAM::ManagedPolicy', 0);
    for (const role of Object.values(template.findResources('AWS::IAM::Role'))) {
      expect(role.Properties.ManagedPolicyArns).toBeUndefined();
      expect(role.Properties.Policies).toBeUndefined();
    }
    const resources = Object.values(template.findResources('AWS::IAM::Policy'))
      .flatMap((policy) => policy.Properties.PolicyDocument.Statement)
      .flatMap((statement) => statement.Resource)
      .map((resource) => JSON.stringify(resource));
    for (const resource of resources) {
      expect(resource).toMatch(/:role\/cdk-hnb659fds-(deploy|file-publishing|lookup)-role-|:stack\/CareDesk-\*\/\*|:distribution\/\*|^"arn:aws:s3:::caredesk-web-\*(\/\*)?"$/);
    }
  }
});

it('lets the deploy role change files only in the website bucket of its own account', () => {
  for (const template of [dev, prod]) {
    const s3 = Object.values(template.findResources('AWS::IAM::Policy'))
      .flatMap((policy) => policy.Properties.PolicyDocument.Statement)
      .filter((statement) => JSON.stringify(statement.Action).includes('s3:'));
    const condition = { StringEquals: { 's3:ResourceAccount': { Ref: 'AWS::AccountId' } } };
    expect(s3).toEqual([
      { Effect: 'Allow', Action: 's3:ListBucket', Resource: 'arn:aws:s3:::caredesk-web-*', Condition: condition },
      {
        Effect: 'Allow', Action: ['s3:PutObject', 's3:DeleteObject'],
        Resource: 'arn:aws:s3:::caredesk-web-*/*', Condition: condition,
      },
    ]);
  }
});
