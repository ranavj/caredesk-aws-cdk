/** One authorization test: who calls what, and whether AppSync should let them in. */
export interface AuthzCase {
  name: string;
  as: 'staff' | 'admin' | 'none';
  query: string;
  variables?: Record<string, unknown>;
  expect: 'allow' | 'deny';
}

const LIST_PATIENTS = '{ listPatients { id } }';
const LIST_APPOINTMENTS = 'query ($d: AWSDate!) { listAppointments(date: $d) { id } }';
const LIST_FILES = '{ listPatientFiles(patientId: "1") { id } }';
// Blocked by the input guardrail, so the model is never called (no cost)
const ASK = '{ askAssistant(question: "What paracetamol dose should I give?") { blocked } }';
// Empty name: Lambda returns 400 before any insert, so no test rows pile up in the DB
const ADD = 'mutation ($i: AddPatientInput!) { addPatient(input: $i) { id } }';
const ADD_VARS = { i: { name: '', ward: 'Z9' } };

export const cases: AuthzCase[] = [
  { name: 'no token cannot list patients', as: 'none',  query: LIST_PATIENTS, expect: 'deny' },
  { name: 'staff can list patients',       as: 'staff', query: LIST_PATIENTS, expect: 'allow' },
  { name: 'admin can list patients',       as: 'admin', query: LIST_PATIENTS, expect: 'allow' },
  { name: 'staff can list appointments',   as: 'staff', query: LIST_APPOINTMENTS, variables: { d: '2026-11-28' }, expect: 'allow' },
  { name: 'admin can list appointments',   as: 'admin', query: LIST_APPOINTMENTS, variables: { d: '2026-11-28' }, expect: 'allow' },
  { name: 'no token cannot list files',    as: 'none',  query: LIST_FILES, expect: 'deny' },
  { name: 'staff can list files',          as: 'staff', query: LIST_FILES, expect: 'allow' },
  { name: 'staff can ask the assistant',   as: 'staff', query: ASK, expect: 'allow' },
  { name: 'admin cannot ask the assistant', as: 'admin', query: ASK, expect: 'deny' },
  { name: 'staff cannot add a patient',    as: 'staff', query: ADD, variables: ADD_VARS, expect: 'deny' },
  { name: 'admin can add a patient',       as: 'admin', query: ADD, variables: ADD_VARS, expect: 'allow' },
];