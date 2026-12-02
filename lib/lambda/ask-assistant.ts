import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';
import { RateLimitError } from '@anthropic-ai/sdk';
import { log } from './shared/log';

// Region comes from the Lambda environment; credentials from the execution role (SigV4)
const client = new AnthropicBedrock({ awsRegion: process.env.AWS_REGION });

const SYSTEM_PROMPT =
  'You are the CareDesk assistant for hospital ward staff. Answer in at most 3 short sentences. ' +
  'Do not diagnose, and do not recommend medicines or doses; for those, tell the user to ask the treating doctor.';

export const handler = async (event: { question?: string }) => {
  const question = event.question?.trim();
  if (!question) return { statusCode: 400, body: 'question is required' };
  if (question.length > 500) return { statusCode: 400, body: 'question is too long (max 500 characters)' };

  try {
    const res = await client.messages.create({
      model: process.env.MODEL_ID!,
      max_tokens: 300, // short answers keep cost tiny
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: question }],
    });
    const answer = res.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    // Log token usage only, never the question or the answer (may contain patient data)
    log('INFO', 'assistant ok', {
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
      stopReason: res.stop_reason,
    });
    return { statusCode: 200, body: { answer } };
  } catch (err) {
    if (err instanceof RateLimitError) {
      log('WARN', 'assistant throttled', { error: err.name });
      return { statusCode: 429, headers: { 'Retry-After': '30' }, body: 'assistant is busy, please retry shortly' };
    }
    log('ERROR', 'assistant failed', { error: (err as Error).name });
    return { statusCode: 500, body: 'internal error' };
  }
};