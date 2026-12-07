import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from '@aws-sdk/client-secrets-manager';

const client = new SecretsManagerClient();

const log = (level: string, msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ level, msg, ...extra }));

export const handler = async () => {
  const secretId = process.env.SECRET_ARN;
  log('info', 'Reading secret', { secretId });

  try {
    const res = await client.send(
      new GetSecretValueCommand({ SecretId: secretId })
    );
    const value = res.SecretString ?? '';

    // Never log or return the value, only its length
    log('info', 'Secret read OK', { length: value.length });
    return { statusCode: 200, body: `secret read, length ${value.length}` };
  } catch (err) {
    log('error', 'Secret read failed', { name: (err as Error).name });
    return { statusCode: 500, body: (err as Error).name };
  }
};