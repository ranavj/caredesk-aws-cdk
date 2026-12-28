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
    const opened: string[] = [];
    const downloadButton = () => el().querySelector<HTMLButtonElement>('li button')!;
    beforeEach(async () => {
      opened.length = 0;
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        opened.push(this.href);
      });
      await toggle();
    });
    afterEach(() => vi.restoreAllMocks());

    it('sends only the file id and opens the link it gets back', async () => {
      query.mockResolvedValue({ getDownloadUrl: { url: 'https://bucket.example/signed' } });
      downloadButton().click();
      await vi.waitFor(() => expect(opened).toEqual(['https://bucket.example/signed']));
      expect(query.mock.lastCall).toEqual([expect.stringContaining('getDownloadUrl'), { fileId: '1' }]);
    });

    it('shows a message and opens nothing when access is refused', async () => {
      query.mockRejectedValue(new ApiError('Forbidden', 'not allowed for this file'));
      downloadButton().click();
      await vi.waitFor(() => expect(el().querySelector('[role=alert]')?.textContent).toContain('You cannot download this file.'));
      expect(opened).toEqual([]);
    });
  });

  it('hides the list again', async () => {
    await toggle();
    await toggle();
    expect(el().querySelector('ul')).toBeNull();
  });
});
