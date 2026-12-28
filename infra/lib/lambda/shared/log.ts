type Level = 'INFO' | 'WARN' | 'ERROR';

/**
 * Structured JSON logging. Never pass PII/PHI (names, document bodies) in `extra`;
 * log ids and counts instead.
 */
export const log = (level: Level, msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ level, msg, ...extra }));

// S3 says "AccessDenied", most other services say "AccessDeniedException"
const ACCESS_DENIED = ['AccessDenied', 'AccessDeniedException'];

/**
 * What is safe to log about an error: its name and the name of its cause.
 * The full message is added only for IAM errors (who, which action, which resource, why).
 * Other messages stay out: a database error can repeat patient data, e.g. "Duplicate entry '<name>'".
 */
export function errorInfo(err: unknown): Record<string, unknown> {
  const error = err as Error;
  const cause = error.cause as Error | undefined;
  const root = cause ?? error;
  return {
    error: error.name,
    ...(cause && { cause: cause.name }),
    ...(ACCESS_DENIED.includes(root.name) && { accessDenied: root.message }),
  };
}
