import { AuditUnavailableError } from '../lib/lambda/shared/audit';
import { errorResponse } from '../lib/lambda/shared/http';

const named = (name: string, message: string) => Object.assign(new Error(message), { name });
const DENIED = 'User: role/x is not authorized to perform: events:PutEvents on resource: bus/y '
  + 'because no identity-based policy allows the events:PutEvents action';

let logged: jest.SpyInstance;
beforeEach(() => { logged = jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());
const lastLog = () => JSON.parse(logged.mock.calls[0][0]);

it('logs why the audit write was refused, but never tells the browser', () => {
  const err = new AuditUnavailableError('audit write failed', { cause: named('AccessDeniedException', DENIED) });
  const res = errorResponse(err, 'failed');
  expect(lastLog()).toEqual({
    level: 'ERROR', msg: 'failed', error: 'AuditUnavailableError', cause: 'AccessDeniedException', accessDenied: DENIED,
  });
  // Not 503: the UI would say "waking up"
  expect(res).toEqual({ statusCode: 500, body: 'internal error' });
  expect(JSON.stringify(res)).not.toContain('PutEvents');
});

it('keeps database messages out of the log, because they can contain patient data', () => {
  errorResponse(named('DatabaseErrorException', "Duplicate entry 'Rahul Test' for key 'name'"), 'failed');
  expect(lastLog()).toEqual({ level: 'ERROR', msg: 'failed', error: 'DatabaseErrorException' });
});
