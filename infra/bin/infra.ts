#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { StatefulStack } from '../lib/stacks/stateful-stack';
import { StatelessStack } from '../lib/stacks/stateless-stack';
import { DocDbStack } from '../lib/stacks/docdb-stack';
import { WebStack } from '../lib/stacks/web-stack';
import { GitHubStack } from '../lib/stacks/github-stack';
import { checkAccount, parseStage, readProdAccount } from '../lib/stage';

const app = new cdk.App();

// Dev unless `-c stage=prod` is given. Stops here if the credentials are for the other account.
const stage = parseStage(app.node.tryGetContext('stage'));
checkAccount(stage, process.env.CDK_DEFAULT_ACCOUNT, readProdAccount());
const isProd = stage === 'prod';

// Region is pinned (prefix lists, AZs and Bedrock profiles are Sydney-specific).
// The account comes from the CLI profile, so no account ID is hardcoded in the repo.
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-southeast-2' };
const prefix = 'CareDesk';

const stateful = new StatefulStack(app, `${prefix}-Stateful`, {
  env,
  logGroupPrefix: `${prefix}-`,
  webOrigins: app.node.getContext('webOrigins')[stage],
  keepData: isProd,
  terminationProtection: isProd, // CloudFormation refuses to delete the stack
  description: 'CareDesk long-lived resources: network, KMS, S3, Cognito, Aurora',
});

const stateless = new StatelessStack(app, `${prefix}-Stateless`, {
  env,
  description: 'CareDesk Lambda functions',
  vpc: stateful.vpc,
  key: stateful.key,
  bucket: stateful.bucket,
  demoSecret: stateful.demoSecret,
  cluster: stateful.cluster,
  readerSecret: stateful.readerSecret,
  writerSecret: stateful.writerSecret,
  userPool: stateful.userPool,
  anthropicKeySecret: stateful.anthropicKeySecret,
  auditBus: stateful.auditBus,
});

new WebStack(app, `${prefix}-Web`, {
  env,
  description: 'CareDesk Angular app: private S3 bucket behind CloudFront',
  graphqlHost: stateless.graphqlHost,
  realtimeHost: stateless.realtimeHost,
  uploadHost: stateful.bucket.bucketRegionalDomainName,
});

// Dev only: code in a pull request is not reviewed yet, so it gets no way into Prod
if (!isProd) {
  new GitHubStack(app, `${prefix}-GitHub`, {
    env,
    description: 'CareDesk: lets GitHub Actions sign in to AWS without access keys (OIDC)',
    // From https://api.github.com/repos/ranavj/caredesk-aws-cdk (owner.id and id); both are public
    repository: 'ranavj@8434649/caredesk-aws-cdk@1480739389',
    stackPrefix: `${prefix}-`,
  });
}

// Temporary, paid lab: only synthesized when run with `-c docdb=true`
if (app.node.tryGetContext('docdb') === 'true') {
  new DocDbStack(app, `${prefix}-DocDb`, {
    env,
    description: 'CareDesk DocumentDB lab (temporary, destroy after use)',
    vpc: stateful.vpc,
    key: stateful.key,
  });
}

cdk.Tags.of(app).add('project', 'caredesk');
if (isProd) cdk.Tags.of(app).add('stage', 'prod');
