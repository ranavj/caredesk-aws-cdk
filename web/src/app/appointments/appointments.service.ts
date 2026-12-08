import { Service, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

export type AppointmentStatus = 'BOOKED' | 'DONE' | 'CANCELLED';

export interface Appointment {
  id: string;
  patient: string;
  doctor: string;
  startTime: string; // ISO date-time in UTC, e.g. 2026-11-28T10:00:00Z
  status: AppointmentStatus;
}

const LIST_APPOINTMENTS = /* GraphQL */ `
  query ListAppointments($date: AWSDate!) {
    listAppointments(date: $date) { id patient doctor startTime status }
  }
`;

@Service()
export class AppointmentsService {
  private readonly api = inject(ApiService);

  /** date is YYYY-MM-DD (AWSDate); AppSync rejects any other format before the Lambda runs. */
  async list(date: string): Promise<Appointment[]> {
    const data = await this.api.query<{ listAppointments: Appointment[] }>(LIST_APPOINTMENTS, { date });
    return data.listAppointments;
  }
}
