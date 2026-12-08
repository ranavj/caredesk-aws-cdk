import { Component, computed, inject, resource } from '@angular/core';
import { ApiError } from '../api/api.service';
import { PatientsService, Patient } from './patients.service';
import { AddPatient } from './add-patient';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-patients',
  imports: [AddPatient],
  templateUrl: './patients.html',
  styleUrl: './patients.scss',
})
export class Patients {
  private readonly patientsService = inject(PatientsService);

  // resource(): runs the loader and exposes value / isLoading / error as signals
  protected readonly patients = resource({ loader: () => this.patientsService.list() });

  // Only hides the form for non-admins (UX). The real check is @aws_auth on addPatient.
  protected readonly isAdmin = inject(AuthService).isAdmin;
  
  protected readonly errorMessage = computed(() => {
    const err = this.patients.error();
    if (!err) return '';
    if (err instanceof ApiError && err.type === 'Unavailable') {
      return 'The database is waking up. Please retry in about 30 seconds.';
    }
    if (err instanceof ApiError && err.type === 'Unauthorized') {
      return 'You do not have access to the patient list.';
    }
    return 'Could not load patients. Please retry.';
  });

  /** Adds the saved patient to the list we already have, without fetching everything again. */
  protected onAdded(patient: Patient): void {
    this.patients.update((list) => (list ? [...list, patient] : [patient]));
  }
}