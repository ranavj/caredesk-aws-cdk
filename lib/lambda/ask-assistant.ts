import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';
import { RateLimitError } from '@anthropic-ai/sdk';
import {
  ApplyGuardrailCommand,
  BedrockRuntimeClient,
  type GuardrailAssessment,
} from '@aws-sdk/client-bedrock-runtime';
import { log } from './shared/log';

const client = new AnthropicBedrock({ awsRegion: process.env.AWS_REGION });
const guardrailClient = new BedrockRuntimeClient({});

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

export const handler = async (event: { question?: string }) => {
  const question = event.question?.trim();
  if (!question) return { statusCode: 400, body: 'question is required' };
  if (question.length > 500) return { statusCode: 400, body: 'question is too long (max 500 characters)' };

  try {
    // 1) Check the question before it reaches the model
    const input = await checkText(question, 'INPUT');
    if (input.blocked) {
      log('INFO', 'assistant blocked', { stage: 'input' });
      return { statusCode: 200, body: { answer: input.text, blocked: true } };
    }

    // 2) Ask the model, using the masked question
    const res = await client.messages.create({
      model: process.env.MODEL_ID!,
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: input.text }],
    });
    const raw = res.content.filter((block) => block.type === 'text').map((block) => block.text).join('');

    // 3) Check the answer before it reaches the user
    const output = await checkText(raw, 'OUTPUT');
    log('INFO', 'assistant ok', {
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
      stopReason: res.stop_reason,
      blockedOutput: output.blocked,
    });
    return { statusCode: 200, body: { answer: output.text, blocked: output.blocked } };
  } catch (err) {
    if (err instanceof GuardrailUnavailableError) {
      return { statusCode: 503, headers: { 'Retry-After': '30' }, body: 'safety check unavailable, please retry shortly' };
    }
    if (err instanceof RateLimitError) {
      log('WARN', 'assistant throttled', { error: err.name });
      return { statusCode: 429, headers: { 'Retry-After': '30' }, body: 'assistant is busy, please retry shortly' };
    }
    log('ERROR', 'assistant failed', { error: (err as Error).name });
    return { statusCode: 500, body: 'internal error' };
  }
};