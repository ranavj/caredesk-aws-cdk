import { util, type Context, type AppSyncIdentityCognito } from '@aws-appsync/utils';

type Args = { question: string };
type LambdaResult = { statusCode: number; body: unknown };

/** Sends the question plus the caller's identity, which comes from the verified Cognito token. */
export function request(ctx: Context<Args>) {
  const identity = ctx.identity as AppSyncIdentityCognito;
  const groups = identity.groups || [];
  return {
    operation: 'Invoke' as const,
    payload: {
      question: ctx.args.question,
      callerSub: identity.sub,
      isAdmin: groups.includes('admin'),
    },
  };
}

// HTTP-style status from the Lambda -> GraphQL error type the client can switch on
const ERROR_TYPES: Record<number, string> = {
  400: 'BadRequest',
  429: 'AssistantBusy',
  503: 'Unavailable',
};

/** Maps the Lambda's { statusCode, body } to the GraphQL result or a GraphQL error. */
export function response(ctx: Context<Args>) {
  if (ctx.error) {
    util.error('internal error', 'InternalError');
  }
  const { statusCode, body } = ctx.result as LambdaResult;
  if (statusCode === 200) {
    return body; // { answer, blocked }
  }
  // Template literal, not String(body): the APPSYNC_JS runtime has no String() function
  util.error(`${body}`, ERROR_TYPES[statusCode] || 'InternalError');
}
