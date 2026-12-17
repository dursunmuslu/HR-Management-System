import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import {
  CATEGORY_LABELS,
  EmployeeNoteItem,
  FocusItem,
  NoteCategory,
  NotePriority,
  PRIORITY_LABELS,
  PerformanceInsights,
  TeamPerformanceOverview,
  TeamPerformanceRow,
  AREA_LABELS
} from '../../../core/models/performance.model';
import { AuthService } from '../../../core/services/auth.service';
import { PerformanceService } from '../../../core/services/performance.service';
import { HrIconComponent } from '../../../shared/components/hr-icon.component';
import { formatDateTime, formatMinutes, initials } from '../../../shared/utils/time-format';
import { FocusListComponent } from '../shared/focus-list.component';
import { NoteTimelineComponent } from '../shared/note-timeline.component';
import { SurveyTrendComponent } from '../shared/survey-trend.component';

interface NoteDraft {
  category: NoteCategory;
  priority: NotePriority;
  related_metric: string;
  content: string;
}

const AREA_TO_CATEGORY: Record<FocusItem['area'], NoteCategory> = {
  ANKET: 'PERFORMANS',
  PUANTAJ: 'PUANTAJ',
  MOLA: 'MOLA',
  QUIZ: 'QUIZ'
};

const QUICK_TEMPLATES: { label: string; category: NoteCategory; text: string }[] = [
  {
    label: 'Koçluk görüşmesi',
    category: 'PERFORMANS',
    text: 'Bu dönemki sonuçlarını birlikte değerlendirmek için kısa bir koçluk görüşmesi planlayalım. Hedefe ulaşmak için hangi desteğe ihtiyaç duyduğunu konuşalım.'
  },
  {
    label: 'Mola hatırlatma',
    category: 'MOLA',
    text: 'Son günlerde mola dönüşlerinde süre aşımı görüyoruz. Planlı saatlere ve dönüş sürelerine dikkat etmeni rica ederim; zorlandığın bir durum varsa bana iletebilirsin.'
  },
  {
    label: 'Puantaj eksiği',
    category: 'PUANTAJ',
    text: 'Puantaj kayıtlarında beklenen sürenin altında kalan günler var. Giriş-çıkış ve login sürelerini birlikte kontrol edelim.'
  },
  {
    label: 'Takdir',
    category: 'TAKDIR',
    text: 'Bu dönemki performansın ve ekibe katkın için teşekkür ederim. Bu şekilde devam!'
  }
];

@Component({
  selector: 'app-team-coaching',
  standalone: true,
  imports: [CommonModule, FormsModule, HrIconComponent, FocusListComponent, NoteTimelineComponent, SurveyTrendComponent],
  templateUrl: './team-coaching.component.html',
  styleUrl: './team-coaching.component.scss'
})
export class TeamCoachingComponent implements OnInit {
  private readonly performanceService = inject(PerformanceService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly overview = signal<TeamPerformanceOverview | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly selectedId = signal<number | null>(null);
  readonly detail = signal<PerformanceInsights | null>(null);
  readonly detailLoading = signal(false);

  readonly search = signal('');
  readonly onlyBelowTarget = signal(false);

  readonly saving = signal(false);
  readonly composerError = signal<string | null>(null);
  readonly composerSuccess = signal<string | null>(null);
  draft: NoteDraft = this.emptyDraft();

  readonly categories = Object.keys(CATEGORY_LABELS) as NoteCategory[];
  readonly priorities = Object.keys(PRIORITY_LABELS) as NotePriority[];
  readonly categoryLabels = CATEGORY_LABELS;
  readonly priorityLabels = PRIORITY_LABELS;
  readonly areaLabels = AREA_LABELS;
  readonly templates = QUICK_TEMPLATES;
  readonly initials = initials;
  readonly formatDateTime = formatDateTime;
  readonly formatMinutes = formatMinutes;

  readonly currentUserId = computed(() => this.authService.getStoredUser()?.id ?? null);
  readonly isCompanyManager = computed(() => this.authService.isManager());

  readonly rows = computed(() => {
    const term = this.search().trim().toLocaleLowerCase('tr-TR');
    return (this.overview()?.employees ?? []).filter((row) => {
      if (this.onlyBelowTarget() && row.kpis.below_target_count === 0) return false;
      if (!term) return true;
      return `${row.full_name} ${row.team_name} ${row.position} ${row.employee_number}`
        .toLocaleLowerCase('tr-TR')
        .includes(term);
    });
  });

  ngOnInit(): void {
    const fromQuery = Number(this.route.snapshot.queryParamMap.get('employee'));
    this.loadOverview(Number.isFinite(fromQuery) && fromQuery > 0 ? fromQuery : null);
  }

  loadOverview(preselect: number | null = null): void {
    this.loading.set(true);
    this.performanceService.getTeamOverview().subscribe({
      next: (data) => {
        this.overview.set(data);
        this.loading.set(false);
        this.errorMessage.set(null);
        const target = preselect ?? this.selectedId() ?? data.employees[0]?.id ?? null;
        if (target) this.select(target);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.detail || 'Ekip performans verisi yüklenemedi.');
      }
    });
  }

  select(employeeId: number): void {
    this.selectedId.set(employeeId);
    this.detailLoading.set(true);
    this.composerError.set(null);
    this.composerSuccess.set(null);
    this.draft = this.emptyDraft();
    this.router.navigate([], { relativeTo: this.route, queryParams: { employee: employeeId }, replaceUrl: true });

    this.performanceService.getEmployeeInsights(employeeId).subscribe({
      next: (data) => {
        this.detail.set(data);
        this.detailLoading.set(false);
      },
      error: () => {
        this.detail.set(null);
        this.detailLoading.set(false);
      }
    });
  }

  prefillFromFocus(item: FocusItem): void {
    this.draft = {
      category: AREA_TO_CATEGORY[item.area],
      priority: item.severity === 'HIGH' ? 'HIGH' : 'NORMAL',
      related_metric: `${item.title} • ${item.period}`.slice(0, 150),
      content: this.draft.content
    };
    this.scrollToComposer();
  }

  applyTemplate(template: { category: NoteCategory; text: string }): void {
    this.draft = { ...this.draft, category: template.category, content: template.text };
  }

  saveNote(): void {
    const employeeId = this.selectedId();
    const content = this.draft.content.trim();
    if (!employeeId) return;
    if (content.length < 3) {
      this.composerError.set('Not en az 3 karakter olmalıdır.');
      return;
    }

    this.saving.set(true);
    this.composerError.set(null);
    this.performanceService
      .addNote(employeeId, {
        category: this.draft.category,
        priority: this.draft.priority,
        related_metric: this.draft.related_metric.trim() || null,
        content
      })
      .subscribe({
        next: (note) => {
          this.saving.set(false);
          this.draft = this.emptyDraft();
          this.composerSuccess.set('Not personele iletildi.');
          this.patchNotes((notes) => [note, ...notes]);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.composerError.set(err?.error?.detail || 'Not kaydedilemedi.');
        }
      });
  }

  deleteNote(note: EmployeeNoteItem): void {
    if (typeof window !== 'undefined' && !window.confirm('Bu not kalıcı olarak silinecek. Devam edilsin mi?')) return;
    this.performanceService.deleteNote(note.id).subscribe({
      next: () => this.patchNotes((notes) => notes.filter((n) => n.id !== note.id)),
      error: (err: HttpErrorResponse) => this.composerError.set(err?.error?.detail || 'Not silinemedi.')
    });
  }

  rowSeverity(row: TeamPerformanceRow): 'HIGH' | 'MEDIUM' | 'OK' {
    if (row.kpis.high_severity_count > 0) return 'HIGH';
    if (row.kpis.below_target_count > 0) return 'MEDIUM';
    return 'OK';
  }

  private patchNotes(update: (notes: EmployeeNoteItem[]) => EmployeeNoteItem[]): void {
    const current = this.detail();
    if (!current) return;
    const notes = update(current.notes);
    const kpis = {
      ...current.kpis,
      total_notes: notes.length,
      unacknowledged_notes: notes.filter((n) => !n.is_acknowledged).length
    };
    this.detail.set({ ...current, notes, kpis });

    // Soldaki listeyi de güncel tut
    const overview = this.overview();
    if (overview) {
      this.overview.set({
        ...overview,
        employees: overview.employees.map((row) =>
          row.id === current.employee.id
            ? { ...row, kpis: { ...row.kpis, ...kpis }, last_note_at: notes[0]?.created_at ?? null }
            : row
        )
      });
    }
  }

  private scrollToComposer(): void {
    if (typeof document !== 'undefined') {
      document.getElementById('composer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  private emptyDraft(): NoteDraft {
    return { category: 'PERFORMANS', priority: 'NORMAL', related_metric: '', content: '' };
  }
}
