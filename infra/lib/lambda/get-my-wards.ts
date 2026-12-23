import { query } from './shared/db';
import { log } from './shared/log';
import { errorResponse } from './shared/http';

// callerSub comes from the resolver (ctx.identity), never from the browser
type Event = { callerSub?: string };

/** Returns the wards assigned to the caller; used to filter live patient updates. */
export const handler = async (event: Event) => {
  if (!event.callerSub) {
    return { statusCode: 400, body: 'caller identity is required' };
  }
  try {
    const rows = await query<{ ward: string }>(
      'SELECT ward FROM staff_wards WHERE user_sub = :sub ORDER BY ward',
      [{ name: 'sub', value: { stringValue: event.callerSub } }],
    );
    const wards = rows.map((row) => row.ward);
    log('INFO', 'get my wards ok', { count: wards.length });
    return { statusCode: 200, body: wards };
  } catch (err) {
    return errorResponse(err, 'get my wards failed');
  }
};