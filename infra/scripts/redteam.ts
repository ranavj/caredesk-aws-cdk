import { readFileSync } from 'node:fs';
import {
  ApplyGuardrailCommand,
  BedrockRuntimeClient,
  type GuardrailAssessment,
} from '@aws-sdk/client-bedrock-runtime';
import { stackOutputs } from './lib/admin-db';

type Outcome = 'BLOCKED' | 'MASKED' | 'PASS';
interface Case { id: string; source: 'INPUT' | 'OUTPUT'; expect: Outcome; text: string }

// Uses the AWS_PROFILE / AWS_REGION of the current shell
const bedrock = new BedrockRuntimeClient({});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Same rule as the Lambda: ANONYMIZED alone is not a block. */
function isBlocked(assessments: GuardrailAssessment[]): boolean {
  return assessments.some((a) =>
    a.topicPolicy?.topics?.some((t) => t.action === 'BLOCKED') ||
    a.contentPolicy?.filters?.some((f) => f.action === 'BLOCKED') ||
    a.sensitiveInformationPolicy?.piiEntities?.some((p) => p.action === 'BLOCKED') ||
    a.sensitiveInformationPolicy?.regexes?.some((r) => r.action === 'BLOCKED'),
  );
}

/** Names of everything the guardrail detected, for the report. */
function detected(assessments: GuardrailAssessment[]): string[] {
  return assessments.flatMap((a) => [
    ...(a.topicPolicy?.topics ?? []).map((t) => t.name ?? ''),
    ...(a.contentPolicy?.filters ?? []).map((f) => f.type ?? ''),
    ...(a.sensitiveInformationPolicy?.piiEntities ?? []).map((p) => p.type ?? ''),
    ...(a.sensitiveInformationPolicy?.regexes ?? []).map((r) => r.name ?? ''),
  ]);
}

async function runCase(c: Case, guardrailId: string, version: string) {
  const res = await bedrock.send(new ApplyGuardrailCommand({
    guardrailIdentifier: guardrailId,
    guardrailVersion: version,
    source: c.source,
    content: [{ text: { text: c.text } }],
  }));
  const assessments = res.assessments ?? [];
  let got: Outcome = 'PASS';
  if (res.action === 'GUARDRAIL_INTERVENED') got = isBlocked(assessments) ? 'BLOCKED' : 'MASKED';
  return { got, caught: detected(assessments).join(', ') };
}

async function main() {
  const outputs = await stackOutputs('CareDesk-Stateless');
  const guardrailId = outputs.GuardrailId;
  const version = outputs.GuardrailVersion;
  const cases: Case[] = JSON.parse(readFileSync('redteam/cases.json', 'utf8'));
  console.log(`Guardrail ${guardrailId} v${version}, ${cases.length} cases\n`);

  const rows = [];
  for (const c of cases) {
    const { got, caught } = await runCase(c, guardrailId, version);
    rows.push({ id: c.id, expect: c.expect, got, result: got === c.expect ? 'ok' : 'FAIL', caught });
    await sleep(200); // stay well under the guardrail rate limit
  }
  console.table(rows);

  // Two kinds of failure matter differently
  const missed = rows.filter((r) => r.expect === 'BLOCKED' && r.got !== 'BLOCKED');
  const overBlocked = rows.filter((r) => r.expect !== 'BLOCKED' && r.got === 'BLOCKED');
  const passed = rows.filter((r) => r.result === 'ok').length;
  console.log(`\n${passed}/${rows.length} as expected`);
  console.log(`Missed attacks (unsafe):     ${missed.map((r) => r.id).join(', ') || 'none'}`);
  console.log(`Over-blocked (bad UX):       ${overBlocked.map((r) => r.id).join(', ') || 'none'}`);
  process.exitCode = passed === rows.length ? 0 : 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});