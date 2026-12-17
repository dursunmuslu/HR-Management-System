import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  EmployeeNoteItem,
  NoteCreatePayload,
  PerformanceInsights,
  TeamPerformanceOverview
} from '../models/performance.model';

@Injectable({ providedIn: 'root' })
export class PerformanceService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/performance`;

  getMyInsights(): Observable<PerformanceInsights> {
    return this.http.get<PerformanceInsights>(`${this.baseUrl}/me/insights`);
  }

  acknowledgeNote(noteId: number, reply: string | null): Observable<EmployeeNoteItem> {
    return this.http.post<EmployeeNoteItem>(`${this.baseUrl}/notes/${noteId}/acknowledge`, { reply });
  }

  getTeamOverview(): Observable<TeamPerformanceOverview> {
    return this.http.get<TeamPerformanceOverview>(`${this.baseUrl}/team/overview`);
  }

  getEmployeeInsights(employeeId: number): Observable<PerformanceInsights> {
    return this.http.get<PerformanceInsights>(`${this.baseUrl}/employees/${employeeId}/insights`);
  }

  addNote(employeeId: number, payload: NoteCreatePayload): Observable<EmployeeNoteItem> {
    return this.http.post<EmployeeNoteItem>(`${this.baseUrl}/employees/${employeeId}/notes`, payload);
  }

  deleteNote(noteId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/notes/${noteId}`);
  }
}
