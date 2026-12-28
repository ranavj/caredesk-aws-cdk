/** One resolver test: fake ctx in, expected result or error message out. */
export interface ResolverCase {
  resolver: string;                       // file name in lib/graphql/resolvers
  fn: 'request' | 'response';
  name: string;
  context: { arguments: unknown; result?: unknown; identity?: unknown };
  expect: { result: unknown } | { error: string };
}

const patientRow = { id: 1, name: 'Test A', ward: 'A1' };
// Fake Cognito identities; sub values are made-up test UUIDs
const staffIdentity = { sub: '11111111-1111-1111-1111-111111111111', groups: ['staff'] };
const adminIdentity = { sub: '22222222-2222-2222-2222-222222222222', groups: ['admin'] };
const uploadInput = { input: { patientId: '1', contentType: 'PDF' } };
const uploadUrl = { uploadUrl: 'https://example.com/signed', key: 'patients/1/abc.pdf', expiresAt: '2026-12-14T10:05:00.000Z' };
const patientFile = { id: 1, contentType: 'PDF', uploadedByMe: true, uploadedAt: '2026-12-25T06:29:01Z' };
const apptRow = { id: 1, patient: 'Test A', doctor: 'Dr B', start_time: '2026-11-28 10:00:00', status: 'booked' };

export const cases: ResolverCase[] = [
  // ---------- listPatients ----------
  { resolver: 'list-patients.ts', fn: 'request', name: 'staff: identity from token, isAdmin false',
    context: { arguments: {}, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: { callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'list-patients.ts', fn: 'request', name: 'admin: isAdmin true',
    context: { arguments: {}, identity: adminIdentity },
    expect: { result: { operation: 'Invoke', payload: { callerSub: adminIdentity.sub, isAdmin: true } } } },
  { resolver: 'list-patients.ts', fn: 'response', name: '200 returns rows',
    context: { arguments: {}, result: { statusCode: 200, body: [patientRow] } },
    expect: { result: [patientRow] } },
  { resolver: 'list-patients.ts', fn: 'response', name: '503 database starting',
    context: { arguments: {}, result: { statusCode: 503, body: 'database is starting, please retry shortly' } },
    expect: { error: 'database is starting, please retry shortly' } },

  // ---------- listAppointments ----------
  { resolver: 'list-appointments.ts', fn: 'request', name: 'staff: date plus identity',
    context: { arguments: { date: '2026-11-28' }, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: {
      date: '2026-11-28', callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'list-appointments.ts', fn: 'request', name: 'admin: isAdmin true',
    context: { arguments: { date: '2026-11-28' }, identity: adminIdentity },
    expect: { result: { operation: 'Invoke', payload: {
      date: '2026-11-28', callerSub: adminIdentity.sub, isAdmin: true } } } },
  { resolver: 'list-appointments.ts', fn: 'response', name: 'maps DB row to GraphQL shape',
    context: { arguments: { date: '2026-11-28' }, result: { statusCode: 200, body: [apptRow] } },
    expect: { result: [{ id: 1, patient: 'Test A', doctor: 'Dr B', startTime: '2026-11-28T10:00:00Z', status: 'BOOKED' }] } },
  { resolver: 'list-appointments.ts', fn: 'response', name: '400 bad date',
    context: { arguments: { date: 'x' }, result: { statusCode: 400, body: 'date must be in YYYY-MM-DD format' } },
    expect: { error: 'date must be in YYYY-MM-DD format' } },

  // ---------- addPatient ----------
  { resolver: 'add-patient.ts', fn: 'request', name: 'input plus caller identity',
    context: { arguments: { input: { name: 'Test A', ward: 'A1' } }, identity: adminIdentity },
    expect: { result: { operation: 'Invoke', payload: {
      name: 'Test A', ward: 'A1', callerSub: adminIdentity.sub, isAdmin: true } } } },
  { resolver: 'add-patient.ts', fn: 'response', name: '201 returns full patient',
    context: { arguments: { input: { name: 'Test A', ward: 'A1' } }, result: { statusCode: 201, body: { id: 1 } } },
    expect: { result: patientRow } },
  { resolver: 'add-patient.ts', fn: 'response', name: '400 missing field',
    context: { arguments: { input: { name: '', ward: 'A1' } }, result: { statusCode: 400, body: 'name and ward are required' } },
    expect: { error: 'name and ward are required' } },

  // ---------- askAssistant ----------
  { resolver: 'ask-assistant.ts', fn: 'request', name: 'question plus identity',
    context: { arguments: { question: 'What is a handover?' }, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: {
      question: 'What is a handover?', callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'ask-assistant.ts', fn: 'response', name: '200 returns answer',
    context: { arguments: { question: 'q' }, result: { statusCode: 200, body: { answer: 'ok', blocked: false } } },
    expect: { result: { answer: 'ok', blocked: false } } },
  { resolver: 'ask-assistant.ts', fn: 'response', name: '429 assistant busy',
    context: { arguments: { question: 'q' }, result: { statusCode: 429, body: 'assistant is busy, please retry shortly' } },
    expect: { error: 'assistant is busy, please retry shortly' } },

  // ---------- getUploadUrl ----------
  { resolver: 'get-upload-url.ts', fn: 'request', name: 'staff: identity from token, isAdmin false',
    context: { arguments: uploadInput, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: {
      patientId: '1', contentType: 'PDF', callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'get-upload-url.ts', fn: 'request', name: 'admin: isAdmin true',
    context: { arguments: uploadInput, identity: adminIdentity },
    expect: { result: { operation: 'Invoke', payload: {
      patientId: '1', contentType: 'PDF', callerSub: adminIdentity.sub, isAdmin: true } } } },
  { resolver: 'get-upload-url.ts', fn: 'request', name: 'no groups: isAdmin false',
    context: { arguments: uploadInput, identity: { sub: staffIdentity.sub, groups: null } },
    expect: { result: { operation: 'Invoke', payload: {
      patientId: '1', contentType: 'PDF', callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'get-upload-url.ts', fn: 'response', name: '200 returns upload url',
    context: { arguments: uploadInput, identity: staffIdentity, result: { statusCode: 200, body: uploadUrl } },
    expect: { result: uploadUrl } },
  { resolver: 'get-upload-url.ts', fn: 'response', name: '403 other ward',
    context: { arguments: uploadInput, identity: staffIdentity, result: { statusCode: 403, body: 'not allowed for this patient' } },
    expect: { error: 'not allowed for this patient' } },

  // ---------- listPatientFiles ----------
  { resolver: 'list-patient-files.ts', fn: 'request', name: 'staff: patient id plus identity',
    context: { arguments: { patientId: '1' }, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: { patientId: '1', callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'list-patient-files.ts', fn: 'request', name: 'admin: isAdmin true',
    context: { arguments: { patientId: '1' }, identity: adminIdentity },
    expect: { result: { operation: 'Invoke', payload: { patientId: '1', callerSub: adminIdentity.sub, isAdmin: true } } } },
  { resolver: 'list-patient-files.ts', fn: 'response', name: '200 returns files',
    context: { arguments: { patientId: '1' }, identity: staffIdentity, result: { statusCode: 200, body: [patientFile] } },
    expect: { result: [patientFile] } },
  { resolver: 'list-patient-files.ts', fn: 'response', name: '403 other ward',
    context: { arguments: { patientId: '2' }, identity: staffIdentity, result: { statusCode: 403, body: 'not allowed for this patient' } },
    expect: { error: 'not allowed for this patient' } },

  // ---------- getDownloadUrl ----------
  { resolver: 'get-download-url.ts', fn: 'request', name: 'staff: file id plus identity',
    context: { arguments: { fileId: '1' }, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: { fileId: '1', callerSub: staffIdentity.sub, isAdmin: false } } } },
  { resolver: 'get-download-url.ts', fn: 'request', name: 'admin: isAdmin true',
    context: { arguments: { fileId: '1' }, identity: adminIdentity },
    expect: { result: { operation: 'Invoke', payload: { fileId: '1', callerSub: adminIdentity.sub, isAdmin: true } } } },
  { resolver: 'get-download-url.ts', fn: 'response', name: '200 returns the url',
    context: { arguments: { fileId: '1' }, identity: staffIdentity, result: { statusCode: 200, body: { url: 'https://example.com/signed' } } },
    expect: { result: { url: 'https://example.com/signed' } } },
  { resolver: 'get-download-url.ts', fn: 'response', name: '403 other ward',
    context: { arguments: { fileId: '2' }, identity: staffIdentity, result: { statusCode: 403, body: 'not allowed for this file' } },
    expect: { error: 'not allowed for this file' } },

  // ---------- onPatientAdded (subscription) ----------
  { resolver: 'on-patient-added.ts', fn: 'request', name: 'staff: looks up own wards',
    context: { arguments: {}, identity: staffIdentity },
    expect: { result: { operation: 'Invoke', payload: { callerSub: staffIdentity.sub } } } },
  { resolver: 'on-patient-added.ts', fn: 'request', name: 'admin: skips the lookup, no filter',
    context: { arguments: {}, identity: adminIdentity },
    expect: { result: null } },
  { resolver: 'on-patient-added.ts', fn: 'response', name: 'wards found: subscribe allowed',
    context: { arguments: {}, identity: staffIdentity, result: { statusCode: 200, body: ['W1'] } },
    expect: { result: null } },
  { resolver: 'on-patient-added.ts', fn: 'response', name: 'no ward: subscribe rejected',
    context: { arguments: {}, identity: staffIdentity, result: { statusCode: 200, body: [] } },
    expect: { error: 'no ward assigned' } },
  { resolver: 'on-patient-added.ts', fn: 'response', name: '503: subscribe rejected (fail closed)',
    context: { arguments: {}, identity: staffIdentity, result: { statusCode: 503, body: 'database is starting, please retry shortly' } },
    expect: { error: 'database is starting, please retry shortly' } },
];
