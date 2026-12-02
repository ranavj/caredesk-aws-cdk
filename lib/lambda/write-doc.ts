import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { log } from './shared/log';

const s3 = new S3Client({});

export const handler = async (event: { key?: string; body?: string }) => {
  if (!event.key || !event.body) {
    // Do not log the event itself: the body may contain patient data
    log('WARN', 'missing key or body');
    return { statusCode: 400, body: 'key and body are required' };
  }

  try {
    await s3.send(new PutObjectCommand({
      Bucket: process.env.BUCKET_NAME,
      Key: event.key,
      Body: event.body,
      ContentType: 'text/plain',
    }));
    log('INFO', 'write doc ok', { key: event.key });
    return { statusCode: 201, body: 'written' };
  } catch (err) {
    const name = (err as Error).name;
    log('ERROR', 'write doc failed', { key: event.key, error: name });
    if (name === 'AccessDenied') return { statusCode: 403, body: 'access denied' };
    // Never return raw error details to the caller
    return { statusCode: 500, body: 'internal error' };
  }
};
