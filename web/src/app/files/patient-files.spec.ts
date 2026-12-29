import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ApiService } from '../api/api.service';
import { PatientFiles } from './patient-files';

const file = { id: '1', contentType: 'PDF', uploadedByMe: true, uploadedAt: '2026-12-25T06:29:01Z' };

describe('PatientFiles', () => {
  let fixture: ComponentFixture<PatientFiles>;
  const query = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  async function toggle() {
    el().querySelector('button')!.click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    query.mockReset().mockResolvedValue({ listPatientFiles: [file] });
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: { query } }] });
    fixture = TestBed.createComponent(PatientFiles);
    fixture.componentRef.setInput('patientId', '1');
    fixture.componentRef.setInput('patientName', 'Rahul Test');
    await fixture.whenStable();
  });

  it('asks the API only after the user opens the list', async () => {
    expect(query).not.toHaveBeenCalled();
    await toggle();
    expect(query.mock.calls).toEqual([[expect.stringContaining('listPatientFiles'), { patientId: '1' }]]);
    expect(el().querySelector('li')!.textContent).toMatch(/PDF,.*2026.*uploaded by you/s);
  });

  it('says so when there are no files', async () => {
    query.mockResolvedValue({ listPatientFiles: [] });
    await toggle();
    expect(el().textContent).toContain('No files yet.');
  });

  it('shows a clear message for another ward', async () => {
    query.mockRejectedValue(new ApiError('Forbidden', 'not allowed for this patient'));
    await toggle();
    expect(el().querySelector('[role=alert]')!.textContent).toContain('You cannot see files for this patient.');
  });

  describe('download', () => {
    const LINK = 'https://bucket.example/signed';
    const saved: { href: string; name: string }[] = [];
    const get = vi.fn();
    const alert = () => el().querySelector('[role=alert]')?.textContent;
    const downloadButton = () => el().querySelector<HTMLButtonElement>('li button')!;
    beforeEach(async () => {
      saved.length = 0;
      get.mockReset().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['pdf']) });
      vi.stubGlobal('fetch', get);
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        saved.push({ href: this.href, name: this.download });
      });
      await toggle();
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('sends only the file id, then saves the file from the link it gets back', async () => {
      query.mockResolvedValue({ getDownloadUrl: { url: LINK } });
      downloadButton().click();
      await vi.waitFor(() => expect(saved).toEqual([{ href: 'blob:file', name: 'patient-1-file-1.pdf' }]));
      expect(get).toHaveBeenCalledExactlyOnceWith(LINK, { referrerPolicy: 'no-referrer' });
      expect(query.mock.lastCall).toEqual([expect.stringContaining('getDownloadUrl'), { fileId: '1' }]);
    });

    it('shows a message and never contacts S3 when access is refused', async () => {
      query.mockRejectedValue(new ApiError('Forbidden', 'not allowed for this file'));
      downloadButton().click();
      await vi.waitFor(() => expect(alert()).toContain('You cannot download this file.'));
      expect(get).not.toHaveBeenCalled();
    });

    it('shows our own message and saves nothing when S3 refuses the link', async () => {
      query.mockResolvedValue({ getDownloadUrl: { url: LINK } });
      get.mockResolvedValue({ ok: false, status: 403, blob: async () => new Blob(['<Error>']) });
      downloadButton().click();
      await vi.waitFor(() => expect(alert()).toContain('Could not download the file. Please try again.'));
      expect(saved).toEqual([]);
    });
  });

  it('hides the list again', async () => {
    await toggle();
    await toggle();
    expect(el().querySelector('ul')).toBeNull();
  });
});
