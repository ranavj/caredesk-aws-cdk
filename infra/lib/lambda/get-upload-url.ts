import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { query } from './shared/db';
import { log } from './shared/log';
import { audit } from './shared/audit';
import { errorResponse } from './shared/http';

// By default the SDK puts the checksum of an empty body into the link, because the file
// is not known yet when we sign. WHEN_REQUIRED leaves that wrong checksum out.
const s3 = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' });
const BUCKET = process.env.BUCKET_NAME!;
const EXPIRES_IN_SECONDS = 300; // 5 minutes

// GraphQL enum value -> real MIME type and file extension
const FILE_TYPES: Record<string, { mime: string; ext: string }> = {
    PDF: { mime: 'application/pdf', ext: 'pdf' },
    JPEG: { mime: 'image/jpeg', ext: 'jpg' },
    PNG: { mime: 'image/png', ext: 'png' },
};

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { patientId?: string; contentType?: string; callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event) => {
    const fileType = event.contentType ? FILE_TYPES[event.contentType] : undefined;
    const patientId = Number(event.patientId);
    if (!Number.isInteger(patientId) || patientId < 1 || !fileType || !event.callerSub) {
        return { statusCode: 400, body: 'valid patientId and contentType are required' };
    }

    const auditBase = {
        actorSub: event.callerSub,
        actorRole: event.isAdmin ? 'admin' : 'staff',
        action: 'GET_UPLOAD_URL',
        target: `patient:${patientId}`,
    } as const;

    try {
        const [patient] = await query<{ ward: string }>(
            'SELECT ward FROM patients WHERE id = :id',
            [{ name: 'id', value: { longValue: patientId } }],
        );
        // Staff get the same 403 for "no such patient" and "other ward",
        // so they cannot probe which patient ids exist (enumeration)
        if (!patient) {
            await audit({ ...auditBase, result: 'DENIED', reason: 'NOT_FOUND' });
            return event.isAdmin
                ? { statusCode: 404, body: 'patient not found' }
                : { statusCode: 403, body: 'not allowed for this patient' };
        }

        // Staff may only upload for patients in their own ward; admin may upload for any patient
        if (!event.isAdmin) {
            const rows = await query<{ ward: string }>(
                'SELECT ward FROM staff_wards WHERE user_sub = :sub AND ward = :ward',
                [
                    { name: 'sub', value: { stringValue: event.callerSub } },
                    { name: 'ward', value: { stringValue: patient.ward } },
                ],
            );
            if (rows.length === 0) {
                log('WARN', 'upload url denied', { patientId });
                await audit({ ...auditBase, result: 'DENIED', reason: 'OTHER_WARD' });
                return { statusCode: 403, body: 'not allowed for this patient' };
            }
        }

        // The key is built here, never taken from the browser
        const key = `patients/${patientId}/${randomUUID()}.${fileType.ext}`;
        const uploadUrl = await getSignedUrl(
            s3,
            new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: fileType.mime }),
            {
                expiresIn: EXPIRES_IN_SECONDS,
                // Without this only `host` is signed, and any Content-Type would be accepted
                signableHeaders: new Set(['content-type']),
            },
        );
        const expiresAt = new Date(Date.now() + EXPIRES_IN_SECONDS * 1000).toISOString();

        // Record first, then hand out the URL: if the audit write fails, the URL never leaves
        await audit({ ...auditBase, result: 'ALLOWED' });

        log('INFO', 'upload url issued', { patientId, key }); // never log the URL (it works like a token)
        return { statusCode: 200, body: { uploadUrl, key, expiresAt } };
    } catch (err) {
        return errorResponse(err, 'get upload url failed');
    }
};