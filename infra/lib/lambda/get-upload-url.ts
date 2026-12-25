import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { execute } from './shared/db';
import { log } from './shared/log';
import { audit } from './shared/audit';
import { errorResponse } from './shared/http';
import { denyPatientAccess } from './shared/patient-access';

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
    const { contentType, callerSub, isAdmin } = event;
    const fileType = contentType ? FILE_TYPES[contentType] : undefined;
    const patientId = Number(event.patientId);
    if (!Number.isInteger(patientId) || patientId < 1 || !contentType || !fileType || !callerSub) {
        return { statusCode: 400, body: 'valid patientId and contentType are required' };
    }

    try {
        const denied = await denyPatientAccess(patientId, { callerSub, isAdmin }, 'GET_UPLOAD_URL');
        if (denied) return denied;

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

        // Save the row before the link leaves, so the S3 event always finds it.
        // It stays PENDING (hidden from the list) until mark-file-ready.ts sees the file arrive.
        await execute(
            `INSERT INTO patient_files (patient_id, s3_key, content_type, uploaded_by, created_at)
             VALUES (:patientId, :key, :contentType, :sub, UTC_TIMESTAMP())`,
            [
                { name: 'patientId', value: { longValue: patientId } },
                { name: 'key', value: { stringValue: key } },
                { name: 'contentType', value: { stringValue: contentType } },
                { name: 'sub', value: { stringValue: callerSub } },
            ],
        );

        // Record first, then hand out the URL: if the audit write fails, the URL never leaves
        await audit({
            actorSub: callerSub,
            actorRole: isAdmin ? 'admin' : 'staff',
            action: 'GET_UPLOAD_URL',
            target: `patient:${patientId}`,
            result: 'ALLOWED',
        });

        log('INFO', 'upload url issued', { patientId, key }); // never log the URL (it works like a token)
        return { statusCode: 200, body: { uploadUrl, key, expiresAt } };
    } catch (err) {
        return errorResponse(err, 'get upload url failed');
    }
};