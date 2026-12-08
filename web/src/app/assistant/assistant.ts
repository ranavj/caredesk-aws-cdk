import { Component, inject, signal } from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { ApiError } from '../api/api.service';
import { AssistantService } from './assistant.service';

/** One question and its answer, shown in the conversation list. */
interface Turn {
  question: string;
  answer: string;
  blocked: boolean;
}

// Must match the Lambda limit (question.length > 500 -> 400 BadRequest)
const MAX_QUESTION = 500;

const ERROR_MESSAGES: Record<string, string> = {
  AssistantBusy: 'The assistant is busy. Please try again in about 30 seconds.',
  Unavailable: 'The safety check is unavailable. Please try again shortly.',
  BadRequest: 'Please check your question and try again.',
  Unauthorized: 'Only staff can use the assistant.',
};

@Component({
  selector: 'app-assistant',
  imports: [FormField],
  templateUrl: './assistant.html',
  styleUrl: './assistant.scss',
})
export class Assistant {
  private readonly assistantService = inject(AssistantService);

  protected readonly maxQuestion = MAX_QUESTION;
  // Kept in memory only: answers are not saved anywhere, a page reload clears them
  protected readonly turns = signal<Turn[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  private readonly model = signal({ question: '' });
  protected readonly askForm = form(this.model, (p) => {
    required(p.question, { message: 'Please type a question' });
    maxLength(p.question, MAX_QUESTION, { message: `At most ${MAX_QUESTION} characters` });
  });

  protected async ask(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy() || !this.askForm().valid()) return;
    const question = this.model().question.trim();
    this.busy.set(true);
    this.error.set('');
    try {
      const { answer, blocked } = await this.assistantService.ask(question);
      this.turns.update((list) => [...list, { question, answer, blocked }]);
      this.askForm().reset({ question: '' });
    } catch (err) {
      const type = err instanceof ApiError ? err.type : '';
      this.error.set(ERROR_MESSAGES[type] ?? 'Something went wrong. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
