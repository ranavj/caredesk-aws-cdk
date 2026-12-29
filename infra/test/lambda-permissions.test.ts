import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { StatefulStack } from '../lib/stacks/stateful-stack';
import { StatelessStack } from '../lib/stacks/stateless-stack';

// Skip esbuild: this test reads the template, it does not run the Lambdas
const app = new cdk.App({
  context: { 'aws:cdk:bundling-stacks': [] },
});
const env = { account: '111111111111', region: 'ap-southeast-2' }; // fake account
const stateful = new StatefulStack(app, 'Stateful', {
  env, logGroupPrefix: 'Test-', webOrigins: ['https://example.com'], keepData: false,
});
const template = Template.fromStack(new StatelessStack(app, 'Stateless', {
  env,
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
}));

type Statement = { Effect: string; Action: string | string[] };
const functions = Object.entries(template.findResources('AWS::Lambda::Function'));
const policies = Object.values(template.findResources('AWS::IAM::Policy'));

/** Every action that the role of this Lambda allows. */
const allowedActions = (fn: (typeof functions)[number][1]): string[] => {
  const roleId = fn.Properties.Role['Fn::GetAtt'][0];
  return policies
    .filter((p) => p.Properties.Roles.some((r: { Ref: string }) => r.Ref === roleId))
    .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[])
    .filter((s) => s.Effect === 'Allow')
    .flatMap((s) => s.Action);
};

it('lets every Lambda that writes audit records put events on the bus', () => {
  // A Lambda that gets the bus name is expected to write to it
  const auditors = functions.filter(([, fn]) => fn.Properties.Environment?.Variables?.AUDIT_BUS_NAME);
  expect(auditors.length).toBeGreaterThan(0); // the filter above must not silently match nothing

  const missing = auditors
    .filter(([, fn]) => !allowedActions(fn).includes('events:PutEvents'))
    .map(([id]) => id);
  expect(missing).toEqual([]);
});

it('watches the log of every Lambda that writes audit records', () => {
  const auditLogs = functions
    .filter(([, fn]) => fn.Properties.Environment?.Variables?.AUDIT_BUS_NAME)
    .map(([, fn]) => fn.Properties.LoggingConfig.LogGroup.Ref);
  const watched = Object.values(template.findResources('AWS::Logs::MetricFilter', {
    Properties: { MetricTransformations: [{ MetricName: 'AuditWriteFailed' }] },
  })).map((f) => f.Properties.LogGroupName.Ref);
  expect(watched.sort()).toEqual(auditLogs.sort());

  template.hasResourceProperties('AWS::CloudWatch::Alarm', {
    Namespace: 'CareDesk/Audit', MetricName: 'AuditWriteFailed', Threshold: 1,
  });
});

// Signing a link works without these, so a missing one shows up only when the browser opens the link
it.each([
  ['GetDownloadUrlFn', ['s3:GetObject', 'kms:Decrypt']],
  ['GetUploadUrlFn', ['s3:PutObject', 'kms:GenerateDataKey']],
])('lets the links signed by %s work', (name, actions) => {
  const matches = functions.filter(([id]) => id.startsWith(name));
  expect(matches).toHaveLength(1);
  expect(allowedActions(matches[0][1])).toEqual(expect.arrayContaining(actions));
});
