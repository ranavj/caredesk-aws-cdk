type Level = 'INFO' | 'WARN' | 'ERROR';

/**
 * Structured JSON logging. Never pass PII/PHI (names, document bodies) in `extra`;
 * log ids and counts instead.
 */
export const log = (level: Level, msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ level, msg, ...extra }));
