import { Service, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, interval } from 'rxjs';

/** How often an open tab asks the server for a new build (staff keep the tab open all shift). */
const CHECK_EVERY_MS = 30 * 60 * 1000;

/** Tells the UI when the service worker has downloaded a new build. */
@Service()
export class UpdateService {
  private readonly swUpdate = inject(SwUpdate);

  /** True when a new build is downloaded and waiting for a reload. */
  readonly updateReady = signal(false);
  /** True when the cached app is broken and only a reload can fix it. */
  readonly broken = signal(false);

  constructor() {
    // No service worker on `ng serve`, so there is nothing to listen to
    if (!this.swUpdate.isEnabled) return;

    // Root service lives as long as the app, so these subscriptions never need cleanup
    this.swUpdate.versionUpdates
      .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'))
      .subscribe(() => this.updateReady.set(true));

    this.swUpdate.unrecoverable.subscribe(() => this.broken.set(true));

    interval(CHECK_EVERY_MS).subscribe(() => {
      // Offline or server down: ignore, the next check will try again
      this.swUpdate.checkForUpdate().catch(() => undefined);
    });
  }

  /** The user chooses when to reload, so an unsaved form is never lost. */
  reload(): void {
    document.location.reload();
  }
}
