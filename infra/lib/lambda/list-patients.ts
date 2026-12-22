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
    // Admin sees every patient; staff see only patients in their assigned wards.
    // Filtering in SQL means other wards' rows never leave the database.
    const rows = event.isAdmin
      ? await query<Patient>('SELECT id, name, ward FROM patients ORDER BY id')
      : await query<Patient>(
          `SELECT p.id, p.name, p.ward
             FROM patients p
             JOIN staff_wards sw ON sw.ward = p.ward
            WHERE sw.user_sub = :sub
            ORDER BY p.id`,
          [{ name: 'sub', value: { stringValue: event.callerSub } }],
        );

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
