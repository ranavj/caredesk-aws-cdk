import { util, type Context, type AppSyncIdentityCognito } from '@aws-appsync/utils';

type Args = { date: string };
type Row = { id: number; patient: string; doctor: string; start_time: string; status: string };
type LambdaResult = { statusCode: number; body: unknown };

/** Sends the date plus the caller's identity, which comes from the verified Cognito token. */
export function request(ctx: Context<Args>) {
  const identity = ctx.identity as AppSyncIdentityCognito;
  const groups = identity.groups || [];
  return {
    operation: 'Invoke' as const,
    payload: {
      date: ctx.args.date,
      callerSub: identity.sub,
      isAdmin: groups.includes('admin'),
    },
  };
}

const ERROR_TYPES: Record<number, string> = {
  400: 'BadRequest',
  503: 'Unavailable',
};

/** Maps DB rows to the GraphQL shape: camelCase, ISO date-time, uppercase enum. */
export function response(ctx: Context<Args>) {
  if (ctx.error) {
    util.error('internal error', 'InternalError');
  }
  const { statusCode, body } = ctx.result as LambdaResult;
  if (statusCode !== 200) {
    util.error(`${body}`, ERROR_TYPES[statusCode] || 'InternalError');
  }
  return (body as Row[]).map((r) => ({
    id: r.id,
    patient: r.patient,
    doctor: r.doctor,
    // "2026-11-28 10:00:00" (stored in UTC) -> "2026-11-28T10:00:00Z"
    startTime: `${r.start_time.replace(' ', 'T')}Z`,
    status: r.status.toUpperCase(), // "booked" -> "BOOKED"
  }));
}