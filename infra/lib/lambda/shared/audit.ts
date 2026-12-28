import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';

const client = new EventBridgeClient({});
const BUS_NAME = process.env.AUDIT_BUS_NAME!;

export type AuditAction = 'GET_UPLOAD_URL' | 'LIST_PATIENTS' | 'ADD_PATIENT' | 'LIST_APPOINTMENTS' | 'ASK_ASSISTANT' | 'LIST_PATIENT_FILES' | 'GET_DOWNLOAD_URL';

/** One audit record. IDs only: never names, file contents or URLs. */
export interface AuditEvent {
  actorSub: string;               // Cognito sub, never the email
  actorRole: 'staff' | 'admin';
  action: AuditAction;
  target: string;                 // e.g. "patient:1" or "file:1"
  result: 'ATTEMPTED' | 'ALLOWED' | 'DENIED'; // ATTEMPTED: written before a change is made
  reason?: string;                // internal only, e.g. "OTHER_WARD" or "NOT_FOUND"
  count?: number;                 // how many records a list returned
  requestId?: string;             // links the ATTEMPTED and ALLOWED records of one request
}

/** Thrown when the audit record could not be written; callers must fail closed (503). */
export class AuditUnavailableError extends Error {
  name = 'AuditUnavailableError';
}

export async function audit(event: AuditEvent): Promise<void> {
  let failed: number | undefined;
  try {
    const out = await client.send(new PutEventsCommand({
      Entries: [{
        EventBusName: BUS_NAME,
        Source: 'caredesk.app',
        DetailType: 'AuditEvent',
        Detail: JSON.stringify({ ...event, at: new Date().toISOString() }),
      }],
    }));
    failed = out.FailedEntryCount;
  } catch (err) {
    // Keep the AWS error as the cause, so the log can say why (see errorInfo in log.ts)
    throw new AuditUnavailableError('audit write failed', { cause: err });
  }
  // PutEvents can return HTTP 200 while an entry still failed, so check the count too
  if (failed) {
    throw new AuditUnavailableError();
  }
}