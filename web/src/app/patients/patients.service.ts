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

@Service()
export class PatientsService {
  private readonly api = inject(ApiService);

  async list(): Promise<Patient[]> {
    const data = await this.api.query<{ listPatients: Patient[] }>(LIST_PATIENTS);
    return data.listPatients;
  }
}