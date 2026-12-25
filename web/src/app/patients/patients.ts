import { Component, DestroyRef, computed, inject, resource, signal } from '@angular/core';
import { ApiError } from '../api/api.service';
import { PatientsService, Patient } from './patients.service';
import { AddPatient } from './add-patient';
import { UploadFile } from '../files/upload-file';
import { PatientFiles } from '../files/patient-files';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-patients',
  imports: [AddPatient, UploadFile, PatientFiles],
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

  /** True while the live connection is down, so the page can say updates may be missing. */
  protected readonly liveError = signal(false);

  constructor() {
    // Live updates: AppSync pushes every new patient over a WebSocket
    const stop = this.patientsService.watchAdded(
      (patient) => this.onAdded(patient),
      () => this.liveError.set(true),
    );
    // Close the WebSocket when the user leaves this page
    inject(DestroyRef).onDestroy(stop);
  }

  /**
   * Adds a patient to the list we already have, without fetching everything again.
   * The same patient can arrive twice (our own form + the subscription), so skip known ids.
   */
  protected onAdded(patient: Patient): void {
    this.patients.update((list) => {
      if (!list) return [patient];
      return list.some((p) => p.id === patient.id) ? list : [...list, patient];
    });
  }
}