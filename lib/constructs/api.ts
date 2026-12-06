import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import * as appsync from 'aws-cdk-lib/aws-appsync';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { buildSync } from 'esbuild';

/** AppSync runs JavaScript only: bundle a TypeScript resolver into one ESM string at synth time. */
function bundleResolver(file: string): appsync.Code {
  const result = buildSync({
    entryPoints: [path.join(__dirname, '../graphql/resolvers', file)],
    bundle: true,
    write: false,                       // keep the output in memory, no file on disk
    format: 'esm',                      // AppSync expects ES modules (export function ...)
    target: 'esnext',
    platform: 'node',
    external: ['@aws-appsync/utils'],   // provided by the AppSync runtime
    sourcemap: 'inline',                // errors in logs point to the .ts lines
    sourcesContent: false,
  });
  return appsync.Code.fromInline(result.outputFiles[0].text);
}

export interface CareDeskApiProps {
  readonly userPool: cognito.IUserPool;
  readonly assistantFn: lambda.IFunction;
  readonly listPatientsFn: lambda.IFunction;
  readonly listAppointmentsFn: lambda.IFunction;
  readonly addPatientFn: lambda.IFunction;
}

/**
 * GraphQL API (AppSync). Only signed-in Cognito users can call it;
 * per-field group rules live in the schema (@aws_cognito_user_pools).
 */
export class CareDeskApi extends Construct {
  public readonly api: appsync.GraphqlApi;

  constructor(scope: Construct, id: string, props: CareDeskApiProps) {
    super(scope, id);

    this.api = new appsync.GraphqlApi(this, 'Api', {
      name: 'caredesk-api',
      definition: appsync.Definition.fromFile(path.join(__dirname, '../graphql/schema.graphql')),
      authorizationConfig: {
        defaultAuthorization: {
          authorizationType: appsync.AuthorizationType.USER_POOL,
          userPoolConfig: { userPool: props.userPool },
        },
      },
      queryDepthLimit: 5, // reject deeply nested queries (cheap DoS protection)
      // No `logConfig` here on purpose: the L2 then adds a helper Lambda with logs:* on "*"
      // and an AWS managed policy that can write to every log group. We wire logging below.
    });

    // ---------- Logging, least privilege ----------

    // AppSync always writes to this fixed name; creating it ourselves sets retention directly
    const logGroup = new logs.LogGroup(this, 'ApiLogs', {
      logGroupName: `/aws/appsync/apis/${this.api.apiId}`,
      retention: logs.RetentionDays.ONE_MONTH, // default would be forever
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // AppSync may only write log events, and only into this one log group
    const logsRole = new iam.Role(this, 'ApiLogsRole', {
      assumedBy: new iam.ServicePrincipal('appsync.amazonaws.com'),
    });
    logsRole.addToPolicy(new iam.PolicyStatement({
      actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
      resources: [logGroup.logGroupArn],
    }));

    // Escape hatch: set logging on the underlying L1 resource
    const cfnApi = this.api.node.defaultChild as appsync.CfnGraphQLApi;
    cfnApi.logConfig = {
      cloudWatchLogsRoleArn: logsRole.roleArn,
      fieldLogLevel: 'ERROR',      // errors only
      excludeVerboseContent: true, // never log request/response bodies (may contain PII)
    };

    // ---------- Resolvers ----------

    // AppSync gets lambda:InvokeFunction on this one function only
    const assistantDs = this.api.addLambdaDataSource('AssistantDs', props.assistantFn);
    assistantDs.createResolver('AskAssistantResolver', {
      typeName: 'Query',
      fieldName: 'askAssistant',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: bundleResolver('ask-assistant.ts'),
    });

    // AppSync gets lambda:InvokeFunction on ListPatientsFn only
    const patientsDs = this.api.addLambdaDataSource('PatientsDs', props.listPatientsFn);
    patientsDs.createResolver('ListPatientsResolver', {
      typeName: 'Query',
      fieldName: 'listPatients',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: bundleResolver('list-patients.ts'),
    });

    // AppSync gets lambda:InvokeFunction on ListAppointmentsFn only
    const appointmentsDs = this.api.addLambdaDataSource('AppointmentsDs', props.listAppointmentsFn);
    appointmentsDs.createResolver('ListAppointmentsResolver', {
      typeName: 'Query',
      fieldName: 'listAppointments',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: bundleResolver('list-appointments.ts'),
    });

    // AppSync gets lambda:InvokeFunction on AddPatientFn only (the writer Lambda)
    const addPatientDs = this.api.addLambdaDataSource('AddPatientDs', props.addPatientFn);
    addPatientDs.createResolver('AddPatientResolver', {
      typeName: 'Mutation',
      fieldName: 'addPatient',
      runtime: appsync.FunctionRuntime.JS_1_0_0,
      code: bundleResolver('add-patient.ts'),
    });
  }
}
