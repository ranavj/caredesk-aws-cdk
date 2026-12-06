import { util, type Context } from '@aws-appsync/utils';

type LambdaResult = { statusCode: number; body: unknown };

/** listPatients takes no arguments, so the Lambda gets an empty event. */
export function request(_ctx: Context) {
  return {
    operation: 'Invoke' as const,
    payload: {},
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