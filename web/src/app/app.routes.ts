import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { staffGuard } from './auth/staff.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./auth/login').then((m) => m.Login) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./home/home').then((m) => m.Home),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'patients' },
      { path: 'patients', loadComponent: () => import('./patients/patients').then((m) => m.Patients) },
      { path: 'appointments', loadComponent: () => import('./appointments/appointments').then((m) => m.Appointments) },
      {
        path: 'assistant',
        canActivate: [staffGuard],
        loadComponent: () => import('./assistant/assistant').then((m) => m.Assistant),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
