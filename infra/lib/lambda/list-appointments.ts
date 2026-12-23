import { query } from './shared/db';
import { log } from './shared/log';
import { errorResponse } from './shared/http';
import { audit } from './shared/audit';

interface Appointment {
  id: number;
  patient: string;
  doctor: string;
  start_time: string;
  status: 'booked' | 'done' | 'cancelled';
}

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { date?: string; callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event) => {
  if (!event.callerSub) {
    return { statusCode: 400, body: 'caller identity is required' };
  }
  // Default to today's date in UTC (YYYY-MM-DD)
  const day = event.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { statusCode: 400, body: 'date must be in YYYY-MM-DD format' };
  }

  try {
    const dayParam = { name: 'day', value: { stringValue: day }, typeHint: 'DATE' as const };

    // Admin sees every appointment; staff see only those of patients in their assigned wards.
    // Filtering in SQL means other wards' rows never leave the database.
    const rows = event.isAdmin
      ? await query<Appointment>(
          `SELECT a.id, p.name AS patient, d.name AS doctor, a.start_time, a.status
             FROM appointments a
             JOIN patients p ON p.id = a.patient_id
             JOIN doctors d  ON d.id = a.doctor_id
            WHERE a.start_time >= :day AND a.start_time < :day + INTERVAL 1 DAY
            ORDER BY a.start_time`,
          [dayParam],
        )
      : await query<Appointment>(
          `SELECT a.id, p.name AS patient, d.name AS doctor, a.start_time, a.status
             FROM appointments a
             JOIN patients p ON p.id = a.patient_id
             JOIN doctors d  ON d.id = a.doctor_id
             JOIN staff_wards sw ON sw.ward = p.ward
            WHERE sw.user_sub = :sub
              AND a.start_time >= :day AND a.start_time < :day + INTERVAL 1 DAY
            ORDER BY a.start_time`,
          [dayParam, { name: 'sub', value: { stringValue: event.callerSub } }],
        );

    // Record first, then return the list: if the audit write fails, no data leaves
    await audit({
      actorSub: event.callerSub,
      actorRole: event.isAdmin ? 'admin' : 'staff',
      action: 'LIST_APPOINTMENTS',
      target: `appointments:${day}`,
      result: 'ALLOWED',
      count: rows.length,
    });

    log('INFO', 'list appointments ok', { day, count: rows.length });
    return { statusCode: 200, body: rows };
  } catch (err) {
    return errorResponse(err, 'list appointments failed');
  }
};