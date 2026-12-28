import { audit, type AuditAction } from './audit';
import { query } from './db';
import { log } from './log';

/** Who is asking. Both values come from the verified Cognito token, never from the browser. */
export interface Caller {
  callerSub: string;
  isAdmin?: boolean;
}

/**
 * Checks that the caller may work with this patient: admin always, staff only in their own wards.
 * Returns the response to send back when access is refused (already audited), or undefined if allowed.
 */
export async function denyPatientAccess(
  patientId: number,
  caller: Caller,
  action: AuditAction,
  target = `patient:${patientId}`, // what the audit record points at
) {
  const denied = (reason: 'NOT_FOUND' | 'OTHER_WARD') => audit({
    actorSub: caller.callerSub,
    actorRole: caller.isAdmin ? 'admin' : 'staff',
    action,
    target,
    result: 'DENIED',
    reason,
  });

  const [patient] = await query<{ ward: string }>(
    'SELECT ward FROM patients WHERE id = :id',
    [{ name: 'id', value: { longValue: patientId } }],
  );
  // Staff get the same 403 for "no such patient" and "other ward",
  // so they cannot probe which patient ids exist (enumeration)
  if (!patient) {
    await denied('NOT_FOUND');
    return caller.isAdmin
      ? { statusCode: 404, body: 'patient not found' }
      : { statusCode: 403, body: 'not allowed for this patient' };
  }
  if (caller.isAdmin) return undefined;

  const wards = await query<{ ward: string }>(
    'SELECT ward FROM staff_wards WHERE user_sub = :sub AND ward = :ward',
    [
      { name: 'sub', value: { stringValue: caller.callerSub } },
      { name: 'ward', value: { stringValue: patient.ward } },
    ],
  );
  if (wards.length === 0) {
    log('WARN', 'patient access denied', { action, patientId });
    await denied('OTHER_WARD');
    return { statusCode: 403, body: 'not allowed for this patient' };
  }
  return undefined;
}
