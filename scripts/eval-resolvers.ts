import { isDeepStrictEqual } from 'node:util';
import { AppSyncClient, EvaluateCodeCommand } from '@aws-sdk/client-appsync';
import { bundleResolverSource } from '../lib/graphql/bundle-resolver';
import { cases, type ResolverCase } from './resolver-cases';

// Uses the AWS_PROFILE / AWS_REGION of the current shell. EvaluateCode is read-only and free.
const appsync = new AppSyncClient({});

// Bundle each resolver once, even if it has many cases
const bundles = new Map<string, string>();
function codeFor(file: string): string {
  if (!bundles.has(file)) bundles.set(file, bundleResolverSource(file));
  return bundles.get(file)!;
}

/** Runs one case in the real APPSYNC_JS runtime. Returns null if it passed, or the reason it failed. */
async function runCase(c: ResolverCase): Promise<string | null> {
  const res = await appsync.send(new EvaluateCodeCommand({
    runtime: { name: 'APPSYNC_JS', runtimeVersion: '1.0.0' },
    code: codeFor(c.resolver),
    function: c.fn,
    context: JSON.stringify(c.context),
  }));

  // Code the runtime cannot run (e.g. String(), try/catch): the same error a deploy would hit
  const codeErrors = res.error?.codeErrors ?? [];
  if (codeErrors.length > 0) {
    return `code error: ${codeErrors.map((e) => `${e.errorType} ${e.value} (line ${e.location?.line})`).join('; ')}`;
  }

  if ('error' in c.expect) {
    const got = res.error?.message;
    return got === c.expect.error ? null : `expected error "${c.expect.error}", got ${got ? `error "${got}"` : `result ${res.evaluationResult}`}`;
  }

  if (res.error) return `expected a result, got error "${res.error.message}"`;
  const got = JSON.parse(res.evaluationResult ?? 'null');
  return isDeepStrictEqual(got, c.expect.result) ? null : `expected ${JSON.stringify(c.expect.result)}, got ${JSON.stringify(got)}`;
}

async function main() {
  let failed = 0;
  for (const c of cases) {
    const reason = await runCase(c);
    const label = `${c.resolver} ${c.fn}: ${c.name}`;
    if (reason) {
      failed++;
      console.log(`FAIL  ${label}\n      ${reason}`);
    } else {
      console.log(`ok    ${label}`);
    }
  }
  console.log(`\n${cases.length - failed}/${cases.length} passed`);
  if (failed > 0) process.exit(1); // non-zero exit stops CI before deploy
}

main();