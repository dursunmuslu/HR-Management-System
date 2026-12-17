import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

/**
 * Ekip yönetimi ekranları: Şirket Yöneticisi ve Takım Lideri.
 */
export const leaderOrManagerGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  if (authService.mustChangePassword()) {
    return router.createUrlTree(['/change-password']);
  }

  if (authService.isManager() || authService.isTeamLeader()) {
    return true;
  }

  if (authService.isPlatformOwner()) {
    return router.createUrlTree(['/platform']);
  }

  return router.createUrlTree(['/dashboard']);
};
