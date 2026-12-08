import { Component, computed, inject, resource, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormField, form, required } from '@angular/forms/signals';
import { ApiError } from '../api/api.service';
import { AppointmentsService } from './appointments.service';

@Component({
  selector: 'app-appointments',
  imports: [FormField, DatePipe],
  templateUrl: './appointments.html',
  styleUrl: './appointments.scss',
})
export class Appointments {
  private readonly appointmentsService = inject(AppointmentsService);

  // The date picker is a tiny Signal Form; the seed data has appointments on this day
  private readonly filter = signal({ date: '2026-11-28' });
  protected readonly filterForm = form(this.filter, (p) => {
    required(p.date, { message: 'Pick a date' });
  });

  // params: when the date signal changes, resource reloads by itself (and cancels the old request)
  protected readonly appointments = resource({
    params: () => (this.filter().date ? { date: this.filter().date } : undefined),
    loader: ({ params }) => this.appointmentsService.list(params.date),
  });

  protected readonly errorMessage = computed(() => {
    const err = this.appointments.error();
    if (!err) return '';
    if (err instanceof ApiError && err.type === 'Unavailable') {
      return 'The database is waking up. Please retry in about 30 seconds.';
    }
    return 'Could not load appointments. Please retry.';
  });

  protected readonly selectedDate = computed(() => this.filter().date);
}
