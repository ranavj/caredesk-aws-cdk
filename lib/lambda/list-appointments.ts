import { query } from './shared/db';
import { log } from './shared/log';
import { errorResponse } from './shared/http';
interface Appointment {
  id: number;
  patient: string;
  doctor: string;
  start_time: string;
  status: 'booked' | 'done' | 'cancelled';
}

export const handler = async (event: { date?: string }) => {
  // Default to today's date in UTC (YYYY-MM-DD)
  const day = event.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { statusCode: 400, body: 'date must be in YYYY-MM-DD format' };
  }

  try {
    const rows = await query<Appointment>(
      `SELECT a.id, p.name AS patient, d.name AS doctor, a.start_time, a.status
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d  ON d.id = a.doctor_id
        WHERE a.start_time >= :day AND a.start_time < :day + INTERVAL 1 DAY
        ORDER BY a.start_time`,
      [{ name: 'day', value: { stringValue: day }, typeHint: 'DATE' }],
    );
    log('INFO', 'list appointments ok', { day, count: rows.length });
    return { statusCode: 200, body: rows };
  } catch (err) {
    return errorResponse(err, 'list appointments failed');
  }
};