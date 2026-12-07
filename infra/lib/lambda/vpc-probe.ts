import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({});

const log = (level: string, msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ level, msg, ...extra }));

export const handler = async () => {
  const result: Record<string, string> = {};

  // Test 1: reach S3 (through the gateway endpoint)
  try {
    const res = await s3.send(
      new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: 'hello.txt' })
    );
    result.s3 = `OK: ${await res.Body?.transformToString()}`;
  } catch (err) {
    result.s3 = `FAIL: ${(err as Error).name}`;
  }

  // Test 2: reach the internet (private isolated subnet, no route expected)
  try {
    await fetch('https://example.com', { signal: AbortSignal.timeout(3000) });
    result.internet = 'OK';
  } catch (err) {
    result.internet = `FAIL: ${(err as Error).name}`;
  }

  log('info', 'VPC probe result', result);
  return { statusCode: 200, body: JSON.stringify(result) };
};