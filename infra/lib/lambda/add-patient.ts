import type { Context } from 'aws-lambda';
import { execute } from './shared/db';
import { errorInfo, log } from './shared/log';
import { errorResponse } from './shared/http';
import { audit, type AuditEvent } from './shared/audit';

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { name?: string; ward?: string; callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event, context: Context) => {
  if (!event.callerSub) {
    return { statusCode: 400, body: 'caller identity is required' };
  }
  if (!event.name || !event.ward) {
    return { statusCode: 400, body: 'name and ward are required' };
  }

  // Shared by both audit records; requestId links them together
  const who: Pick<AuditEvent, 'actorSub' | 'actorRole' | 'action' | 'requestId'> = {
    actorSub: event.callerSub,
    actorRole: event.isAdmin ? 'admin' : 'staff',
    action: 'ADD_PATIENT',
    requestId: context.awsRequestId,
  };

  try {
    // 1. Record the attempt first: if this fails, nothing is saved (fail closed)
    await audit({ ...who, target: 'patients', result: 'ATTEMPTED' });

    // 2. Save. Parameters are sent separately from the SQL text, which prevents SQL injection
    const { insertId } = await execute(
      'INSERT INTO patients (name, ward) VALUES (:name, :ward)',
      [
        { name: 'name', value: { stringValue: event.name } },
        { name: 'ward', value: { stringValue: event.ward } },
      ],
    );

    // 3. Record the outcome. The patient is already saved, so a failure here must not
    //    reach the user: a retry would create a duplicate. The attempt is on record.
    try {
      await audit({ ...who, target: `patient:${insertId}`, result: 'ALLOWED' });
    } catch (err) {
      log('ERROR', 'add patient outcome audit failed', {
        id: insertId, requestId: context.awsRequestId, ...errorInfo(err),
      });
    }

    log('INFO', 'add patient ok', { id: insertId }); // id only, never the name (PII)
    return { statusCode: 201, body: { id: insertId } };
  } catch (err) {
    return errorResponse(err, 'add patient failed');
  }
};
