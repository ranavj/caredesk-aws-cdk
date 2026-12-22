import { query } from './shared/db';
import { log } from './shared/log';
import { errorResponse } from './shared/http';
import { audit } from './shared/audit';

interface Patient {
  id: number;
  name: string;
  ward: string;
}

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event) => {
  if (!event.callerSub) {
    return { statusCode: 400, body: 'caller identity is required' };
  }
  try {
    const rows = await query<Patient>('SELECT id, name, ward FROM patients ORDER BY id');

    // Record first, then return the list: if the audit write fails, no data leaves
    await audit({
      actorSub: event.callerSub,
      actorRole: event.isAdmin ? 'admin' : 'staff',
      action: 'LIST_PATIENTS',
      target: 'patients',
      result: 'ALLOWED',
      count: rows.length,
    });

    log('INFO', 'list patients ok', { count: rows.length });
    return { statusCode: 200, body: rows };
  } catch (err) {
    return errorResponse(err, 'list patients failed');
  }
};
