import { ExecuteStatementCommand, ExecuteStatementCommandOutput, RDSDataClient, SqlParameter } from '@aws-sdk/client-rds-data';


/** Thrown when the cluster is still resuming after all retries. Callers map it to HTTP 503. */
export class DbUnavailableError extends Error {
  constructor() {
    super('database is resuming');
    this.name = 'DbUnavailableError';
  }
}

const rds = new RDSDataClient({});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MAX_ATTEMPTS = 4;

/**
 * Runs one SQL statement through the Data API.
 * Retries only while a paused cluster resumes; every other error goes to the caller,
 * which decides between 400 and 500.
 */
async function run(sql: string, parameters: SqlParameter[], asJson: boolean): Promise<ExecuteStatementCommandOutput> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rds.send(new ExecuteStatementCommand({
        resourceArn: process.env.CLUSTER_ARN,
        secretArn: process.env.SECRET_ARN,
        database: 'caredesk',
        sql,
        parameters,
        ...(asJson && { formatRecordsAs: 'JSON' }),
      }));
    } catch (err) {
      if ((err as Error).name === 'DatabaseResumingException') {
        if (attempt < MAX_ATTEMPTS) {
          await sleep(6000);
          continue;
        }
        throw new DbUnavailableError(); // still waking up: temporary, not a bug
      }
      throw err;
    }
  }
}

/** SELECT: returns rows typed as T. */
export async function query<T>(sql: string, parameters: SqlParameter[] = []): Promise<T[]> {
  const res = await run(sql, parameters, true);
  return JSON.parse(res.formattedRecords ?? '[]') as T[];
}

/** INSERT / UPDATE: returns affected row count and the auto-increment id (if any). */
export async function execute(sql: string, parameters: SqlParameter[] = []): Promise<{ affected: number; insertId?: number }> {
  const res = await run(sql, parameters, false);
  return {
    affected: res.numberOfRecordsUpdated ?? 0,
    insertId: res.generatedFields?.[0]?.longValue,
  };
}
