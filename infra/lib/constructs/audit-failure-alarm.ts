import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface AuditFailureAlarmProps {
  /** Every Lambda that writes audit records, by a short name. */
  readonly auditors: Record<string, lambda.Function>;
}

/**
 * Alerts when an audit record could not be written. The app then refuses the request
 * (fail closed), so users are blocked until this is fixed.
 *
 * It watches the Lambda logs, not the audit log: when auditing is broken, the audit log stays empty.
 * The cause is in the same log line, see errorInfo in lambda/shared/log.ts.
 *
 * No notification yet: an organization policy (SCP) blocks sns:CreateTopic in this
 * account, so the alarm state is visible in the CloudWatch console only.
 */
export class AuditFailureAlarm extends Construct {
  constructor(scope: Construct, id: string, props: AuditFailureAlarmProps) {
    super(scope, id);

    // One filter per log group, all counting into the same metric, so one alarm covers them all
    const metric = { metricNamespace: 'CareDesk/Audit', metricName: 'AuditWriteFailed' };
    for (const [name, fn] of Object.entries(props.auditors)) {
      new logs.MetricFilter(this, `${name}Filter`, {
        ...metric,
        logGroup: fn.logGroup,
        metricValue: '1',
        filterPattern: logs.FilterPattern.anyTerm('AuditUnavailableError'),
      });
    }

    const alarm = new cloudwatch.Alarm(this, 'AuditWriteFailed', {
      alarmDescription: 'An audit record could not be written, so requests are refused. '
        + 'Search the Lambda logs for AuditUnavailableError; the same line has the cause.',
      metric: new cloudwatch.Metric({
        namespace: metric.metricNamespace,
        metricName: metric.metricName,
        statistic: 'Sum',
        period: cdk.Duration.minutes(5),
      }),
      threshold: 1, // a failed audit write is never normal
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING, // no failures is the healthy state
    });

    new cdk.CfnOutput(this, 'AlarmName', { value: alarm.alarmName });
  }
}
