import { Component, inject } from '@angular/core';
import { UpdateService } from './update.service';

/** Asks the user to reload when a new build is ready; never reloads on its own. */
@Component({
  selector: 'app-update-banner',
  template: `
    <div class="banner" role="status" aria-live="polite">
      @if (update.broken()) {
        <span>CareDesk needs a reload to keep working.</span>
        <button type="button" (click)="update.reload()">Reload</button>
      } @else if (update.updateReady()) {
        <span>A new version of CareDesk is ready. Save your work, then reload.</span>
        <button type="button" (click)="update.reload()">Reload</button>
      }
    </div>
  `,
  styles: `
    .banner:empty { display: none; }
    .banner { display: flex; gap: 1rem; align-items: center; justify-content: center; padding: 0.5rem 1rem; background: #fff4ce; border-bottom: 1px solid #d0b200; font-family: system-ui, sans-serif; }
    button { padding: 0.25rem 0.75rem; }
    button:focus-visible { outline: 3px solid #1a5fb4; outline-offset: 2px; }
  `,
})
export class UpdateBanner {
  protected readonly update = inject(UpdateService);
}
