import { query } from './shared/db';
import { log } from './shared/log';
import { errorResponse } from './shared/http';
interface Patient {
  id: number;
  name: string;
  ward: string;
}

export const handler = async () => {
  try {
    const rows = await query<Patient>('SELECT id, name, ward FROM patients ORDER BY id');
    log('INFO', 'list patients ok', { count: rows.length });
    return { statusCode: 200, body: rows };
  } catch (err) {
    return errorResponse(err, 'list patients failed');
  }
};
