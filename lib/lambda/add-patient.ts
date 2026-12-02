import { execute } from './shared/db';
import { log } from './shared/log';
import { errorResponse } from './shared/http';
export const handler = async (event: { name?: string; ward?: string }) => {
  if (!event.name || !event.ward) {
    return { statusCode: 400, body: 'name and ward are required' };
  }

  try {
    // Parameters are sent separately from the SQL text, which prevents SQL injection
    const { insertId } = await execute(
      'INSERT INTO patients (name, ward) VALUES (:name, :ward)',
      [
        { name: 'name', value: { stringValue: event.name } },
        { name: 'ward', value: { stringValue: event.ward } },
      ],
    );
    log('INFO', 'add patient ok', { id: insertId }); // id only, never the name (PII)
    return { statusCode: 201, body: { id: insertId } };
  } catch (err) {
    return errorResponse(err, 'add patient failed');
  }
};
