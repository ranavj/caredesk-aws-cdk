import { extensions, runtime, util, type Context, type AppSyncIdentityCognito } from '@aws-appsync/utils';

type LambdaResult = { statusCode: number; body: unknown };

/** Runs once, when a client subscribes. Identity comes from the verified Cognito token. */
export function request(ctx: Context) {
  const identity = ctx.identity as AppSyncIdentityCognito;
  const groups = identity.groups || [];
  // Admins see every ward: skip the Lambda and set no filter
  if (groups.includes('admin')) {
    runtime.earlyReturn(null);
  }
  return {
    operation: 'Invoke' as const,
    payload: { callerSub: identity.sub },
  };
}

/** Limits this connection to the caller's wards. Every failure path rejects the subscription. */
export function response(ctx: Context) {
  if (ctx.error) {
    util.error('internal error', 'InternalError');
  }
  const { statusCode, body } = ctx.result as LambdaResult;
  if (statusCode !== 200) {
    util.error(`${body}`, statusCode === 503 ? 'Unavailable' : 'InternalError');
  }
  const wards = body as string[];
  // No ward means no access: without this check the client would get every ward
  if (wards.length === 0) {
    util.error('no ward assigned', 'Forbidden');
  }
  extensions.setSubscriptionFilter(
    util.transform.toSubscriptionFilter({ ward: { in: wards } }),
  );
  return null; // a subscription resolver returns no data of its own
}
