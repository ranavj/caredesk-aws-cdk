 import { util, type Context, type AppSyncIdentityCognito } from '@aws-appsync/utils';

type Args = { input: { patientId: string; contentType: string } };
type LambdaResult = { statusCode: number; body: unknown };

/**
 * Caller identity comes from the verified Cognito token (ctx.identity), never from the input.
 * Even if the browser sends extra fields, the Lambda only gets what we build here.
 */
export function request(ctx: Context<Args>) {
  const identity = ctx.identity as AppSyncIdentityCognito;
  const groups = identity.groups || [];
  return {
    operation: 'Invoke' as const,
    payload: {
      patientId: ctx.args.input.patientId,
      contentType: ctx.args.input.contentType,
      callerSub: identity.sub,
      isAdmin: groups.includes('admin'),
    },
  };
}

const ERROR_TYPES: Record<number, string> = {
  400: 'BadRequest',
  403: 'Forbidden',
  404: 'NotFound',
  503: 'Unavailable',
};

export function response(ctx: Context<Args>) {
  if (ctx.error) {
    util.error('internal error', 'InternalError');
  }
  const { statusCode, body } = ctx.result as LambdaResult;
  if (statusCode !== 200) {
    util.error(`${body}`, ERROR_TYPES[statusCode] || 'InternalError');
  }
  return body; // { uploadUrl, key, expiresAt } matches the UploadUrl type
}