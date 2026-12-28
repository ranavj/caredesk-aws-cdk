import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { GitHubStack } from '../lib/stacks/github-stack';

const template = Template.fromStack(
  new GitHubStack(new cdk.App(), 'Test', {
    repository: 'owner@1/repo@2', stackPrefix: 'CareDesk-',
  }),
);
const roles = Object.values(template.findResources('AWS::IAM::Role'));

it('trusts only pull requests of our own repository, by exact match', () => {
  expect(roles).toHaveLength(1);
  const statements = roles[0].Properties.AssumeRolePolicyDocument.Statement;
  expect(statements).toHaveLength(1);
  expect(statements[0]).toMatchObject({ Effect: 'Allow', Action: 'sts:AssumeRoleWithWebIdentity' });
  // The whole condition block: an extra StringLike or a missing sub must fail this test
  expect(statements[0].Condition).toEqual({
    StringEquals: {
      'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
      'token.actions.githubusercontent.com:sub': 'repo:owner@1/repo@2:pull_request',
    },
  });
});

it('lets pull requests read our stack templates and nothing else', () => {
  const policies = Object.values(template.findResources('AWS::IAM::Policy'));
  expect(policies).toHaveLength(1);
  const statements = policies[0].Properties.PolicyDocument.Statement;
  expect(statements).toHaveLength(1);
  expect(statements[0].Effect).toBe('Allow');
  // Pull request code runs before review: a new action here needs a very good reason
  expect(statements[0].Action).toEqual(['cloudformation:DescribeStacks', 'cloudformation:GetTemplate']);
  expect(JSON.stringify(statements[0].Resource)).toContain(':stack/CareDesk-*/*');

  template.resourceCountIs('AWS::IAM::ManagedPolicy', 0);
  expect(roles[0].Properties.ManagedPolicyArns).toBeUndefined();
  expect(roles[0].Properties.Policies).toBeUndefined();
});
