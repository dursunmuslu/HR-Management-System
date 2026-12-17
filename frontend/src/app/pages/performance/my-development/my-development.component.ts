import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';

import { EmployeeNoteItem, PerformanceInsights } from '../../../core/models/performance.model';
import { PerformanceService } from '../../../core/services/performance.service';
import { HrIconComponent } from '../../../shared/components/hr-icon.component';
import { formatMinutes } from '../../../shared/utils/time-format';
import { FocusListComponent } from '../shared/focus-list.component';
import { AcknowledgeEvent, NoteTimelineComponent } from '../shared/note-timeline.component';
import { SurveyTrendComponent } from '../shared/survey-trend.component';

@Component({
  selector: 'app-my-development',
  standalone: true,
  imports: [CommonModule, HrIconComponent, FocusListComponent, NoteTimelineComponent, SurveyTrendComponent],
  templateUrl: './my-development.component.html',
  styleUrl: './my-development.component.scss'
})
export class MyDevelopmentComponent implements OnInit {
  private readonly performanceService = inject(PerformanceService);

  readonly data = signal<PerformanceInsights | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly busyNoteId = signal<number | null>(null);
  readonly tab = signal<'focus' | 'strengths'>('focus');

  readonly formatMinutes = formatMinutes;

  readonly unreadNotes = computed(() => (this.data()?.notes ?? []).filter((n) => !n.is_acknowledged));

  readonly headline = computed(() => {
    const kpis = this.data()?.kpis;
    if (!kpis) return '';
    if (kpis.below_target_count === 0) return 'Tüm ölçülen alanlarda hedeflerinizi karşılıyorsunuz. Harika gidiyorsunuz.';
    if (kpis.high_severity_count > 0) {
      return `${kpis.below_target_count} konuda hedef altındasınız; ${kpis.high_severity_count} tanesi öncelikli odak gerektiriyor.`;
    }
    return `${kpis.below_target_count} konuda hedefe yakınsınız; küçük iyileştirmelerle hedefi yakalayabilirsiniz.`;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.performanceService.getMyInsights().subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
        this.errorMessage.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.detail || 'Performans bilgileri yüklenemedi.');
      }
    });
  }

  onAcknowledge(event: AcknowledgeEvent): void {
    this.busyNoteId.set(event.note.id);
    this.performanceService.acknowledgeNote(event.note.id, event.reply).subscribe({
      next: (updated) => {
        this.busyNoteId.set(null);
        this.replaceNote(updated);
      },
      error: () => this.busyNoteId.set(null)
    });
  }

  scrollToNotes(): void {
    if (typeof document !== 'undefined') {
      document.getElementById('notes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private replaceNote(updated: EmployeeNoteItem): void {
    const current = this.data();
    if (!current) return;
    const notes = current.notes.map((n) => (n.id === updated.id ? updated : n));
    this.data.set({
      ...current,
      notes,
      kpis: { ...current.kpis, unacknowledged_notes: notes.filter((n) => !n.is_acknowledged).length }
    });
  }
}
