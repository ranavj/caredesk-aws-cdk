import { util, type Context, type AppSyncIdentityCognito } from '@aws-appsync/utils';

type Args = { input: { name: string; ward: string } };
type LambdaResult = { statusCode: number; body: unknown };

/** Sends the input plus the caller's identity, which comes from the verified Cognito token. */
export function request(ctx: Context<Args>) {
  const identity = ctx.identity as AppSyncIdentityCognito;
  const groups = identity.groups || [];
  return {
    operation: 'Invoke' as const,
    payload: {
      name: ctx.args.input.name,
      ward: ctx.args.input.ward,
      callerSub: identity.sub,
      isAdmin: groups.includes('admin'),
    },
  };
}

const ERROR_TYPES: Record<number, string> = {
  400: 'BadRequest',
  503: 'Unavailable',
};

/** Lambda returns only { id }; we add name and ward from the input to return a full Patient. */
export function response(ctx: Context<Args>) {
  if (ctx.error) {
    util.error('internal error', 'InternalError');
  }
  const { statusCode, body } = ctx.result as LambdaResult;
  if (statusCode !== 201) {
    util.error(`${body}`, ERROR_TYPES[statusCode] || 'InternalError');
  }
  const { id } = body as { id: number };
  return { id, name: ctx.args.input.name, ward: ctx.args.input.ward };
}