import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** UX only: sends non-staff users away. AppSync still enforces @aws_auth on askAssistant. */
export const staffGuard: CanActivateFn = () =>
  inject(AuthService).isStaff() || inject(Router).createUrlTree(['/patients']);
