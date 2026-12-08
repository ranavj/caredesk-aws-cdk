import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/** Signed-in shell: header, navigation, and the active page below. */
@Component({
  selector: 'app-home',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="header">
      <strong>CareDesk</strong>
      <nav aria-label="Main">
        <a routerLink="/patients" routerLinkActive="active" ariaCurrentWhenActive="page">Patients</a>
        <a routerLink="/appointments" routerLinkActive="active" ariaCurrentWhenActive="page">Appointments</a>
        @if (auth.isStaff()) {
          <a routerLink="/assistant" routerLinkActive="active" ariaCurrentWhenActive="page">Assistant</a>
        }
      </nav>
      <span>{{ auth.user()?.email }} ({{ auth.user()?.groups?.join(', ') || 'no group' }})</span>
      <button type="button" (click)="logout()">Sign out</button>
    </header>
    <main class="content">
      <router-outlet />
    </main>
  `,
  styles: `
    .header { display: flex; gap: 1rem; align-items: center; padding: 0.75rem 1rem; border-bottom: 1px solid #d0d0d0; font-family: system-ui, sans-serif; }
    nav { display: flex; gap: 0.75rem; }
    nav a { color: #1a5fb4; text-decoration: none; padding: 0.25rem 0.5rem; border-radius: 4px; }
    nav a.active { background: #1a5fb4; color: #fff; }
    nav a:focus-visible { outline: 3px solid #1a5fb4; outline-offset: 2px; }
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
