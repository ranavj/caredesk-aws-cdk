import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({});

const log = (level: string, msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ level, msg, ...extra }));

export const handler = async (event: { key?: string }) => {
  const key = event.key ?? 'hello.txt';
  log('INFO', 'reading object', { key });
  try {
    const res = await s3.send(
      new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: key })
    );
    const body = await res.Body!.transformToString();
    log('INFO', 'read ok', { key, length: body.length });
    return { statusCode: 200, body };
  } catch (err) {
    const name = (err as Error).name;
    log('ERROR', 'read failed', { key, error: name });

    if (name === 'NoSuchKey') return { statusCode: 404, body: 'not found' };
    if (name === 'AccessDenied') return { statusCode: 403, body: 'access denied' };
    return { statusCode: 500, body: 'internal error' };
  }
};
