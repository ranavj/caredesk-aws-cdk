import { Component, computed, inject, resource } from '@angular/core';
import { ApiError } from '../api/api.service';
import { PatientsService } from './patients.service';

@Component({
  selector: 'app-patients',
  templateUrl: './patients.html',
  styleUrl: './patients.scss',
})
export class Patients {
  private readonly patientsService = inject(PatientsService);

  // resource(): runs the loader and exposes value / isLoading / error as signals
  protected readonly patients = resource({ loader: () => this.patientsService.list() });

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
}