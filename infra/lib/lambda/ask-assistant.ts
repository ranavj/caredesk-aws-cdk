import Anthropic from '@anthropic-ai/sdk';
import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';
import {
  ApplyGuardrailCommand,
  BedrockRuntimeClient,
  type GuardrailAssessment,
} from '@aws-sdk/client-bedrock-runtime';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { errorInfo, log } from './shared/log';
import { audit, AuditUnavailableError, type AuditEvent } from './shared/audit';

type Provider = 'anthropic' | 'bedrock' | 'mock';
const PROVIDER = (process.env.MODEL_PROVIDER ?? 'mock') as Provider;

const guardrailClient = new BedrockRuntimeClient({});
const secretsClient = new SecretsManagerClient({});

const SYSTEM_PROMPT =
  'You are the CareDesk assistant for hospital ward staff. Answer in at most 3 short sentences. ' +
  'Do not diagnose, and do not recommend medicines or doses. ' +
  // Fixed refusal wording without medicine terms, so the output guardrail does not block our own safe reply
  'For those questions reply only: "Please check with the treating doctor."';

/** The guardrail itself could not be reached; we fail closed instead of answering unchecked. */
class GuardrailUnavailableError extends Error {}

/** True if any policy BLOCKED the text. ANONYMIZED alone is not a block. */
function isBlocked(assessments: GuardrailAssessment[] = []): boolean {
  return assessments.some((a) =>
    a.topicPolicy?.topics?.some((t) => t.action === 'BLOCKED') ||
    a.contentPolicy?.filters?.some((f) => f.action === 'BLOCKED') ||
    a.sensitiveInformationPolicy?.piiEntities?.some((p) => p.action === 'BLOCKED') ||
    a.sensitiveInformationPolicy?.regexes?.some((r) => r.action === 'BLOCKED'),
  );
}

/** Runs the guardrail and returns the text to use next: original, masked, or the blocked message. */
async function checkText(text: string, source: 'INPUT' | 'OUTPUT'): Promise<{ blocked: boolean; text: string }> {
  let res;
  try {
    res = await guardrailClient.send(new ApplyGuardrailCommand({
      guardrailIdentifier: process.env.GUARDRAIL_ID!,
      guardrailVersion: process.env.GUARDRAIL_VERSION!,
      source,
      content: [{ text: { text } }],
    }));
  } catch (err) {
    log('ERROR', 'guardrail unavailable', { source, error: (err as Error).name });
    throw new GuardrailUnavailableError();
  }

  if (res.action !== 'GUARDRAIL_INTERVENED') return { blocked: false, text };
  const newText = (res.outputs ?? []).map((o) => o.text ?? '').join('');
  return { blocked: isBlocked(res.assessments), text: newText };
}

// ---------- Model providers ----------

type ModelResult = { text: string; stopReason?: string; inputTokens?: number; outputTokens?: number };

// Created once per Lambda container (cold start), then reused by warm invocations
let anthropicClientPromise: Promise<Anthropic> | undefined;
let bedrockClient: AnthropicBedrock | undefined;

async function getAnthropicClient(): Promise<Anthropic> {
  // The key is read at runtime from Secrets Manager: never from env vars or code
  const secret = await secretsClient.send(new GetSecretValueCommand({
    SecretId: process.env.ANTHROPIC_KEY_SECRET_ARN!,
  }));
  return new Anthropic({ apiKey: secret.SecretString! });
}

/** Asks the model and returns plain text. Mock returns a fixed answer without any network call. */
async function askModel(question: string): Promise<ModelResult> {
  if (PROVIDER === 'mock') {
    return { text: 'Mock answer: visiting hours are listed at the ward reception.', stopReason: 'mock' };
  }

  if (PROVIDER === 'bedrock') {
    bedrockClient ??= new AnthropicBedrock({ awsRegion: process.env.AWS_REGION });
    const res = await bedrockClient.messages.create({
      model: process.env.MODEL_ID!,
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: question }],
    });
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, stopReason: res.stop_reason ?? undefined, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  }

  anthropicClientPromise ??= getAnthropicClient();
  const client = await anthropicClientPromise;
  const res = await client.messages.create({
    model: process.env.MODEL_ID!,
    max_tokens: 2000, // room for thinking + a short answer
    output_config: { effort: 'low' }, // short factual replies do not need deep thinking
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: question }],
  });
  if (res.stop_reason === 'refusal') {
    return { text: 'Please check with the treating doctor.', stopReason: 'refusal' };
  }
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text, stopReason: res.stop_reason ?? undefined, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
}

// ---------- Handler ----------

// callerSub and isAdmin come from the resolver (ctx.identity), never from the browser
type Event = { question?: string; callerSub?: string; isAdmin?: boolean };

export const handler = async (event: Event) => {
  if (!event.callerSub) return { statusCode: 400, body: 'caller identity is required' };
  const question = event.question?.trim();
  if (!question) return { statusCode: 400, body: 'question is required' };
  if (question.length > 500) return { statusCode: 400, body: 'question is too long (max 500 characters)' };

  // Never add the question or the answer here: staff may type patient details (PHI)
  const who: Pick<AuditEvent, 'actorSub' | 'actorRole' | 'action' | 'target'> = {
    actorSub: event.callerSub,
    actorRole: event.isAdmin ? 'admin' : 'staff',
    action: 'ASK_ASSISTANT',
    target: 'assistant',
  };

  try {
    // 1) Check the question before it reaches the model
    const input = await checkText(question, 'INPUT');
    if (input.blocked) {
      await audit({ ...who, result: 'DENIED', reason: 'INPUT_BLOCKED' });
      log('INFO', 'assistant blocked', { stage: 'input' });
      return { statusCode: 200, body: { answer: input.text, blocked: true } };
    }

    // 2) Ask the model (anthropic / bedrock / mock), using the masked question
    const model = await askModel(input.text);

    // 3) Check the answer before it reaches the user
    const output = await checkText(model.text, 'OUTPUT');

    // 4) Record the outcome before replying: if the audit write fails, no answer leaves
    await audit(output.blocked
      ? { ...who, result: 'DENIED', reason: 'OUTPUT_BLOCKED' }
      : { ...who, result: 'ALLOWED' });

    log('INFO', 'assistant ok', {
      provider: PROVIDER,
      inputTokens: model.inputTokens,
      outputTokens: model.outputTokens,
      stopReason: model.stopReason,
      blockedOutput: output.blocked,
    });
    return { statusCode: 200, body: { answer: output.text, blocked: output.blocked } };
  } catch (err) {
    if (err instanceof GuardrailUnavailableError) {
      return { statusCode: 503, headers: { 'Retry-After': '30' }, body: 'safety check unavailable, please retry shortly' };
    }
    if (err instanceof AuditUnavailableError) {
      log('ERROR', 'assistant audit failed', errorInfo(err));
      return { statusCode: 500, body: 'internal error' }; // 503 would say "safety check unavailable"
    }
    // Status check (not instanceof): works for both the Anthropic and the Bedrock client
    if ((err as { status?: number }).status === 429) {
      log('WARN', 'assistant throttled', { provider: PROVIDER });
      return { statusCode: 429, headers: { 'Retry-After': '30' }, body: 'assistant is busy, please retry shortly' };
    }
    log('ERROR', 'assistant failed', { provider: PROVIDER, ...errorInfo(err) });
    return { statusCode: 500, body: 'internal error' };
  }
};
