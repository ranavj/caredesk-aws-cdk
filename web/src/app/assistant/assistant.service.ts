import { Service, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

export interface AssistantAnswer {
  answer: string;
  /** True when the guardrail stopped the question or the answer. */
  blocked: boolean;
}

const ASK_ASSISTANT = /* GraphQL */ `
  query AskAssistant($question: String!) {
    askAssistant(question: $question) { answer blocked }
  }
`;

@Service()
export class AssistantService {
  private readonly api = inject(ApiService);

  /** Staff only. Each call runs the guardrail and (if allowed) the model, so it costs money. */
  async ask(question: string): Promise<AssistantAnswer> {
    const data = await this.api.query<{ askAssistant: AssistantAnswer }>(ASK_ASSISTANT, { question });
    return data.askAssistant;
  }
}
