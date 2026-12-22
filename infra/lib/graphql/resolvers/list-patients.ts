import { util, type Context, type AppSyncIdentityCognito } from '@aws-appsync/utils';

type LambdaResult = { statusCode: number; body: unknown };

/** Caller identity comes from the verified Cognito token, so the Lambda can audit who asked. */
export function request(ctx: Context) {
  const identity = ctx.identity as AppSyncIdentityCognito;
  const groups = identity.groups || [];
  return {
    operation: 'Invoke' as const,
    payload: {
      callerSub: identity.sub,
      isAdmin: groups.includes('admin'),
    },
  };
}

/** 200 -> list of patients; 503 (database waking up) -> Unavailable; anything else -> InternalError. */
export function response(ctx: Context) {
  if (ctx.error) {
    util.error('internal error', 'InternalError');
  }
  const { statusCode, body } = ctx.result as LambdaResult;
  if (statusCode === 200) {
    return body; // [{ id, name, ward }]
  }
  util.error(`${body}`, statusCode === 503 ? 'Unavailable' : 'InternalError');
}