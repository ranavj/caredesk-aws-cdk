import { audit } from './shared/audit';
import { query } from './shared/db';
import { errorResponse } from './shared/http';
import { log } from './shared/log';
import { denyPatientAccess } from './shared/patient-access';

interface FileRow {
  id: number;
  content_type: 'PDF' | 'JPEG' | 'PNG';
  uploaded_by: string;
  uploaded_at: string; // "2026-12-25 06:29:01", UTC
}

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { patientId?: string; callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event) => {
  const { callerSub, isAdmin } = event;
  const patientId = Number(event.patientId);
  if (!Number.isInteger(patientId) || patientId < 1 || !callerSub) {
    return { statusCode: 400, body: 'valid patientId is required' };
  }

  try {
    const denied = await denyPatientAccess(patientId, { callerSub, isAdmin }, 'LIST_PATIENT_FILES');
    if (denied) return denied;

    // READY only: a link that was never used must not look like a file. Newest 100 are enough for now.
    const rows = await query<FileRow>(
      `SELECT id, content_type, uploaded_by, uploaded_at
         FROM patient_files
        WHERE patient_id = :id AND status = 'READY'
        ORDER BY uploaded_at DESC, id DESC
        LIMIT 100`,
      [{ name: 'id', value: { longValue: patientId } }],
    );

    // Record first, then return the list: if the audit write fails, no data leaves
    await audit({
      actorSub: callerSub,
      actorRole: isAdmin ? 'admin' : 'staff',
      action: 'LIST_PATIENT_FILES',
      target: `patient:${patientId}`,
      result: 'ALLOWED',
      count: rows.length,
    });

    log('INFO', 'list patient files ok', { patientId, count: rows.length });
    return {
      statusCode: 200,
      // The S3 key and other users' ids stay on the server; the UI only needs "was it me?"
      body: rows.map((r) => ({
        id: r.id,
        contentType: r.content_type,
        uploadedByMe: r.uploaded_by === callerSub,
        uploadedAt: `${r.uploaded_at.slice(0, 19).replace(' ', 'T')}Z`,
      })),
    };
  } catch (err) {
    return errorResponse(err, 'list patient files failed');
  }
};
