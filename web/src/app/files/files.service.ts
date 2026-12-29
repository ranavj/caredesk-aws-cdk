import { Service, inject } from '@angular/core';
import { ApiError, ApiService } from '../api/api.service';

type ContentType = 'PDF' | 'JPEG' | 'PNG';

export interface PatientFile {
  id: string;
  contentType: ContentType;
  uploadedByMe: boolean;
  uploadedAt: string; // ISO date-time in UTC
}

const LIST_PATIENT_FILES = /* GraphQL */ `
  query ListPatientFiles($patientId: ID!) {
    listPatientFiles(patientId: $patientId) { id contentType uploadedByMe uploadedAt }
  }
`;

// Browser MIME type -> GraphQL enum. S3 only accepts the exact type the link was signed for.
const CONTENT_TYPES: Record<string, ContentType> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
};

// For the name of the saved file
const EXTENSIONS: Record<ContentType, string> = { PDF: 'pdf', JPEG: 'jpg', PNG: 'png' };

// A mutation, because it issues access to a file
const GET_DOWNLOAD_URL = /* GraphQL */ `
  mutation GetDownloadUrl($fileId: ID!) {
    getDownloadUrl(fileId: $fileId) { url }
  }
`;

/** Value for <input type="file" accept>. */
export const ACCEPTED_TYPES = Object.keys(CONTENT_TYPES).join(',');
const MAX_SIZE_MB = 10;

// `key` is not requested: the UI does not need the storage path
const GET_UPLOAD_URL = /* GraphQL */ `
  mutation GetUploadUrl($input: GetUploadUrlInput!) {
    getUploadUrl(input: $input) { uploadUrl }
  }
`;

/** Returns a message if the file cannot be uploaded, or '' if it is fine. UX only, not security. */
export function checkFile(file: File): string {
  if (!(file.type in CONTENT_TYPES)) return 'Only PDF, JPEG or PNG files are allowed.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_SIZE_MB * 1024 * 1024) return `The file must be ${MAX_SIZE_MB} MB or smaller.`;
  return '';
}

@Service()
export class FilesService {
  private readonly api = inject(ApiService);

  /** Files that have arrived in S3, newest first. */
  async list(patientId: string): Promise<PatientFile[]> {
    const data = await this.api.query<{ listPatientFiles: PatientFile[] }>(LIST_PATIENT_FILES, { patientId });
    return data.listPatientFiles;
  }

  /** Asks for a one-minute link (ward check + audit), gets the file from S3 and saves it. */
  async download(patientId: string, file: PatientFile): Promise<void> {
    const { getDownloadUrl } = await this.api.query<{ getDownloadUrl: { url: string } }>(
      GET_DOWNLOAD_URL,
      { fileId: file.id },
    );

    // fetch, not a page change: if S3 refuses, the user sees our message and not the S3 error page.
    // Never log or keep the link; anyone who has it can read the file until it expires.
    let content: Blob;
    try {
      const res = await fetch(getDownloadUrl.url, { referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error(`S3 answered ${res.status}`);
      content = await res.blob(); // in memory; uploads are limited to 10 MB in the UI
    } catch {
      throw new ApiError('DownloadFailed', 'Download failed');
    }

    const link = document.createElement('a');
    link.href = URL.createObjectURL(content);
    // `download` makes the browser save the file, never open it: a disguised HTML file must not run
    link.download = `patient-${patientId}-file-${file.id}.${EXTENSIONS[file.contentType]}`;
    link.click();
    // Free the memory, but only after the browser has had time to start saving
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  /** Asks the API for a short-lived link (ward check + audit), then sends the file straight to S3. */
  async upload(patientId: string, file: File): Promise<void> {
    // The file name is never sent: it may contain a patient's name
    const { getUploadUrl } = await this.api.query<{ getUploadUrl: { uploadUrl: string } }>(
      GET_UPLOAD_URL,
      { input: { patientId, contentType: CONTENT_TYPES[file.type] } },
    );

    // Plain fetch, not the API client: the link itself is the permission, so no Cognito token goes to S3.
    // Never log the link; anyone who has it can upload until it expires.
    let res: Response;
    try {
      res = await fetch(getUploadUrl.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
    } catch {
      throw new ApiError('NetworkError', 'Upload failed');
    }
    if (!res.ok) throw new ApiError('UploadFailed', `Upload failed with status ${res.status}`);
  }
}
