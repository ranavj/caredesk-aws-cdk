import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { MongoClient } from 'mongodb';
import * as path from 'path';
import { log } from './shared/log';

interface Note {
  patientId: number;
  type: string;
  text: string;
  tags: string[];
  createdAt: Date;
}

type NotesEvent =
  | { action: 'add'; patientId: number; type: string; text: string; tags?: string[] }
  | { action: 'list'; patientId: number };

const secrets = new SecretsManagerClient({});
// Created once per Lambda container and reused by warm invocations (connecting is slow)
let client: MongoClient | undefined;

async function notesCollection() {
  if (!client) {
    const res = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.SECRET_ARN }));
    const { username, password, host, port } = JSON.parse(res.SecretString!);
    client = new MongoClient(`mongodb://${host}:${port}`, {
      auth: { username, password },
      tls: true,
      tlsCAFile: path.join(__dirname, 'global-bundle.pem'), // copied in by afterBundling
      replicaSet: 'rs0',
      readPreference: 'secondaryPreferred',
      retryWrites: false, // DocumentDB does not support retryable writes
      serverSelectionTimeoutMS: 10_000,
    });
    await client.connect();
  }
  return client.db('caredesk').collection<Note>('notes');
}

export const handler = async (event: NotesEvent) => {
  if (!event?.patientId) return { statusCode: 400, body: 'patientId is required' };

  try {
    const notes = await notesCollection();

    if (event.action === 'add') {
      if (!event.type || !event.text) return { statusCode: 400, body: 'type and text are required' };
      const res = await notes.insertOne({
        patientId: event.patientId,
        type: event.type,
        text: event.text,
        tags: event.tags ?? [],
        createdAt: new Date(),
      });
      log('INFO', 'add note ok', { id: res.insertedId.toString(), patientId: event.patientId }); // never log the text
      return { statusCode: 201, body: { id: res.insertedId.toString() } };
    }

    if (event.action === 'list') {
      const rows = await notes
        .find({ patientId: event.patientId })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray();
      log('INFO', 'list notes ok', { patientId: event.patientId, count: rows.length });
      return { statusCode: 200, body: rows };
    }

    return { statusCode: 400, body: 'action must be "add" or "list"' };
  } catch (err) {
    log('ERROR', 'notes failed', { error: (err as Error).name });
    return { statusCode: 500, body: 'internal error' };
  }
};