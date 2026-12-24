import * as cdk from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface AuditProps {
  readonly key: kms.IKey;
  /** Must match the KMS key policy prefix for log groups (e.g. "CareDesk-"). */
  readonly logGroupPrefix: string;
}

/**
 * Audit trail: apps send AuditEvent to this bus; a rule copies each one
 * into a long-lived, KMS-encrypted log group. Who-did-what, IDs only (no PHI).
 */
export class Audit extends Construct {
  public readonly bus: events.EventBus;
  public readonly logGroup: logs.ILogGroup;

  constructor(scope: Construct, id: string, props: AuditProps) {
    super(scope, id);

    this.bus = new events.EventBus(this, 'AuditBus', { eventBusName: 'caredesk-audit' });

    const logGroup = new logs.LogGroup(this, 'AuditLogs', {
      logGroupName: `${props.logGroupPrefix}audit`,
      encryptionKey: props.key,
      retention: logs.RetentionDays.TEN_YEARS,  // HIPAA-style records are kept for years
      removalPolicy: cdk.RemovalPolicy.RETAIN,   // survives even cdk destroy
    });
    this.logGroup = logGroup;

    const rule = new events.Rule(this, 'AuditRule', {
      eventBus: this.bus,
      eventPattern: { source: ['caredesk.app'], detailType: ['AuditEvent'] },
    });
    // Plain target (log group ARN). The L2 CloudWatchLogGroup target would add a helper
    // Lambda with logs:PutResourcePolicy on "*"; we write the resource policy ourselves.
    rule.addTarget({ bind: () => ({ arn: logGroup.logGroupArn }) });

    // Only EventBridge, only for this one rule, may write into this log group
    logGroup.addToResourcePolicy(new iam.PolicyStatement({
      principals: [new iam.ServicePrincipal('events.amazonaws.com')],
      actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
      resources: [`${logGroup.logGroupArn}`],
      conditions: { ArnEquals: { 'aws:SourceArn': rule.ruleArn } },
    }));

    // A copy of every audit event that can be replayed later (e.g. into a new store)
    this.bus.archive('AuditArchive', {
      eventPattern: { source: ['caredesk.app'] },
      retention: cdk.Duration.days(365),
    });
  }
}