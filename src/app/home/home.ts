import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { Patients } from '../patients/patients';

/** Signed-in shell: header with the user and sign out, then the patient list. */
@Component({
  selector: 'app-home',
  imports: [Patients],
  template: `
    <header class="header">
      <strong>CareDesk</strong>
      <span>{{ auth.user()?.email }} ({{ auth.user()?.groups?.join(', ') || 'no group' }})</span>
      <button type="button" (click)="logout()">Sign out</button>
    </header>
    <main class="content">
      <app-patients />
    </main>
  `,
  styles: `
    .header { display: flex; gap: 1rem; align-items: center; padding: 0.75rem 1rem; border-bottom: 1px solid #d0d0d0; font-family: system-ui, sans-serif; }
    .header span { margin-left: auto; }
    .content { max-width: 48rem; margin: 2rem auto; padding: 0 1rem; font-family: system-ui, sans-serif; }
  `,
})
export class Home {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigate(['/login']);
  }
}