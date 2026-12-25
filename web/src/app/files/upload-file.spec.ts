import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ApiService } from '../api/api.service';
import { UploadFile } from './upload-file';

const LINK = 'https://bucket.example/signed';
const pdf = (size = 4) => new File([new Uint8Array(size)], 'private-name.pdf', { type: 'application/pdf' });

describe('UploadFile', () => {
  let fixture: ComponentFixture<UploadFile>;
  const query = vi.fn();
  const put = vi.fn();

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  async function choose(file: File) {
    const picker = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    Object.defineProperty(picker, 'files', { value: [file], configurable: true });
    picker.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    query.mockReset().mockResolvedValue({ getUploadUrl: { uploadUrl: LINK } });
    put.mockReset().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', put);
    TestBed.configureTestingModule({ providers: [{ provide: ApiService, useValue: { query } }] });
    fixture = TestBed.createComponent(UploadFile);
    fixture.componentRef.setInput('patientId', '1');
    fixture.componentRef.setInput('patientName', 'Rahul Test');
    await fixture.whenStable();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gets a link, then PUTs the file to S3 without the token or the file name', async () => {
    const file = pdf();
    await choose(file);
    expect(query.mock.calls[0][1]).toEqual({ input: { patientId: '1', contentType: 'PDF' } });
    expect(put).toHaveBeenCalledExactlyOnceWith(LINK, {
      method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file,
    });
    expect(text()).toContain('Uploaded');
  });

  it('rejects a wrong type without calling the API', async () => {
    await choose(new File(['x'], 'a.txt', { type: 'text/plain' }));
    expect(query).not.toHaveBeenCalled();
    expect(text()).toContain('Only PDF, JPEG or PNG');
  });

  it('rejects a file over 10 MB without calling the API', async () => {
    await choose(pdf(10 * 1024 * 1024 + 1));
    expect(query).not.toHaveBeenCalled();
    expect(text()).toContain('10 MB or smaller');
  });

  it('shows a clear message for another ward and never contacts S3', async () => {
    query.mockRejectedValue(new ApiError('Forbidden', 'not allowed for this patient'));
    await choose(pdf());
    expect(put).not.toHaveBeenCalled();
    expect(text()).toContain('You cannot upload files for this patient.');
  });

  it('does not report success when S3 refuses the file', async () => {
    put.mockResolvedValue({ ok: false, status: 403 });
    await choose(pdf());
    expect(text()).toContain('Could not upload the file');
    expect(text()).not.toContain('Uploaded');
  });
});
