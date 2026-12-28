import { isPlatformBrowser } from '@angular/common';

import { HttpClient } from '@angular/common/http';

import {
  Injectable,
  PLATFORM_ID,
  inject
} from '@angular/core';

import { Router } from '@angular/router';

import {
  Observable,
  tap
} from 'rxjs';

import { BreakAlertService } from './break-alert.service';
import { environment } from '../../../environments/environment';

import {
  ChangePasswordRequest,
  CurrentUser,
  LoginRequest,
  TokenResponse
} from '../models/auth.model';


@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly breakAlerts = inject(BreakAlertService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly apiUrl =
    environment.apiUrl.replace(/\/+$/, '');

  private readonly tokenKey =
    'hr_access_token';

  private readonly userKey =
    'hr_current_user';


  private get isBrowser(): boolean {
    return isPlatformBrowser(
      this.platformId
    );
  }


  login(
    request: LoginRequest
  ): Observable<TokenResponse> {
    return this.http
      .post<TokenResponse>(
        `${this.apiUrl}/auth/login`,
        request
      )
      .pipe(
        tap(response => {
          this.setToken(
            response.access_token
          );

          this.setStoredUser(
            response.user
          );
        })
      );
  }


  getCurrentUser():
    Observable<CurrentUser> {

    return this.http
      .get<CurrentUser>(
        `${this.apiUrl}/auth/me`
      )
      .pipe(
        tap(user => {
          this.setStoredUser(user);
        })
      );
  }


  changePassword(
    request: ChangePasswordRequest
  ): Observable<CurrentUser> {
    return this.http
      .post<CurrentUser>(
        `${this.apiUrl}/auth/change-password`,
        request
      )
      .pipe(
        tap(user => {
          this.setStoredUser(user);
        })
      );
  }


  setToken(token: string): void {
    if (!this.isBrowser) {
      return;
    }

    localStorage.setItem(
      this.tokenKey,
      token
    );
  }


  getToken(): string | null {
    if (!this.isBrowser) {
      return null;
    }

    return localStorage.getItem(
      this.tokenKey
    );
  }


  setStoredUser(
    user: CurrentUser
  ): void {
    if (!this.isBrowser) {
      return;
    }

    localStorage.setItem(
      this.userKey,
      JSON.stringify(user)
    );
  }


  getStoredUser():
    CurrentUser | null {

    if (!this.isBrowser) {
      return null;
    }

    const storedUser =
      localStorage.getItem(
        this.userKey
      );

    if (!storedUser) {
      return null;
    }

    try {
      return JSON.parse(
        storedUser
      ) as CurrentUser;

    } catch {
      localStorage.removeItem(
        this.userKey
      );

      return null;
    }
  }


  isAuthenticated(): boolean {
    return Boolean(
      this.getToken()
    );
  }


  mustChangePassword(): boolean {
    return Boolean(
      this.getStoredUser()
        ?.must_change_password
    );
  }


  isPlatformOwner(): boolean {
    return (
      this.getStoredUser()?.role ===
      'PLATFORM_OWNER'
    );
  }


  isManager(): boolean {
    return (
      this.getStoredUser()?.role ===
      'YONETICI'
    );
  }


  isTeamLeader(): boolean {
    return (
      this.getStoredUser()?.role ===
      'TAKIM_LIDERI'
    );
  }


  isEmployee(): boolean {
    return (
      this.getStoredUser()?.role ===
      'PERSONEL'
    );
  }


  isCompanyUser(): boolean {
    const role =
      this.getStoredUser()?.role;

    return (
      role === 'YONETICI' ||
      role === 'TAKIM_LIDERI' ||
      role === 'PERSONEL'
    );
  }


  canManageOperations(): boolean {
    const role =
      this.getStoredUser()?.role;

    return (
      role === 'PLATFORM_OWNER' ||
      role === 'YONETICI' ||
      role === 'TAKIM_LIDERI'
    );
  }


  getDefaultRoute(): string {
    const user =
      this.getStoredUser();

    if (!user) {
      return '/login';
    }

    if (user.must_change_password) {
      return '/change-password';
    }

    if (
      user.role ===
      'PLATFORM_OWNER'
    ) {
      return '/platform';
    }

    return '/dashboard';
  }


  logout(): void {
    this.breakAlerts.clear();

    if (this.isBrowser) {
      localStorage.removeItem(
        this.tokenKey
      );

      localStorage.removeItem(
        this.userKey
      );
    }

    void this.router.navigate([
      '/login'
    ]);
  }
}
