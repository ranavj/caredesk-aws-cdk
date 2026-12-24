import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface DeniedAccessAlarmProps {
  readonly auditLogGroup: logs.ILogGroup;
}

/**
 * Alerts when patient access is denied many times in a short window, which can mean
 * someone is trying patient ids one by one (enumeration).
 * The count covers all users together; the audit log shows who it was.
 *
 * No notification yet: an organization policy (SCP) blocks sns:CreateTopic in this
 * account, so the alarm state is visible in the CloudWatch console only.
 */
export class DeniedAccessAlarm extends Construct {
  constructor(scope: Construct, id: string, props: DeniedAccessAlarmProps) {
    super(scope, id);

    // Count access denials only. Blocked assistant questions are normal use, not an attack.
    const filter = new logs.MetricFilter(this, 'DeniedAccessFilter', {
      logGroup: props.auditLogGroup,
      metricNamespace: 'CareDesk/Audit',
      metricName: 'DeniedPatientAccess',
      metricValue: '1',
      filterPattern: logs.FilterPattern.literal(
        '{ ($.detail.result = "DENIED") && (($.detail.reason = "OTHER_WARD") || ($.detail.reason = "NOT_FOUND")) }',
      ),
    });

    const alarm = new cloudwatch.Alarm(this, 'DeniedAccessSpike', {
      alarmDescription: 'Patient access denied 5 or more times in 5 minutes. Check the audit log for the actor.',
      metric: filter.metric({ statistic: 'Sum', period: cdk.Duration.minutes(5) }),
      threshold: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING, // no denials is the healthy state
    });

    new cdk.CfnOutput(this, 'AlarmName', { value: alarm.alarmName });
  }
}
