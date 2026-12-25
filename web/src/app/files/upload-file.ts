import { Component, inject, input, signal } from '@angular/core';
import { ApiError } from '../api/api.service';
import { ACCEPTED_TYPES, FilesService, checkFile } from './files.service';

const ERROR_MESSAGES: Record<string, string> = {
  Forbidden: 'You cannot upload files for this patient.',
  NotFound: 'This patient no longer exists.',
  Unavailable: 'The service is waking up. Please try again in about 30 seconds.',
};

/** Upload button for one patient row. */
@Component({
  selector: 'app-upload-file',
  templateUrl: './upload-file.html',
  styleUrl: './upload-file.scss',
})
export class UploadFile {
  private readonly filesService = inject(FilesService);

  readonly patientId = input.required<string>();
  /** Used in the button's accessible name, so each row's button is distinct. */
  readonly patientName = input.required<string>();

  protected readonly accept = ACCEPTED_TYPES;
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal('');

  protected async upload(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    // Clear the picker so choosing the same file again still fires a change event
    picker.value = '';
    if (!file || this.busy()) return;

    this.done.set(false);
    this.error.set(checkFile(file));
    if (this.error()) return;

    this.busy.set(true);
    try {
      await this.filesService.upload(this.patientId(), file);
      this.done.set(true);
    } catch (err) {
      this.error.set(
        (err instanceof ApiError && ERROR_MESSAGES[err.type]) || 'Could not upload the file. Please try again.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
