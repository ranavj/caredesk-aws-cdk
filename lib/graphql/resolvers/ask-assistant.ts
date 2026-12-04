import { util, type Context } from '@aws-appsync/utils';

type Args = { question: string };
type LambdaResult = { statusCode: number; body: unknown };

/** Builds the Lambda event from the GraphQL arguments. */
export function request(ctx: Context<Args>) {
  return {
    operation: 'Invoke' as const,
    payload: { question: ctx.args.question },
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
