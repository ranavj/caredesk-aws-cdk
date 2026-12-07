/** One resolver test: fake ctx in, expected result or error message out. */
export interface ResolverCase {
  resolver: string;                       // file name in lib/graphql/resolvers
  fn: 'request' | 'response';
  name: string;
  context: { arguments: unknown; result?: unknown };
  expect: { result: unknown } | { error: string };
}

const patientRow = { id: 1, name: 'Test A', ward: 'A1' };
const apptRow = { id: 1, patient: 'Test A', doctor: 'Dr B', start_time: '2026-11-28 10:00:00', status: 'booked' };

export const cases: ResolverCase[] = [
  // ---------- listPatients ----------
  { resolver: 'list-patients.ts', fn: 'request', name: 'empty payload',
    context: { arguments: {} },
    expect: { result: { operation: 'Invoke', payload: {} } } },
  { resolver: 'list-patients.ts', fn: 'response', name: '200 returns rows',
    context: { arguments: {}, result: { statusCode: 200, body: [patientRow] } },
    expect: { result: [patientRow] } },
  { resolver: 'list-patients.ts', fn: 'response', name: '503 database starting',
    context: { arguments: {}, result: { statusCode: 503, body: 'database is starting, please retry shortly' } },
    expect: { error: 'database is starting, please retry shortly' } },

  // ---------- listAppointments ----------
  { resolver: 'list-appointments.ts', fn: 'request', name: 'passes date',
    context: { arguments: { date: '2026-11-28' } },
    expect: { result: { operation: 'Invoke', payload: { date: '2026-11-28' } } } },
  { resolver: 'list-appointments.ts', fn: 'response', name: 'maps DB row to GraphQL shape',
    context: { arguments: { date: '2026-11-28' }, result: { statusCode: 200, body: [apptRow] } },
    expect: { result: [{ id: 1, patient: 'Test A', doctor: 'Dr B', startTime: '2026-11-28T10:00:00Z', status: 'BOOKED' }] } },
  { resolver: 'list-appointments.ts', fn: 'response', name: '400 bad date',
    context: { arguments: { date: 'x' }, result: { statusCode: 400, body: 'date must be in YYYY-MM-DD format' } },
    expect: { error: 'date must be in YYYY-MM-DD format' } },

  // ---------- addPatient ----------
  { resolver: 'add-patient.ts', fn: 'request', name: 'input becomes payload',
    context: { arguments: { input: { name: 'Test A', ward: 'A1' } } },
    expect: { result: { operation: 'Invoke', payload: { name: 'Test A', ward: 'A1' } } } },
  { resolver: 'add-patient.ts', fn: 'response', name: '201 returns full patient',
    context: { arguments: { input: { name: 'Test A', ward: 'A1' } }, result: { statusCode: 201, body: { id: 1 } } },
    expect: { result: patientRow } },
  { resolver: 'add-patient.ts', fn: 'response', name: '400 missing field',
    context: { arguments: { input: { name: '', ward: 'A1' } }, result: { statusCode: 400, body: 'name and ward are required' } },
    expect: { error: 'name and ward are required' } },

  // ---------- askAssistant ----------
  { resolver: 'ask-assistant.ts', fn: 'request', name: 'passes question',
    context: { arguments: { question: 'What is a handover?' } },
    expect: { result: { operation: 'Invoke', payload: { question: 'What is a handover?' } } } },
  { resolver: 'ask-assistant.ts', fn: 'response', name: '200 returns answer',
    context: { arguments: { question: 'q' }, result: { statusCode: 200, body: { answer: 'ok', blocked: false } } },
    expect: { result: { answer: 'ok', blocked: false } } },
  { resolver: 'ask-assistant.ts', fn: 'response', name: '429 assistant busy',
    context: { arguments: { question: 'q' }, result: { statusCode: 429, body: 'assistant is busy, please retry shortly' } },
    expect: { error: 'assistant is busy, please retry shortly' } },
];