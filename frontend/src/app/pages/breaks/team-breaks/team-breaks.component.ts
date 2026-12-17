import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  PLAN_SOURCE_LABELS,
  ShiftImportResult,
  TeamBreakMember,
  TeamBreakOverview,
  TeamMemberStatus
} from '../../../core/models/break.model';
import { BreakService } from '../../../core/services/break.service';
import { HrIconComponent } from '../../../shared/components/hr-icon.component';
import {
  formatClock,
  formatDuration,
  formatLongDate,
  formatMs,
  initials,
  todayIso
} from '../../../shared/utils/time-format';

type StatusFilter = 'ALL' | 'BREAK' | 'OVERTIME' | 'WORKING' | 'OFF';

const STATUS_LABELS: Record<TeamMemberStatus, string> = {
  OVERTIME: 'Süre aşımında',
  ON_BREAK: 'Molada',
  WORKING: 'Çalışıyor',
  NOT_STARTED: 'Mesai başlamadı',
  OFF_SHIFT: 'Mesai dışı'
};

@Component({
  selector: 'app-team-breaks',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HrIconComponent],
  templateUrl: './team-breaks.component.html',
  styleUrl: './team-breaks.component.scss'
})
export class TeamBreaksComponent implements OnInit, OnDestroy {
  private readonly breakService = inject(BreakService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly overview = signal<TeamBreakOverview | null>(null);
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly lastUpdated = signal<Date | null>(null);

  readonly selectedDate = signal(todayIso());
  readonly statusFilter = signal<StatusFilter>('ALL');
  readonly search = signal('');

  // Excel içe aktarma
  readonly importOpen = signal(false);
  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly dragOver = signal(false);
  readonly importResult = signal<ShiftImportResult | null>(null);
  readonly importError = signal<string | null>(null);

  private readonly offsetMs = signal(0);
  private readonly tickMs = signal(Date.now());
  private timerId: ReturnType<typeof setInterval> | null = null;
  private refreshId: ReturnType<typeof setInterval> | null = null;

  readonly statusLabels = STATUS_LABELS;
  readonly sourceLabels = PLAN_SOURCE_LABELS;
  readonly formatDuration = formatDuration;
  readonly formatClock = formatClock;
  readonly initials = initials;

  readonly isToday = computed(() => this.selectedDate() === todayIso());
  readonly now = computed(() => this.tickMs() + this.offsetMs());
  readonly dateLabel = computed(() => formatLongDate(this.selectedDate()));

  readonly filters: { key: StatusFilter; label: string }[] = [
    { key: 'ALL', label: 'Tümü' },
    { key: 'BREAK', label: 'Molada' },
    { key: 'OVERTIME', label: 'Süre aşımı' },
    { key: 'WORKING', label: 'Çalışıyor' },
    { key: 'OFF', label: 'Mesai dışı' }
  ];

  readonly filterCounts = computed(() => {
    const rows = this.overview()?.employees ?? [];
    return {
      ALL: rows.length,
      BREAK: rows.filter((r) => r.status === 'ON_BREAK' || r.status === 'OVERTIME').length,
      OVERTIME: rows.filter((r) => r.status === 'OVERTIME').length,
      WORKING: rows.filter((r) => r.status === 'WORKING').length,
      OFF: rows.filter((r) => r.status === 'OFF_SHIFT' || r.status === 'NOT_STARTED').length
    } as Record<StatusFilter, number>;
  });

  readonly rows = computed(() => {
    const term = this.search().trim().toLocaleLowerCase('tr-TR');
    const filter = this.statusFilter();
    return (this.overview()?.employees ?? []).filter((row) => {
      const matchesFilter =
        filter === 'ALL' ||
        (filter === 'BREAK' && (row.status === 'ON_BREAK' || row.status === 'OVERTIME')) ||
        (filter === 'OVERTIME' && row.status === 'OVERTIME') ||
        (filter === 'WORKING' && row.status === 'WORKING') ||
        (filter === 'OFF' && (row.status === 'OFF_SHIFT' || row.status === 'NOT_STARTED'));
      const matchesSearch =
        !term ||
        `${row.full_name} ${row.team_name} ${row.position} ${row.employee_number}`
          .toLocaleLowerCase('tr-TR')
          .includes(term);
      return matchesFilter && matchesSearch;
    });
  });

  ngOnInit(): void {
    this.load();
    if (this.isBrowser) {
      this.timerId = setInterval(() => this.tickMs.set(Date.now()), 1000);
      this.refreshId = setInterval(() => {
        if (this.isToday()) this.load(true);
      }, 20_000);
    }
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
    if (this.refreshId) clearInterval(this.refreshId);
  }

  load(silent = false): void {
    if (silent) {
      this.refreshing.set(true);
    } else {
      this.loading.set(true);
    }
    this.breakService.getTeamLive(this.isToday() ? undefined : this.selectedDate()).subscribe({
      next: (data) => {
        this.offsetMs.set(new Date(data.server_time).getTime() - Date.now());
        this.tickMs.set(Date.now());
        this.overview.set(data);
        this.loading.set(false);
        this.refreshing.set(false);
        this.errorMessage.set(null);
        this.lastUpdated.set(new Date());
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.refreshing.set(false);
        this.errorMessage.set(err?.error?.detail || 'Ekip verisi yüklenemedi.');
      }
    });
  }

  onDateChange(value: string): void {
    this.selectedDate.set(value || todayIso());
    this.load();
  }

  liveRemaining(row: TeamBreakMember): number {
    if (!row.active_break) return 0;
    return Math.round((new Date(row.active_break.expected_end_at).getTime() - this.now()) / 1000);
  }

  liveLabel(row: TeamBreakMember): string {
    const remaining = this.liveRemaining(row);
    return remaining < 0 ? `+${formatMs(remaining)}` : formatMs(remaining);
  }

  liveProgress(row: TeamBreakMember): number {
    if (!row.active_break) return 0;
    const ratio = 1 - this.liveRemaining(row) / row.active_break.allowed_seconds;
    return Math.min(100, Math.max(0, ratio * 100));
  }

  effectiveStatus(row: TeamBreakMember): TeamMemberStatus {
    if (row.active_break && this.isToday()) {
      return this.liveRemaining(row) < 0 ? 'OVERTIME' : 'ON_BREAK';
    }
    return row.status;
  }

  quotaDots(row: TeamBreakMember): boolean[] {
    return Array.from({ length: row.plan.short_break_quota }, (_, i) => i < row.usage.short_used);
  }

  // ------------------------------------------------------------ Excel import
  toggleImport(): void {
    this.importOpen.update((v) => !v);
  }

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.pickFile(input.files?.[0] ?? null);
    input.value = '';
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    this.pickFile(event.dataTransfer?.files?.[0] ?? null);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }

  private pickFile(file: File | null): void {
    this.importError.set(null);
    this.importResult.set(null);
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      this.importError.set('Lütfen .xlsx, .xls veya .csv uzantılı bir dosya seçin.');
      return;
    }
    this.selectedFile.set(file);
  }

  upload(): void {
    const file = this.selectedFile();
    if (!file) return;
    this.uploading.set(true);
    this.importError.set(null);

    this.breakService.uploadDailyPlan(file).subscribe({
      next: (result) => {
        this.uploading.set(false);
        this.importResult.set(result);
        this.selectedFile.set(null);
        this.load(true);
      },
      error: (err: HttpErrorResponse) => {
        this.uploading.set(false);
        this.importError.set(err?.error?.detail || 'Excel aktarımı başarısız oldu.');
      }
    });
  }

  downloadTemplate(): void {
    if (!this.isBrowser) return;
    this.breakService.downloadTemplate(this.selectedDate()).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `gunluk_mola_plani_${this.selectedDate()}.xlsx`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.importError.set('Şablon indirilemedi.')
    });
  }

  trackRow = (_: number, row: TeamBreakMember): number => row.employee_id;
}
