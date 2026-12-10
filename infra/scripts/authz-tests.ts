import { stackOutputs } from './lib/admin-db';
import { cases, type AuthzCase } from './authz-cases';

// Tokens come from the shell (login with MFA first); never hard-coded or logged
const tokens: Record<AuthzCase['as'], string | undefined> = {
  staff: process.env.STAFF_TOKEN,
  admin: process.env.ADMIN_TOKEN,
  none: undefined,
};

type Verdict = { got: 'allow' | 'deny' | 'bad-token'; detail: string };

/** Calls the API and decides only one thing: did AppSync let the caller in? */
async function call(url: string, c: AuthzCase): Promise<Verdict> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = tokens[c.as];
  if (token) headers.Authorization = token;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: c.query, variables: c.variables }),
  });
  const body = (await res.json()) as { errors?: { errorType?: string }[] };
  const errorTypes = (body.errors ?? []).map((e) => e.errorType ?? 'unknown');

  // 401: no token or an invalid/expired one. Only counts as "deny" for the no-token case;
  // with a token it is a setup problem, never proof that the group check works.
  if (res.status === 401) {
    return { got: c.as === 'none' ? 'deny' : 'bad-token', detail: `HTTP 401 ${errorTypes.join(',')}` };
  }
  // Group check said no (HTTP 200 + errorType Unauthorized)
  if (errorTypes.includes('Unauthorized')) {
    return { got: 'deny', detail: 'Unauthorized (group check)' };
  }
  // Anything else passed the AppSync gate, even if the Lambda then returned an error
  return { got: 'allow', detail: errorTypes.length ? `passed gate, then ${errorTypes.join(',')}` : 'data' };
}

async function main() {
  const missing = (['staff', 'admin'] as const).filter((who) => !tokens[who]);
  if (missing.length) {
    console.error(`Set ${missing.map((w) => `${w.toUpperCase()}_TOKEN`).join(' and ')} first (log in with MFA).`);
    process.exit(2);
  }

  const { GraphqlUrl: url } = await stackOutputs('CareDesk-Stateless');
  let failed = 0;
  for (const c of cases) {
    const v = await call(url, c);
    const ok = v.got === c.expect;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  [${c.as}] ${c.name}  (expected ${c.expect}, got ${v.got}: ${v.detail})`);
    if (v.got === 'bad-token') {
      console.log('      hint: token missing, invalid or expired (valid for 30 minutes); log in again');
    }
  }
  console.log(`\n${cases.length - failed}/${cases.length} passed`);
  if (failed > 0) process.exit(1);
}

main();