import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { StatefulStack } from '../lib/stacks/stateful-stack';
import { checkAccount, parseStage } from '../lib/stage';

const DEV = '111111111111'; // fake accounts
const PROD = '222222222222';

describe('stage', () => {
  it('is dev unless prod is asked for by name', () => {
    expect(parseStage(undefined)).toBe('dev');
    expect(parseStage('prod')).toBe('prod');
    expect(() => parseStage('production')).toThrow('Unknown stage');
  });

  it('accepts credentials of the right account', () => {
    expect(() => checkAccount('dev', DEV, PROD)).not.toThrow();
    expect(() => checkAccount('prod', PROD, PROD)).not.toThrow();
    expect(() => checkAccount('dev', undefined, undefined)).not.toThrow(); // CI without AWS access
  });

  it('stops when the credentials belong to the other account', () => {
    expect(() => checkAccount('dev', PROD, PROD)).toThrow('stage is dev');
    expect(() => checkAccount('prod', DEV, PROD)).toThrow('not for the Prod account');
    expect(() => checkAccount('prod', undefined, PROD)).toThrow('not for the Prod account');
    expect(() => checkAccount('prod', DEV, undefined)).toThrow('not known');
  });
});

describe('stateful stack', () => {
  const synth = (keepData: boolean) => Template.fromStack(new StatefulStack(new cdk.App(), 'Test', {
    env: { account: DEV, region: 'ap-southeast-2' }, logGroupPrefix: 'Test-', webOrigins: [], keepData,
  }));
  // Losing one of these loses patient data, logins, or the key that opens the data
  const DATA = ['AWS::RDS::DBCluster', 'AWS::S3::Bucket', 'AWS::Cognito::UserPool', 'AWS::KMS::Key'];

  it.each(DATA)('keeps every %s in Prod', (type) => {
    const found = Object.values(synth(true).findResources(type));
    expect(found.length).toBeGreaterThan(0);
    for (const r of found) {
      expect(r).toMatchObject({ DeletionPolicy: 'Retain', UpdateReplacePolicy: 'Retain' });
    }
  });

  it('protects the Prod database and users from a delete call, and never empties buckets', () => {
    const prod = synth(true);
    prod.hasResourceProperties('AWS::RDS::DBCluster', { DeletionProtection: true, BackupRetentionPeriod: 7 });
    prod.hasResourceProperties('AWS::Cognito::UserPool', { DeletionProtection: 'ACTIVE' });
    prod.resourceCountIs('Custom::S3AutoDeleteObjects', 0);
  });
});
