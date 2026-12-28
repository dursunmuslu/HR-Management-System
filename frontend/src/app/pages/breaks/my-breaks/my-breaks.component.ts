import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';

import {
  BreakHistoryDay,
  BreakSessionItem,
  BreakType,
  MyBreakState,
  PLAN_SOURCE_LABELS,
  ShiftPhase
} from '../../../core/models/break.model';
import { BreakAlert, BreakAlertService } from '../../../core/services/break-alert.service';
import { BreakService } from '../../../core/services/break.service';
import { HrIconComponent } from '../../../shared/components/hr-icon.component';
import {
  formatClock,
  formatDeviation,
  formatDuration,
  formatHms,
  formatLongDate,
  formatMs,
  formatShortDate
} from '../../../shared/utils/time-format';

interface PlanForm {
  quota: number;
  breaks: string[];
  meal: string;
  start: string;
  end: string;
}

/** Personelin ertelediği hatırlatmalar; plan değişmez, yalnızca uyarı kayar. */
type SnoozeState = Partial<Record<BreakType, { key: string; until: number }>>;

interface TimelineMarker {
  left: number;
  label: string;
  type: BreakType;
  done: boolean;
}

const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const MEAL_RADAR_SECONDS = 90 * 60;
const WARNING_SECONDS = 120;
const SNOOZE_KEY = 'hr_break_snooze';

@Component({
  selector: 'app-my-breaks',
  standalone: true,
  imports: [CommonModule, FormsModule, HrIconComponent],
  templateUrl: './my-breaks.component.html',
  styleUrl: './my-breaks.component.scss'
})
export class MyBreaksComponent implements OnInit, OnDestroy {
  private readonly breakService = inject(BreakService);
  private readonly breakAlerts = inject(BreakAlertService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  // ------------------------------------------------------------------ state
  readonly state = signal<MyBreakState | null>(null);
  readonly history = signal<BreakHistoryDay[]>([]);
  readonly loading = signal(true);
  readonly pending = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly toast = signal<{ kind: 'info' | 'success' | 'danger'; text: string } | null>(null);
  readonly editing = signal(false);
  readonly showReport = signal(false);
  readonly snoozeOptions = [15, 30, 60];
  private readonly snooze = signal<SnoozeState>({});

  private readonly serverOffsetMs = signal(0);
  private readonly tickMs = signal(Date.now());

  planForm: PlanForm = { quota: 3, breaks: ['', '', '', ''], meal: '', start: '', end: '' };
  readonly quotaOptions = [1, 2, 3, 4];

  private timerId: ReturnType<typeof setInterval> | null = null;
  private refreshId: ReturnType<typeof setInterval> | null = null;
  private toastId: ReturnType<typeof setTimeout> | null = null;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private readonly notified = new Set<string>();
  private audioContext: AudioContext | null = null;

  readonly ringCircumference = RING_CIRCUMFERENCE;
  readonly ringRadius = RING_RADIUS;
  readonly sourceLabels = PLAN_SOURCE_LABELS;

  // --------------------------------------------------------------- computed
  readonly now = computed(() => new Date(this.tickMs() + this.serverOffsetMs()));

  readonly plan = computed(() => this.state()?.plan ?? null);
  readonly usage = computed(() => this.state()?.usage ?? null);
  readonly active = computed(() => this.state()?.active_break ?? null);

  readonly shiftStart = computed(() => (this.plan() ? new Date(this.plan()!.shift_start_at) : null));
  readonly shiftEnd = computed(() => (this.plan() ? new Date(this.plan()!.shift_end_at) : null));

  readonly phase = computed<ShiftPhase>(() => {
    const start = this.shiftStart();
    const end = this.shiftEnd();
    const now = this.now();
    if (!start || !end) return 'ON_SHIFT';
    if (now < start) return 'PRE_SHIFT';
    if (now >= end) return 'POST_SHIFT';
    return 'ON_SHIFT';
  });

  readonly shiftProgress = computed(() => {
    const start = this.shiftStart();
    const end = this.shiftEnd();
    if (!start || !end) return 0;
    const total = end.getTime() - start.getTime();
    const elapsed = this.now().getTime() - start.getTime();
    return Math.min(100, Math.max(0, (elapsed / total) * 100));
  });

  readonly shiftCountdown = computed(() => {
    const now = this.now().getTime();
    if (this.phase() === 'PRE_SHIFT') return formatHms((this.shiftStart()!.getTime() - now) / 1000);
    if (this.phase() === 'ON_SHIFT') return formatHms((this.shiftEnd()!.getTime() - now) / 1000);
    return '00:00:00';
  });

  readonly activeRemaining = computed(() => {
    const active = this.active();
    if (!active) return 0;
    return Math.round((new Date(active.expected_end_at).getTime() - this.now().getTime()) / 1000);
  });

  readonly isOvertime = computed(() => !!this.active() && this.activeRemaining() < 0);
  readonly isCritical = computed(() => !!this.active() && this.activeRemaining() <= WARNING_SECONDS);

  readonly ringOffset = computed(() => {
    const active = this.active();
    if (!active) return RING_CIRCUMFERENCE;
    if (this.isOvertime()) return 0;
    const ratio = Math.min(1, Math.max(0, this.activeRemaining() / active.allowed_seconds));
    return RING_CIRCUMFERENCE * (1 - ratio);
  });

  readonly activeDisplay = computed(() => {
    const remaining = this.activeRemaining();
    return remaining < 0 ? `+${formatMs(remaining)}` : formatMs(remaining);
  });

  readonly nextBreakSeconds = computed(() => {
    const next = this.state()?.next_planned_break;
    if (!next) return null;
    return Math.round((this.dueAt('SHORT', next.at) - this.now().getTime()) / 1000);
  });

  readonly mealSeconds = computed(() => {
    const meal = this.state()?.planned_meal;
    if (!meal) return null;
    return Math.round((this.dueAt('MEAL', meal.at) - this.now().getTime()) / 1000);
  });

  readonly showMealRadar = computed(() => {
    const secs = this.mealSeconds();
    return secs !== null && secs <= MEAL_RADAR_SECONDS && !this.active();
  });

  readonly quotaDots = computed(() => {
    const usage = this.usage();
    const plan = this.plan();
    if (!usage || !plan) return [];
    return Array.from({ length: plan.short_break_quota }, (_, i) => i < usage.short_used);
  });

  readonly breakBudgetPercent = computed(() => {
    const usage = this.usage();
    if (!usage || !usage.allowed_break_seconds) return 0;
    return Math.min(100, (usage.total_break_seconds / usage.allowed_break_seconds) * 100);
  });

  readonly timeline = computed<TimelineMarker[]>(() => {
    const plan = this.plan();
    const start = this.shiftStart();
    const end = this.shiftEnd();
    const usage = this.usage();
    if (!plan || !start || !end || !usage) return [];

    const total = end.getTime() - start.getTime();
    const place = (clock: string): number => {
      const [h, m] = clock.split(':').map(Number);
      const at = new Date(start);
      at.setHours(h, m, 0, 0);
      if (at.getTime() < start.getTime() - 3 * 3600 * 1000) at.setDate(at.getDate() + 1);
      return Math.min(100, Math.max(0, ((at.getTime() - start.getTime()) / total) * 100));
    };

    const markers: TimelineMarker[] = [];
    plan.planned_breaks.forEach((clock, index) => {
      if (clock) {
        markers.push({ left: place(clock), label: `${index + 1}. mola • ${clock}`, type: 'SHORT', done: index < usage.short_used });
      }
    });
    if (plan.planned_meal) {
      markers.push({ left: place(plan.planned_meal), label: `Yemek • ${plan.planned_meal}`, type: 'MEAL', done: usage.meal_used });
    }
    return markers;
  });

  readonly completedSessions = computed(() =>
    (this.state()?.sessions ?? []).filter((s) => s.status === 'COMPLETED')
  );

  readonly reportSessions = computed(() => [...this.completedSessions()].reverse());

  readonly headerDate = computed(() => (this.state() ? formatLongDate(this.state()!.work_date) : ''));

  // ---------------------------------------------------------------- helpers
  readonly formatClock = formatClock;
  readonly formatDuration = formatDuration;
  readonly formatHms = formatHms;
  readonly formatShortDate = formatShortDate;
  readonly formatDeviation = formatDeviation;

  ngOnInit(): void {
    this.load();
    this.loadHistory();

    if (this.isBrowser) {
      this.restoreSnooze();
      this.timerId = setInterval(() => {
        this.tickMs.set(Date.now());
        this.checkAlerts();
      }, 1000);

      // Sunucu ile eşitlik: 60 sn'de bir ve sekmeye dönüldüğünde tazele
      this.refreshId = setInterval(() => this.load(true), 60_000);
      document.addEventListener('visibilitychange', this.onVisibility);
      this.destroyRef.onDestroy(() => document.removeEventListener('visibilitychange', this.onVisibility));
    }
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
    if (this.refreshId) clearInterval(this.refreshId);
    if (this.toastId) clearTimeout(this.toastId);
    this.releaseWakeLock();
    this.audioContext?.close().catch(() => undefined);
  }

  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'visible') {
      this.load(true);
      if (this.active()) this.requestWakeLock();
    }
  };

  // ---------------------------------------------------------------- erteleme
  /** Hatırlatmanın geçerli zamanı: ertelendiyse erteleme saati, değilse plan. */
  private dueAt(type: BreakType, plannedAt: string): number {
    const planned = new Date(plannedAt).getTime();
    return Math.max(planned, this.snoozeUntil(type) ?? 0);
  }

  private snoozeUntil(type: BreakType): number | null {
    const entry = this.snooze()[type];
    return entry && entry.key === this.snoozeKey(type) ? entry.until : null;
  }

  /** Erteleme yalnızca aynı kişi, aynı iş günü ve aynı sıradaki mola için geçerlidir. */
  private snoozeKey(type: BreakType): string {
    const s = this.state();
    return s ? `${s.employee.id}|${s.work_date}|${type === 'SHORT' ? s.usage.short_used : 'meal'}` : '';
  }

  snoozedUntil(type: BreakType): string | null {
    const until = this.snoozeUntil(type);
    return until ? formatClock(new Date(until).toISOString()) : null;
  }

  postpone(type: BreakType, minutes: number): void {
    const next: SnoozeState = {
      ...this.snooze(),
      [type]: { key: this.snoozeKey(type), until: this.now().getTime() + minutes * 60_000 }
    };
    this.snooze.set(next);
    try {
      localStorage.setItem(SNOOZE_KEY, JSON.stringify(next));
    } catch {
      /* Depolama kapalıysa erteleme sayfa açık kaldıkça geçerlidir */
    }
    this.unlockAudio();
    void this.breakAlerts.requestPermission().then(() => this.syncAlerts());
    this.showToast('info', `Hatırlatma ${this.snoozedUntil(type)} saatine ertelendi. Mola hakkınız duruyor.`);
  }

  private restoreSnooze(): void {
    try {
      const saved = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? 'null') as SnoozeState | null;
      if (saved) this.snooze.set(saved);
    } catch {
      /* Bozuk kayıt yok sayılır */
    }
  }

  /** Telefon bildirimlerini güncel duruma göre yeniden planlar. */
  private syncAlerts(): void {
    const s = this.state();
    if (!s) return;
    const toDevice = (ms: number): Date => new Date(ms - this.serverOffsetMs());
    const alerts: BreakAlert[] = [];

    if (s.active_break) {
      const a = s.active_break;
      const end = new Date(a.expected_end_at).getTime();
      alerts.push(
        { id: 101, title: 'Son 2 dakika', body: `${a.title} bitmek üzere. Dönüş saati: ${formatClock(a.expected_end_at)}`, at: toDevice(end - WARNING_SECONDS * 1000) },
        { id: 102, title: 'Mola süresi doldu', body: 'Molayı bitirip çalışmaya dönebilirsiniz.', at: toDevice(end) }
      );
    } else {
      if (s.next_planned_break) {
        alerts.push({ id: 103, title: 'Mola saatiniz geldi', body: 'Hazır olduğunuzda molanızı başlatın veya erteleyin.', at: toDevice(this.dueAt('SHORT', s.next_planned_break.at)) });
      }
      if (s.planned_meal) {
        alerts.push({ id: 104, title: 'Yemek saatiniz geldi', body: 'Hazır olduğunuzda yemek molanızı başlatın veya erteleyin.', at: toDevice(this.dueAt('MEAL', s.planned_meal.at)) });
      }
    }
    this.breakAlerts.sync(alerts);
  }

  // ------------------------------------------------------------------- data
  load(silent = false): void {
    if (!silent) this.loading.set(true);
    this.breakService.getMyToday().subscribe({
      next: (state) => this.applyState(state),
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (!silent) this.errorMessage.set(this.extractError(err));
      }
    });
  }

  loadHistory(): void {
    this.breakService.getMyHistory(14).subscribe({
      next: (rows) => this.history.set(rows),
      error: () => this.history.set([])
    });
  }

  private applyState(state: MyBreakState): void {
    this.serverOffsetMs.set(new Date(state.server_time).getTime() - Date.now());
    this.tickMs.set(Date.now());
    this.state.set(state);
    this.loading.set(false);
    this.errorMessage.set(null);

    if (state.active_break) {
      this.requestWakeLock();
    } else {
      this.releaseWakeLock();
    }

    if (!this.editing()) this.resetForm();
    this.syncAlerts();
  }

  // ---------------------------------------------------------------- actions
  startBreak(type: BreakType): void {
    if (this.pending()) return;
    this.pending.set(true);
    this.ensureNotificationPermission();
    this.unlockAudio();

    this.breakService.startBreak(type).subscribe({
      next: (state) => {
        this.pending.set(false);
        this.applyState(state);
        const minutes = type === 'MEAL' ? state.plan.meal_break_minutes : state.plan.short_break_minutes;
        this.showToast('success', `${type === 'MEAL' ? 'Yemek molası' : 'Kısa mola'} başladı. İyi dinlenmeler — ${minutes} dakikanız var.`);
      },
      error: (err: HttpErrorResponse) => {
        this.pending.set(false);
        this.showToast('danger', this.extractError(err));
      }
    });
  }

  finishBreak(): void {
    if (this.pending()) return;
    this.pending.set(true);
    this.breakService.finishBreak().subscribe({
      next: (state) => {
        this.pending.set(false);
        const last = state.sessions.find((s) => s.status === 'COMPLETED');
        this.applyState(state);
        this.loadHistory();
        if (last && last.overtime_seconds > 0) {
          this.showToast('danger', `Mola tamamlandı. Süre ${formatDuration(last.overtime_seconds)} aşıldı.`);
        } else {
          this.showToast('success', 'Mola tamamlandı. Tam vaktinde döndünüz, teşekkürler.');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.pending.set(false);
        this.showToast('danger', this.extractError(err));
      }
    });
  }

  openEditor(): void {
    this.resetForm();
    this.editing.set(true);
  }

  cancelEdit(): void {
    this.editing.set(false);
    this.resetForm();
  }

  setQuota(quota: number): void {
    const used = this.usage()?.short_used ?? 0;
    if (quota < used) {
      this.showToast('danger', `Bugün ${used} mola kullandınız; hakkı bunun altına düşüremezsiniz.`);
      return;
    }
    this.planForm.quota = quota;
  }

  savePlan(): void {
    this.pending.set(true);
    const payload = {
      short_break_quota: this.planForm.quota,
      planned_breaks: this.planForm.breaks.slice(0, this.planForm.quota).map((v) => v || null),
      planned_meal: this.planForm.meal || null,
      start_time: this.planForm.start || null,
      end_time: this.planForm.end || null
    };

    this.breakService.updateMyPlan(payload).subscribe({
      next: (state) => {
        this.pending.set(false);
        this.editing.set(false);
        this.applyState(state);
        this.showToast('success', 'Günlük mola planınız kaydedildi.');
      },
      error: (err: HttpErrorResponse) => {
        this.pending.set(false);
        this.showToast('danger', this.extractError(err));
      }
    });
  }

  printReport(): void {
    if (this.isBrowser) window.print();
  }

  sessionDeviation(session: BreakSessionItem): string | null {
    return formatDeviation(session.planned_time, session.deviation_minutes);
  }

  phaseLabel(): string {
    switch (this.phase()) {
      case 'PRE_SHIFT':
        return 'Mesai başlangıcına kalan';
      case 'ON_SHIFT':
        return 'Paydosa kalan süre';
      default:
        return 'Mesai tamamlandı';
    }
  }

  trackSession = (_: number, item: BreakSessionItem): number => item.id;

  private resetForm(): void {
    const plan = this.plan();
    if (!plan) return;
    const breaks = [...plan.planned_breaks.map((b) => b ?? '')];
    while (breaks.length < 4) breaks.push('');
    this.planForm = {
      quota: plan.short_break_quota,
      breaks,
      meal: plan.planned_meal ?? '',
      start: plan.start_time,
      end: plan.end_time
    };
  }

  // ------------------------------------------------------- notifications
  private checkAlerts(): void {
    const active = this.active();
    if (!active) {
      this.checkReminder('SHORT', this.nextBreakSeconds());
      this.checkReminder('MEAL', this.mealSeconds());
      return;
    }
    const remaining = this.activeRemaining();
    const label = active.break_type === 'MEAL' ? 'Yemek molası' : `${active.sequence_no}. mola`;

    const warnKey = `${active.id}-warn`;
    if (remaining <= WARNING_SECONDS && remaining > 0 && !this.notified.has(warnKey)) {
      this.notified.add(warnKey);
      this.notify('Son 2 dakika', `${label} bitmek üzere. Dönüş saati: ${formatClock(active.expected_end_at)}`);
      this.showToast('info', `${label} için son 2 dakika.`);
      this.beep(1);
    }

    const endKey = `${active.id}-end`;
    if (remaining <= 0 && !this.notified.has(endKey)) {
      this.notified.add(endKey);
      this.notify('Mola süresi doldu', `${label} tamamlandı. Lütfen molayı bitirip çalışmaya dönün.`);
      this.showToast('danger', 'Mola süresi doldu. Molayı bitirmeyi unutmayın.');
      this.beep(3);
      if (this.isBrowser && 'vibrate' in navigator) navigator.vibrate?.([300, 150, 300]);
    }
  }

  /** Planlanan (veya ertelenen) saat geldiğinde bir kez uyarır; molayı başlatmaz. */
  private checkReminder(type: BreakType, seconds: number | null): void {
    if (seconds === null || seconds > 0 || seconds < -60) return;
    const key = `${this.snoozeKey(type)}-${type}-${this.snoozedUntil(type) ?? 'plan'}`;
    if (this.notified.has(key)) return;
    this.notified.add(key);
    const title = type === 'MEAL' ? 'Yemek saatiniz geldi' : 'Mola saatiniz geldi';
    this.notify(title, 'Hazır olduğunuzda başlatın veya erteleyin.');
    this.showToast('info', `${title}. Hazır olduğunuzda başlatın veya erteleyin.`);
    this.beep(1);
  }

  private ensureNotificationPermission(): void {
    if (this.breakAlerts.isNative) {
      void this.breakAlerts.requestPermission().then(() => this.syncAlerts());
      return;
    }
    if (!this.isBrowser || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      Notification.requestPermission().catch(() => undefined);
    }
  }

  private notify(title: string, body: string): void {
    if (!this.isBrowser || !('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      new Notification(title, { body, tag: 'hr-break', requireInteraction: true });
    } catch {
      /* Bazı mobil WebView'lerde desteklenmez – uygulama içi uyarı yeterli */
    }
  }

  private unlockAudio(): void {
    if (!this.isBrowser || this.audioContext) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) this.audioContext = new Ctx();
  }

  private beep(times: number): void {
    const ctx = this.audioContext;
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.45;
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.32);
    }
  }

  private async requestWakeLock(): Promise<void> {
    if (!this.isBrowser || this.wakeLock) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    try {
      this.wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  private releaseWakeLock(): void {
    this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
  }

  private showToast(kind: 'info' | 'success' | 'danger', text: string): void {
    this.toast.set({ kind, text });
    if (this.toastId) clearTimeout(this.toastId);
    if (this.isBrowser) this.toastId = setTimeout(() => this.toast.set(null), 5000);
  }

  private extractError(err: HttpErrorResponse): string {
    const detail = err?.error?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
    return 'İşlem tamamlanamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.';
  }
}
