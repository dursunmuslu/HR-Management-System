import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  BreakHistoryDay,
  BreakPlanUpdate,
  BreakType,
  MyBreakState,
  ShiftImportResult,
  TeamBreakOverview
} from '../models/break.model';

@Injectable({ providedIn: 'root' })
export class BreakService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/breaks`;
  private readonly bulkUrl = `${environment.apiUrl}/bulk`;

  getMyToday(): Observable<MyBreakState> {
    return this.http.get<MyBreakState>(`${this.baseUrl}/me/today`);
  }

  updateMyPlan(payload: BreakPlanUpdate): Observable<MyBreakState> {
    return this.http.put<MyBreakState>(`${this.baseUrl}/me/plan`, payload);
  }

  startBreak(breakType: BreakType): Observable<MyBreakState> {
    return this.http.post<MyBreakState>(`${this.baseUrl}/me/start`, { break_type: breakType });
  }

  finishBreak(): Observable<MyBreakState> {
    return this.http.post<MyBreakState>(`${this.baseUrl}/me/finish`, {});
  }

  getMyHistory(days = 14): Observable<BreakHistoryDay[]> {
    return this.http.get<BreakHistoryDay[]>(`${this.baseUrl}/me/history`, {
      params: new HttpParams().set('days', days)
    });
  }

  getTeamLive(workDate?: string): Observable<TeamBreakOverview> {
    let params = new HttpParams();
    if (workDate) {
      params = params.set('work_date', workDate);
    }
    return this.http.get<TeamBreakOverview>(`${this.baseUrl}/team/live`, { params });
  }

  getEmployeeHistory(employeeId: number, days = 14): Observable<BreakHistoryDay[]> {
    return this.http.get<BreakHistoryDay[]>(`${this.baseUrl}/team/${employeeId}/history`, {
      params: new HttpParams().set('days', days)
    });
  }

  uploadDailyPlan(file: File): Observable<ShiftImportResult> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ShiftImportResult>(`${this.bulkUrl}/upload-shifts`, form);
  }

  downloadTemplate(workDate?: string): Observable<Blob> {
    let params = new HttpParams();
    if (workDate) {
      params = params.set('work_date', workDate);
    }
    return this.http.get(`${this.bulkUrl}/shift-template`, { params, responseType: 'blob' });
  }
}
