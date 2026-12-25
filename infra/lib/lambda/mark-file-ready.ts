import { execute } from './shared/db';
import { log } from './shared/log';

/** The part of the S3 "Object Created" event (from EventBridge) that we use. */
type Event = { time: string; detail: { object: { key: string } } };

/**
 * Runs when a file lands in S3 under patients/. Marks its row READY, so it shows up in the list.
 * Errors are thrown on purpose: Lambda then retries the event (twice, with a delay).
 */
export const handler = async (event: Event): Promise<void> => {
  const { key } = event.detail.object;

  // The same event can arrive more than once; the PENDING check makes a repeat do nothing
  const { affected } = await execute(
    `UPDATE patient_files
        SET status = 'READY', uploaded_at = :at
      WHERE s3_key = :key AND status = 'PENDING'`,
    [
      // "2026-12-25T06:29:01Z" -> "2026-12-25 06:29:01" (UTC, as the Data API expects)
      { name: 'at', value: { stringValue: event.time.slice(0, 19).replace('T', ' ') }, typeHint: 'TIMESTAMP' },
      { name: 'key', value: { stringValue: key } },
    ],
  );

  // 0 rows: a repeated event, or a file uploaded before this table existed
  log('INFO', affected ? 'file ready' : 'no pending row for file', { key });
};
