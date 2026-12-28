import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { audit } from './shared/audit';
import { query } from './shared/db';
import { errorResponse } from './shared/http';
import { log } from './shared/log';
import { denyPatientAccess } from './shared/patient-access';

const s3 = new S3Client({});
const BUCKET = process.env.BUCKET_NAME!;
const EXPIRES_IN_SECONDS = 60; // short: anyone who has the link can read the file

// Staff get this same answer for "no such file" and "other ward", so they cannot probe file ids
const NOT_ALLOWED = { statusCode: 403, body: 'not allowed for this file' };

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { fileId?: string; callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event) => {
  const { callerSub, isAdmin } = event;
  const fileId = Number(event.fileId);
  if (!Number.isInteger(fileId) || fileId < 1 || !callerSub) {
    return { statusCode: 400, body: 'valid fileId is required' };
  }

  const auditBase = {
    actorSub: callerSub,
    actorRole: isAdmin ? 'admin' : 'staff',
    action: 'GET_DOWNLOAD_URL',
    target: `file:${fileId}`,
  } as const;

  try {
    // The browser sends only a file id; the owner and the S3 key come from the database
    const [file] = await query<{ patient_id: number; s3_key: string }>(
      "SELECT patient_id, s3_key FROM patient_files WHERE id = :id AND status = 'READY'",
      [{ name: 'id', value: { longValue: fileId } }],
    );
    if (!file) {
      await audit({ ...auditBase, result: 'DENIED', reason: 'NOT_FOUND' });
      return isAdmin ? { statusCode: 404, body: 'file not found' } : NOT_ALLOWED;
    }

    const denied = await denyPatientAccess(
      file.patient_id, { callerSub, isAdmin }, auditBase.action, auditBase.target,
    );
    if (denied) return NOT_ALLOWED;

    const extension = file.s3_key.split('.').pop();
    const url = await getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: BUCKET,
        Key: file.s3_key,
        // Always save, never open in the browser: a disguised HTML file must not run
        ResponseContentDisposition: `attachment; filename="patient-${file.patient_id}-file-${fileId}.${extension}"`,
        ResponseCacheControl: 'no-store', // keep no copy in the browser cache
      }),
      { expiresIn: EXPIRES_IN_SECONDS },
    );

    // Record first, then hand out the URL: if the audit write fails, the URL never leaves
    await audit({ ...auditBase, result: 'ALLOWED' });

    log('INFO', 'download url issued', { fileId }); // never log the URL (it works like a token)
    return { statusCode: 200, body: { url } };
  } catch (err) {
    return errorResponse(err, 'get download url failed');
  }
};
