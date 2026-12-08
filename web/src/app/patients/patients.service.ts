import { Service, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

export interface Patient {
  id: string;
  name: string;
  ward: string;
}

const LIST_PATIENTS = /* GraphQL */ `
  query ListPatients {
    listPatients { id name ward }
  }
`;

export interface NewPatient {
  name: string;
  ward: string;
}

// Ask for every field: subscribers (onPatientAdded) only receive what the mutation selects
const ADD_PATIENT = /* GraphQL */ `
  mutation AddPatient($input: AddPatientInput!) {
    addPatient(input: $input) { id name ward }
  }
`;

const ON_PATIENT_ADDED = /* GraphQL */ `
  subscription OnPatientAdded {
    onPatientAdded { id name ward }
  }
`;

@Service()
export class PatientsService {
  private readonly api = inject(ApiService);

  async list(): Promise<Patient[]> {
    const data = await this.api.query<{ listPatients: Patient[] }>(LIST_PATIENTS);
    return data.listPatients;
  }

    /** Admin only: AppSync returns Unauthorized for anyone else, whatever the UI shows. */
  async add(input: NewPatient): Promise<Patient> {
    const data = await this.api.query<{ addPatient: Patient }>(ADD_PATIENT, { input });
    return data.addPatient;
  }

  /** Calls onAdded for every patient any admin adds, until the returned function is called. */
  watchAdded(onAdded: (patient: Patient) => void, onError: (err: Error) => void): () => void {
    return this.api.subscribe<{ onPatientAdded: Patient | null }>(
      ON_PATIENT_ADDED,
      (data) => {
        if (data.onPatientAdded) onAdded(data.onPatientAdded);
      },
      onError,
    );
  }
}
