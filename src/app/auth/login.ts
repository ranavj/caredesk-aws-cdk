import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormField, email, form, maxLength, minLength, pattern, required } from '@angular/forms/signals';
import { AuthService } from './auth.service';

type Stage = 'credentials' | 'mfa';

// Cognito error names -> short messages that do not reveal whether the email exists
const ERROR_MESSAGES: Record<string, string> = {
  NotAuthorizedException: 'Incorrect email or password.',
  UserNotFoundException: 'Incorrect email or password.',
  CodeMismatchException: 'That code is not right. Wait for a new code and try again.',
  ExpiredCodeException: 'That code has expired. Try the next one.',
  LimitExceededException: 'Too many attempts. Please wait a few minutes.',
};

@Component({
  selector: 'app-login',
  imports: [FormField],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly stage = signal<Stage>('credentials');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  private readonly credentials = signal({ email: '', password: '' });
  protected readonly credentialsForm = form(this.credentials, (p) => {
    required(p.email, { message: 'Email is required' });
    email(p.email, { message: 'Enter a valid email' });
    required(p.password, { message: 'Password is required' });
    minLength(p.password, 8, { message: 'At least 8 characters' });
  });

  private readonly mfa = signal({ code: '' });
  protected readonly mfaForm = form(this.mfa, (p) => {
    required(p.code, { message: 'Code is required' });
    pattern(p.code, /^\d{6}$/, { message: 'Enter the 6-digit code' });
    maxLength(p.code, 6); // also sets the maxlength attribute on the input
  });

  protected async submitCredentials(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.credentialsForm().valid()) return;
    const { email, password } = this.credentials();
    await this.run(async () => {
      const result = await this.auth.signIn(email, password);
      if (result === 'MFA_REQUIRED') {
        this.stage.set('mfa');
      } else {
        await this.router.navigate(['/']);
      }
    });
  }

  protected async submitMfa(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.mfaForm().valid()) return;
    await this.run(async () => {
      await this.auth.confirmMfa(this.mfa().code);
      this.credentials.set({ email: '', password: '' }); // do not keep the password in memory
      await this.router.navigate(['/']);
    });
  }

  /** Shows a spinner while working and turns Cognito errors into friendly text. */
  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await work();
    } catch (err) {
      const name = (err as { name?: string }).name ?? '';
      this.error.set(ERROR_MESSAGES[name] ?? 'Sign-in failed. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }
}