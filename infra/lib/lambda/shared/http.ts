import { AuditUnavailableError } from './audit';
import { DbUnavailableError } from './db';
import { errorInfo, log } from './log';

/**
 * Maps an error to an HTTP-style response.
 * - DbUnavailableError -> 503 + Retry-After (temporary; the client should retry)
 * - AuditUnavailableError -> 503 (fail closed: no audit record means no access)
 * - anything else      -> 500 (a real bug; details stay in the logs)
 */
export function errorResponse(err: unknown, msg: string) {
  if (err instanceof DbUnavailableError) {
    log('WARN', msg, errorInfo(err));
    return {
      statusCode: 503,
      headers: { 'Retry-After': '30' },
      body: 'database is starting, please retry shortly',
    };
  }
  if (err instanceof AuditUnavailableError) {
    log('ERROR', msg, errorInfo(err));
    return { statusCode: 503, body: 'service temporarily unavailable, please retry' };
  }
  log('ERROR', msg, errorInfo(err));
  return { statusCode: 500, body: 'internal error' };
}