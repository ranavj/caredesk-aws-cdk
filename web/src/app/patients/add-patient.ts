import { Component, inject, output, signal } from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { ApiError } from '../api/api.service';
import { Patient, PatientsService } from './patients.service';

const EMPTY = { name: '', ward: '' };

@Component({
  selector: 'app-add-patient',
  imports: [FormField],
  templateUrl: './add-patient.html',
  styleUrl: './add-patient.scss',
})
export class AddPatient {
  private readonly patientsService = inject(PatientsService);

  /** Tells the parent a patient was saved, so it can update its list. */
  readonly added = output<Patient>();

  protected readonly busy = signal(false);
  protected readonly error = signal('');

  private readonly model = signal({ ...EMPTY });
  // Limits match the database columns: name VARCHAR(100), ward VARCHAR(20)
  protected readonly patientForm = form(this.model, (p) => {
    required(p.name, { message: 'Name is required' });
    maxLength(p.name, 100, { message: 'At most 100 characters' });
    required(p.ward, { message: 'Ward is required' });
    maxLength(p.ward, 20, { message: 'At most 20 characters' });
  });

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.patientForm().valid()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { name, ward } = this.model();
      const patient = await this.patientsService.add({ name: name.trim(), ward: ward.trim() });
      this.added.emit(patient);
      this.patientForm().reset({ ...EMPTY });
    } catch (err) {
      this.error.set(
        err instanceof ApiError && err.type === 'Unauthorized'
          ? 'Only admins can add patients.'
          : err instanceof ApiError && err.type === 'Unavailable'
            ? 'The database is waking up. Please try again in about 30 seconds.'
            : 'Could not save the patient. Please try again.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}