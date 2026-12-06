import { util, type Context } from '@aws-appsync/utils';

type Args = { input: { name: string; ward: string } };
type LambdaResult = { statusCode: number; body: unknown };

/** The Lambda expects { name, ward } at the top level, so we pass the input object as is. */
export function request(ctx: Context<Args>) {
  return {
    operation: 'Invoke' as const,
    payload: ctx.args.input,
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