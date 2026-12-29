import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as appsync from 'aws-cdk-lib/aws-appsync';
import { Construct } from 'constructs';
import { AppFunction } from '../constructs/app-function';
import { DataApiFunction } from '../constructs/data-api-function';
import { AssistantGuardrail } from '../constructs/assistant-guardrail';
import { AuditFailureAlarm } from '../constructs/audit-failure-alarm';
import { CareDeskApi } from '../constructs/api';

export interface StatelessStackProps extends cdk.StackProps {
  readonly vpc: ec2.IVpc;
  readonly key: kms.IKey;
  readonly bucket: s3.IBucket;
  readonly demoSecret: secretsmanager.ISecret;
  readonly cluster: rds.IDatabaseCluster;
  readonly readerSecret: secretsmanager.ISecret;
  readonly writerSecret: secretsmanager.ISecret;
  readonly userPool: cognito.IUserPool;
  readonly anthropicKeySecret: secretsmanager.ISecret;
  readonly auditBus: events.IEventBus;
}

/**
 * Application code: Lambda functions only. Safe to deploy often;
 * nothing here holds data, so a bad deploy can be rolled back without data loss.
 */
export class StatelessStack extends cdk.Stack {
  /**
   * AppSync endpoint hosts (no https:// or path), used by the web stack's CSP.
   * The endpoint name is not the API id, so take it from the real URLs.
   */
  public readonly graphqlHost: string;
  public readonly realtimeHost: string;

  constructor(scope: Construct, id: string, props: StatelessStackProps) {
    super(scope, id, props);
    const { vpc, key, bucket, demoSecret, cluster, readerSecret, writerSecret, userPool, anthropicKeySecret, auditBus } = props;

    // ---------- Documents (S3) ----------

    const readDocFn = new AppFunction(this, 'ReadDocFn', {
      entry: 'read-doc.ts',
      logKey: key,
      environment: { BUCKET_NAME: bucket.bucketName },
    });
    // Custom statement instead of grantRead: GetObject only, no ListBucket
    readDocFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [bucket.arnForObjects('*')],
    }));
    key.grantDecrypt(readDocFn);

    const writeDocFn = new AppFunction(this, 'WriteDocFn', {
      entry: 'write-doc.ts',
      logKey: key,
      environment: { BUCKET_NAME: bucket.bucketName },
    });
    bucket.grantPut(writeDocFn, 'notes/*');

    const deleteDocFn = new AppFunction(this, 'DeleteDocFn', {
      entry: 'delete-doc.ts',
      logKey: key,
      environment: { BUCKET_NAME: bucket.bucketName },
    });
    bucket.grantDelete(deleteDocFn, 'notes/*');

    // ---------- Secrets demo ----------

    const readSecretFn = new AppFunction(this, 'ReadSecretFn', {
      entry: 'read-secret.ts',
      logKey: key,
      environment: { SECRET_ARN: demoSecret.secretArn },
    });
    demoSecret.grantRead(readSecretFn);

    // ---------- VPC probe (private subnet, egress only to S3) ----------

    const probeSg = new ec2.SecurityGroup(this, 'VpcProbeSg', {
      vpc,
      description: 'VpcProbeFn: egress to S3 only',
      allowAllOutbound: false,
    });
    probeSg.addEgressRule(
      ec2.Peer.prefixList('pl-6ca54005'), // S3 prefix list in ap-southeast-2
      ec2.Port.tcp(443),
      'S3 HTTPS via gateway endpoint',
    );

    const vpcProbeFn = new AppFunction(this, 'VpcProbeFn', {
      entry: 'vpc-probe.ts',
      logKey: key,
      timeout: cdk.Duration.seconds(15),
      environment: { BUCKET_NAME: bucket.bucketName },
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [probeSg],
    });
    vpcProbeFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [bucket.arnForObjects('hello.txt')],
    }));

    key.grantDecrypt(vpcProbeFn);   // objects are SSE-KMS encrypted with this key
    // ---------- Database features (Data API) ----------

    const listPatientsFn = new DataApiFunction(this, 'ListPatientsFn', {
      entry: 'list-patients.ts', logKey: key, cluster, dbSecret: readerSecret,
    });

    listPatientsFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(listPatientsFn); // events:PutEvents on the audit bus only

    // Used by the onPatientAdded subscription to filter live updates by ward
    const getMyWardsFn = new DataApiFunction(this, 'GetMyWardsFn', {
      entry: 'get-my-wards.ts', logKey: key, cluster, dbSecret: readerSecret,
    });

    const addPatientFn = new DataApiFunction(this, 'AddPatientFn', {
      entry: 'add-patient.ts', logKey: key, cluster, dbSecret: writerSecret,
    });
    addPatientFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(addPatientFn); // events:PutEvents on the audit bus only

    const listAppointmentsFn = new DataApiFunction(this, 'ListAppointmentsFn', {
      entry: 'list-appointments.ts', logKey: key, cluster, dbSecret: readerSecret,
    });
    listAppointmentsFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(listAppointmentsFn); // events:PutEvents on the audit bus only

    // ---------- Patient files (presigned URLs) ----------

    // Writer DB user: checks the ward, then saves a PENDING row in patient_files
    const getUploadUrlFn = new DataApiFunction(this, 'GetUploadUrlFn', {
      entry: 'get-upload-url.ts', logKey: key, cluster, dbSecret: writerSecret,
    });
    getUploadUrlFn.addEnvironment('BUCKET_NAME', bucket.bucketName);
    getUploadUrlFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(getUploadUrlFn); // events:PutEvents on the audit bus only

    // The presigned URL carries this role's permission, so allow PUT under patients/ only
    getUploadUrlFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['s3:PutObject'],
      resources: [bucket.arnForObjects('patients/*')],
    }));
    // The bucket is SSE-KMS: S3 asks KMS for a data key on upload, on behalf of the signer.
    // Written by hand (not grantPut) to keep it to one action and avoid editing the key policy.
    getUploadUrlFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['kms:GenerateDataKey'],
      resources: [key.keyArn],
      conditions: {
        StringEquals: { 'kms:ViaService': `s3.${this.region}.amazonaws.com` },
      },
    }));

    // Marks the row READY when the file arrives. It only gets the event, so it needs no S3 or KMS access.
    const markFileReadyFn = new DataApiFunction(this, 'MarkFileReadyFn', {
      entry: 'mark-file-ready.ts', logKey: key, cluster, dbSecret: writerSecret,
    });
    // S3 sends its events to the account's default bus; only files under patients/ match
    new events.Rule(this, 'PatientFileUploadedRule', {
      eventPattern: {
        source: ['aws.s3'],
        detailType: ['Object Created'],
        detail: {
          bucket: { name: [bucket.bucketName] },
          object: { key: events.Match.prefix('patients/') },
        },
      },
      targets: [new targets.LambdaFunction(markFileReadyFn)],
    });

    const listPatientFilesFn = new DataApiFunction(this, 'ListPatientFilesFn', {
      entry: 'list-patient-files.ts', logKey: key, cluster, dbSecret: readerSecret,
    });
    listPatientFilesFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(listPatientFilesFn); // events:PutEvents on the audit bus only

    // Reader DB user: only looks up the file, the patient's ward and staff_wards
    const getDownloadUrlFn = new DataApiFunction(this, 'GetDownloadUrlFn', {
      entry: 'get-download-url.ts', logKey: key, cluster, dbSecret: readerSecret,
    });
    getDownloadUrlFn.addEnvironment('BUCKET_NAME', bucket.bucketName);
    getDownloadUrlFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(getDownloadUrlFn); // events:PutEvents on the audit bus only

    // The presigned URL carries this role's permission, so allow GET under patients/ only
    getDownloadUrlFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [bucket.arnForObjects('patients/*')],
    }));
    // S3 decrypts the file on behalf of the signer; only through S3, never directly
    getDownloadUrlFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['kms:Decrypt'],
      resources: [key.keyArn],
      conditions: {
        StringEquals: { 'kms:ViaService': `s3.${this.region}.amazonaws.com` },
      },
    }));

    // ---------- AI assistant (Bedrock) ----------

    // Guardrail: blocks clinical advice and hides personal data (input and output)
    const guardrail = new AssistantGuardrail(this, 'AssistantGuardrail');

    // Geo inference profile: requests are processed only in Australian regions
    const assistantModelId = 'au.anthropic.claude-haiku-4-5-20251001-v1:0';
    const askAssistantFn = new AppFunction(this, 'AskAssistantFn', {
      entry: 'ask-assistant.ts',
      logKey: key,
      timeout: cdk.Duration.seconds(30),
      environment: {
        MODEL_PROVIDER: 'anthropic', // anthropic | bedrock | mock
        MODEL_ID: 'claude-haiku-5-5',
        ANTHROPIC_KEY_SECRET_ARN: anthropicKeySecret.secretArn,
        GUARDRAIL_ID: guardrail.guardrailId,
        GUARDRAIL_VERSION: guardrail.version,
      },
      // The pinned Bedrock SDK needs its own @smithy/@aws-sdk versions, not the runtime's
      bundling: { bundleAwsSDK: true },
    });
    // Least privilege: only this one profile and the two regional models it routes to
    askAssistantFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
      resources: [
        `arn:${this.partition}:bedrock:${this.region}:${this.account}:inference-profile/${assistantModelId}`,
        `arn:${this.partition}:bedrock:ap-southeast-2::foundation-model/anthropic.claude-haiku-4-5-20251001-v1:0`,
        `arn:${this.partition}:bedrock:ap-southeast-4::foundation-model/anthropic.claude-haiku-4-5-20251001-v1:0`,
      ],
    }));

    askAssistantFn.addEnvironment('AUDIT_BUS_NAME', auditBus.eventBusName);
    auditBus.grantPutEventsTo(askAssistantFn); // events:PutEvents on the audit bus only

    // Only this guardrail, only the check action (no create/update/delete)
    askAssistantFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['bedrock:ApplyGuardrail'],
      resources: [guardrail.guardrailArn],
    }));

    // Read only this one secret. Written by hand instead of grantRead: grantRead would edit the
    // KMS key policy in the Stateful stack and create a cross-stack dependency cycle.
    askAssistantFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['secretsmanager:GetSecretValue'],
      resources: [anthropicKeySecret.secretArn],
    }));
    // Decrypt with our key, but only when the call comes through Secrets Manager
    askAssistantFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['kms:Decrypt'],
      resources: [key.keyArn],
      conditions: {
        StringEquals: { 'kms:ViaService': `secretsmanager.${this.region}.amazonaws.com` },
      },
    }));

    // ---------- Alarms ----------

    new AuditFailureAlarm(this, 'AuditFailureAlarm', {
      auditors: {
        ListPatients: listPatientsFn,
        AddPatient: addPatientFn,
        ListAppointments: listAppointmentsFn,
        GetUploadUrl: getUploadUrlFn,
        ListPatientFiles: listPatientFilesFn,
        GetDownloadUrl: getDownloadUrlFn,
        AskAssistant: askAssistantFn,
      },
    });

    // ---------- GraphQL API (AppSync) ----------

    const api = new CareDeskApi(this, 'Api', {
      userPool,
      assistantFn: askAssistantFn,
      listPatientsFn,
      listAppointmentsFn,
      addPatientFn,
      getUploadUrlFn,
      listPatientFilesFn,
      getDownloadUrlFn,
      getMyWardsFn,
    });

    // ---------- Outputs ----------

    const outputs: Record<string, AppFunction> = {
      ReadDocFunctionName: readDocFn,
      WriteDocFunctionName: writeDocFn,
      DeleteDocFunctionName: deleteDocFn,
      ReadSecretFunctionName: readSecretFn,
      VpcProbeFunctionName: vpcProbeFn,
      ListPatientsFunctionName: listPatientsFn,
      AddPatientFunctionName: addPatientFn,
      ListAppointmentsFunctionName: listAppointmentsFn,
      AskAssistantFunctionName: askAssistantFn,
      GetUploadUrlFunctionName: getUploadUrlFn,
      MarkFileReadyFunctionName: markFileReadyFn,
      ListPatientFilesFunctionName: listPatientFilesFn,
      GetDownloadUrlFunctionName: getDownloadUrlFn,
      GetMyWardsFunctionName: getMyWardsFn,
    };
    for (const [name, fn] of Object.entries(outputs)) {
      new cdk.CfnOutput(this, name, { value: fn.functionName });
    }
    new cdk.CfnOutput(this, 'GuardrailId', { value: guardrail.guardrailId });
    new cdk.CfnOutput(this, 'GuardrailVersion', { value: guardrail.version });
    new cdk.CfnOutput(this, 'GraphqlUrl', { value: api.api.graphqlUrl });
    // "https://<name>.appsync-api.<region>.amazonaws.com/graphql" split on "/" -> index 2 is the host
    const cfnApi = api.api.node.defaultChild as appsync.CfnGraphQLApi;
    this.graphqlHost = cdk.Fn.select(2, cdk.Fn.split('/', cfnApi.attrGraphQlUrl));
    this.realtimeHost = cdk.Fn.select(2, cdk.Fn.split('/', cfnApi.attrRealtimeUrl));
  }
}
