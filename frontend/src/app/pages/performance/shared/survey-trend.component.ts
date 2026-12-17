import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

interface TrendPoint {
  period: string;
  avg_actual: number;
  avg_target: number;
}

/** Dönemsel anket ortalaması: gerçekleşen (bar) ve hedef (çizgi). */
@Component({
  selector: 'hr-survey-trend',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (points().length === 0) {
      <div class="empty">Henüz anket puanı yüklenmedi.</div>
    } @else {
      <div class="chart">
        @for (p of bars(); track p.period) {
          <div class="col">
            <div class="plot">
              <span class="target" [style.bottom.%]="p.targetPct" [attr.title]="'Hedef ' + p.avg_target"></span>
              <div class="bar" [class.below]="p.avg_actual < p.avg_target" [style.height.%]="p.actualPct">
                <span class="val">{{ p.avg_actual | number: '1.0-1' }}</span>
              </div>
            </div>
            <span class="label">{{ p.period }}</span>
          </div>
        }
      </div>
      <div class="legend">
        <span><i class="sw ok"></i> Hedefte</span>
        <span><i class="sw below"></i> Hedef altı</span>
        <span><i class="ln"></i> Hedef</span>
      </div>
    }
  `,
  styles: [`
    @use '../../../shared/styles/hr-ui' as ui;
    :host { display: block; }
    .empty { padding: 24px; color: ui.$muted; font-size: 13px; text-align: center; }
    .chart { display: flex; align-items: flex-end; gap: 18px; height: 190px; padding: 8px 4px 0; }
    .col { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 8px; height: 100%; }
    .plot { position: relative; flex: 1; width: 100%; max-width: 72px; }
    .bar {
      position: absolute; bottom: 0; left: 0; right: 0;
      border-radius: 8px 8px 3px 3px; background: ui.$success;
      transition: height 0.6s ease;
      &.below { background: ui.$danger; }
    }
    .val { position: absolute; top: -20px; left: 0; right: 0; text-align: center; color: ui.$ink-2; font-size: 12px; font-weight: 800; }
    .target { position: absolute; left: -6px; right: -6px; height: 0; border-top: 2px dashed ui.$ink; z-index: 1; }
    .label { color: ui.$muted; font-size: 12px; font-weight: 650; }
    .legend { display: flex; gap: 16px; margin-top: 14px; color: ui.$muted; font-size: 12px; }
    .sw { display: inline-block; width: 10px; height: 10px; margin-right: 4px; border-radius: 3px; }
    .sw.ok { background: ui.$success; }
    .sw.below { background: ui.$danger; }
    .ln { display: inline-block; width: 16px; margin-right: 4px; border-top: 2px dashed ui.$ink; vertical-align: middle; }
  `]
})
export class SurveyTrendComponent {
  readonly points = input.required<TrendPoint[]>();

  readonly bars = computed(() => {
    const pts = this.points();
    const max = Math.max(100, ...pts.map((p) => Math.max(p.avg_actual, p.avg_target)));
    return pts.map((p) => ({
      ...p,
      actualPct: (p.avg_actual / max) * 88,
      targetPct: (p.avg_target / max) * 88
    }));
  });
}
