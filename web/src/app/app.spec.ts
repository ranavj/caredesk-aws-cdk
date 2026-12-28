import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';

describe('App', () => {
  // Fake service worker: the test decides when a "new version" arrives
  const versionUpdates = new Subject<{ type: string }>();

  async function render() {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return { fixture, page: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SwUpdate, useValue: { isEnabled: true, versionUpdates, unrecoverable: new Subject() } },
      ],
    });
  });

  it('shows the build footer and no update banner', async () => {
    const { page } = await render();
    expect(page.querySelector('footer')?.textContent).toContain('Build');
    expect(page.querySelector('app-update-banner button')).toBeNull();
  });

  it('asks the user to reload when a new version is ready', async () => {
    const { fixture, page } = await render();
    versionUpdates.next({ type: 'VERSION_READY' });
    await fixture.whenStable();
    expect(page.querySelector('app-update-banner')?.textContent).toContain('A new version of CareDesk is ready');
    expect(page.querySelector('app-update-banner button')?.textContent).toContain('Reload');
  });
});
