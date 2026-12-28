import type { ExecuteStatementCommandInput } from '@aws-sdk/client-rds-data';

// Fake AWS: every SQL call and audit record is kept, so the tests can check what happened and in what order
const mockSql = jest.fn();
const mockAudit = jest.fn();
jest.mock('@aws-sdk/client-rds-data', () => ({
  RDSDataClient: class { send = (c: { input: unknown }) => mockSql(c.input); },
  ExecuteStatementCommand: class { constructor(readonly input: unknown) {} },
}));
jest.mock('@aws-sdk/client-eventbridge', () => ({
  EventBridgeClient: class { send = (c: { input: unknown }) => mockAudit(c.input); },
  PutEventsCommand: class { constructor(readonly input: unknown) {} },
}));
const mockSign = jest.fn();
jest.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: (...args: unknown[]) => mockSign(...args) }));

import { handler as getDownloadUrl } from '../lib/lambda/get-download-url';
import { handler as getUploadUrl } from '../lib/lambda/get-upload-url';
import { handler as listPatientFiles } from '../lib/lambda/list-patient-files';
import { handler as markFileReady } from '../lib/lambda/mark-file-ready';

const STAFF = '11111111-1111-1111-1111-111111111111';
const OTHER = '33333333-3333-3333-3333-333333333333';
let calls: string[];
let patientWard: string | undefined;
let storedFile: { patient_id: number; s3_key: string } | undefined;

const fileRows = [
  { id: 2, content_type: 'PDF', uploaded_by: STAFF, uploaded_at: '2026-12-25 06:29:01' },
  { id: 1, content_type: 'PNG', uploaded_by: OTHER, uploaded_at: '2026-12-24 10:00:00.0' },
];
const json = (rows: unknown[]) => ({ formattedRecords: JSON.stringify(rows) });
const auditDetails = () => mockAudit.mock.calls.map(([i]) => JSON.parse(i.Entries[0].Detail));

beforeEach(() => {
  calls = [];
  patientWard = 'W1';
  storedFile = { patient_id: 1, s3_key: 'patients/1/abc.pdf' };
  mockSign.mockReset().mockResolvedValue('https://example.com/signed');
  jest.spyOn(console, 'log').mockImplementation(() => {});
  mockAudit.mockReset().mockImplementation(async () => { calls.push('AUDIT'); return { FailedEntryCount: 0 }; });
  mockSql.mockReset().mockImplementation(async ({ sql, parameters }: ExecuteStatementCommandInput) => {
    calls.push(sql!.trim().split(' ')[0]);
    if (sql!.includes('FROM patients ')) return json(patientWard ? [{ ward: patientWard }] : []);
    if (sql!.includes('FROM staff_wards')) {
      return json(parameters!.find((p) => p.name === 'ward')!.value!.stringValue === 'W1' ? [{ ward: 'W1' }] : []);
    }
    if (sql!.startsWith('SELECT patient_id, s3_key')) return json(storedFile ? [storedFile] : []);
    if (sql!.includes('FROM patient_files')) return json(fileRows);
    return { numberOfRecordsUpdated: 1 };
  });
});
afterEach(() => jest.restoreAllMocks());

describe('listPatientFiles', () => {
  it('returns metadata only, after the audit record', async () => {
    const res = await listPatientFiles({ patientId: '1', callerSub: STAFF, isAdmin: false });
    expect(res).toEqual({ statusCode: 200, body: [
      { id: 2, contentType: 'PDF', uploadedByMe: true, uploadedAt: '2026-12-25T06:29:01Z' },
      { id: 1, contentType: 'PNG', uploadedByMe: false, uploadedAt: '2026-12-24T10:00:00Z' },
    ] });
    expect(auditDetails()).toEqual([expect.objectContaining({ action: 'LIST_PATIENT_FILES', result: 'ALLOWED', count: 2 })]);
  });

  it.each([['other ward', 'W2', 'OTHER_WARD'], ['unknown patient', undefined, 'NOT_FOUND']])(
    'refuses staff for %s with the same 403, without reading the files', async (_name, ward, reason) => {
      patientWard = ward;
      const res = await listPatientFiles({ patientId: '2', callerSub: STAFF, isAdmin: false });
      expect(res).toEqual({ statusCode: 403, body: 'not allowed for this patient' });
      expect(auditDetails()).toEqual([expect.objectContaining({ result: 'DENIED', reason })]);
      expect(mockSql.mock.calls.some(([i]) => i.sql.includes('patient_files'))).toBe(false);
    });

  it('lets an admin see any ward', async () => {
    patientWard = 'W2';
    expect((await listPatientFiles({ patientId: '2', callerSub: OTHER, isAdmin: true })).statusCode).toBe(200);
  });

  it('returns no data when the audit write fails', async () => {
    mockAudit.mockResolvedValue({ FailedEntryCount: 1 });
    const res = await listPatientFiles({ patientId: '1', callerSub: STAFF, isAdmin: false });
    expect(res.statusCode).toBe(503);
    expect(typeof res.body).toBe('string');
  });

  it('logs the AWS reason when the audit write is refused', async () => {
    mockAudit.mockRejectedValue(Object.assign(new Error('not authorized'), { name: 'AccessDeniedException' }));
    const res = await listPatientFiles({ patientId: '1', callerSub: STAFF, isAdmin: false });
    expect(res.statusCode).toBe(503);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('"accessDenied":"not authorized"'));
  });
});

describe('getUploadUrl', () => {
  it('saves the PENDING row and the audit record before returning the link', async () => {
    const res = await getUploadUrl({ patientId: '1', contentType: 'PDF', callerSub: STAFF, isAdmin: false });
    expect(res).toMatchObject({ statusCode: 200, body: { uploadUrl: 'https://example.com/signed' } });
    expect(calls).toEqual(['SELECT', 'SELECT', 'INSERT', 'AUDIT']);
  });

  it('saves no row for another ward', async () => {
    patientWard = 'W2';
    const res = await getUploadUrl({ patientId: '2', contentType: 'PDF', callerSub: STAFF, isAdmin: false });
    expect(res.statusCode).toBe(403);
    expect(calls).not.toContain('INSERT');
  });
});

describe('getDownloadUrl', () => {
  const ask = (isAdmin = false) => getDownloadUrl({ fileId: '7', callerSub: STAFF, isAdmin });

  it('signs a one-minute download link for the key stored in the database', async () => {
    expect(await ask()).toEqual({ statusCode: 200, body: { url: 'https://example.com/signed' } });
    const [, command, options] = mockSign.mock.calls[0];
    expect(command.input).toMatchObject({
      Key: 'patients/1/abc.pdf',
      ResponseContentDisposition: 'attachment; filename="patient-1-file-7.pdf"',
    });
    expect(options).toEqual({ expiresIn: 60 });
    expect(auditDetails()).toEqual([expect.objectContaining({ action: 'GET_DOWNLOAD_URL', target: 'file:7', result: 'ALLOWED' })]);
  });

  it('gives staff the same answer for another ward and for an unknown file, and signs nothing', async () => {
    patientWard = 'W2';
    const otherWard = await ask();
    storedFile = undefined;
    const unknown = await ask();
    expect(otherWard).toEqual({ statusCode: 403, body: 'not allowed for this file' });
    expect(unknown).toEqual(otherWard);
    expect(auditDetails().map((d) => [d.target, d.result, d.reason])).toEqual([
      ['file:7', 'DENIED', 'OTHER_WARD'], ['file:7', 'DENIED', 'NOT_FOUND'],
    ]);
    expect(mockSign).not.toHaveBeenCalled();
  });

  it('only finds files that have arrived', async () => {
    await ask();
    expect(mockSql.mock.calls[0][0].sql).toContain("status = 'READY'");
  });

  it('tells an admin that the file does not exist', async () => {
    storedFile = undefined;
    expect((await ask(true)).statusCode).toBe(404);
  });

  it('keeps the link back when the audit write fails', async () => {
    mockAudit.mockResolvedValue({ FailedEntryCount: 1 });
    const res = await ask();
    expect(res.statusCode).toBe(503);
    expect(JSON.stringify(res)).not.toContain('https://');
  });
});

describe('markFileReady', () => {
  const event = { time: '2026-12-25T06:29:01Z', detail: { object: { key: 'patients/1/abc.pdf' } } };

  it('updates only the PENDING row of that key', async () => {
    await markFileReady(event);
    const { sql, parameters } = mockSql.mock.calls[0][0];
    expect(sql).toContain("status = 'PENDING'");
    expect(parameters.map((p: { value: { stringValue: string } }) => p.value.stringValue))
      .toEqual(['2026-12-25 06:29:01', 'patients/1/abc.pdf']);
  });

  it('throws on a database error, so Lambda retries', async () => {
    mockSql.mockRejectedValue(new Error('boom'));
    await expect(markFileReady(event)).rejects.toThrow('boom');
  });
});
