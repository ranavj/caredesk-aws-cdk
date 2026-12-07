import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';
import { ExecuteStatementCommand, RDSDataClient, SqlParameter } from '@aws-sdk/client-rds-data';

// Uses the AWS_PROFILE / AWS_REGION of the current shell (caredesk-dev, ap-southeast-2)
const cfn = new CloudFormationClient({});
const rds = new RDSDataClient({});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const STATEFUL_STACK = 'CareDesk-Stateful';

/** Reads the outputs of a deployed stack as a { key: value } map. */
export async function stackOutputs(stackName: string): Promise<Record<string, string>> {
  const res = await cfn.send(new DescribeStacksCommand({ StackName: stackName }));
  const outputs = res.Stacks?.[0]?.Outputs ?? [];
  return Object.fromEntries(outputs.map((o) => [o.OutputKey!, o.OutputValue!]));
}

/**
 * SQL runner bound to one cluster and one secret (normally the admin secret).
 * Waits for a paused cluster to resume instead of failing.
 */
export function sqlRunner(clusterArn: string, secretArn: string) {
  return async function sql<T = Record<string, unknown>>(statement: string, parameters: SqlParameter[] = []): Promise<T[]> {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await rds.send(new ExecuteStatementCommand({
          resourceArn: clusterArn,
          secretArn,
          database: 'caredesk',
          sql: statement,
          parameters,
          formatRecordsAs: 'JSON',
        }));
        return JSON.parse(res.formattedRecords ?? '[]') as T[];
      } catch (err) {
        if ((err as Error).name === 'DatabaseResumingException' && attempt < 6) {
          console.log('  database is resuming, waiting 10 s...');
          await sleep(10_000);
          continue;
        }
        throw err;
      }
    }
  };
}
