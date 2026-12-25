import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, resource, signal } from '@angular/core';
import { ApiError } from '../api/api.service';
import { FilesService } from './files.service';

const ERROR_MESSAGES: Record<string, string> = {
  Forbidden: 'You cannot see files for this patient.',
  NotFound: 'This patient no longer exists.',
  Unavailable: 'The service is waking up. Please try again in about 30 seconds.',
};

/** Show/hide list of one patient's files. */
@Component({
  selector: 'app-patient-files',
  imports: [DatePipe],
  templateUrl: './patient-files.html',
  styleUrl: './patient-files.scss',
})
export class PatientFiles {
  private readonly filesService = inject(FilesService);

  readonly patientId = input.required<string>();
  /** Used in the accessible names, so each row's buttons are distinct. */
  readonly patientName = input.required<string>();

  protected readonly open = signal(false);

  // Loads only while open: every load is written to the audit log as "viewed this patient's files",
  // so loading all rows up front would record views that never happened.
  protected readonly files = resource({
    params: () => (this.open() ? this.patientId() : undefined),
    loader: ({ params }) => this.filesService.list(params),
  });

  protected readonly errorMessage = computed(() => {
    const err = this.files.error();
    if (!err) return '';
    return (err instanceof ApiError && ERROR_MESSAGES[err.type]) || 'Could not load the files. Please try again.';
  });
}
