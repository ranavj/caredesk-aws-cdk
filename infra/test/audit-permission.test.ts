import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { StatefulStack } from '../lib/stacks/stateful-stack';
import { StatelessStack } from '../lib/stacks/stateless-stack';

// Skip esbuild: this test reads the template, it does not run the Lambdas
const app = new cdk.App({
  context: { 'aws:cdk:bundling-stacks': [], webOrigins: ['https://example.com'] },
});
const env = { account: '111111111111', region: 'ap-southeast-2' }; // fake account
const stateful = new StatefulStack(app, 'Stateful', { env, logGroupPrefix: 'Test-' });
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

/** Role ids whose policy allows events:PutEvents. */
const rolesThatMayAudit = Object.values(template.findResources('AWS::IAM::Policy'))
  .filter((p) => p.Properties.PolicyDocument.Statement.some(
    (s: { Effect: string; Action: string | string[] }) =>
      s.Effect === 'Allow' && [s.Action].flat().includes('events:PutEvents')))
  .flatMap((p) => p.Properties.Roles.map((r: { Ref: string }) => r.Ref));

it('lets every Lambda that writes audit records put events on the bus', () => {
  // A Lambda that gets the bus name is expected to write to it
  const auditors = Object.entries(template.findResources('AWS::Lambda::Function'))
    .filter(([, fn]) => fn.Properties.Environment?.Variables?.AUDIT_BUS_NAME);
  expect(auditors.length).toBeGreaterThan(0); // the filter above must not silently match nothing

  const missing = auditors
    .filter(([, fn]) => !rolesThatMayAudit.includes(fn.Properties.Role['Fn::GetAtt'][0]))
    .map(([id]) => id);
  expect(missing).toEqual([]);
});
