import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AREA_LABELS, FocusItem, SEVERITY_LABELS } from '../../../core/models/performance.model';
import { HrIconComponent } from '../../../shared/components/hr-icon.component';

/**
 * Hedef altı konular / güçlü yönler kart listesi.
 * Personel ekranında salt okunur, yönetici ekranında "Not yaz" aksiyonlu.
 */
@Component({
  selector: 'hr-focus-list',
  standalone: true,
  imports: [CommonModule, HrIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (items().length === 0) {
      <div class="empty">
        <hr-icon [name]="variant() === 'focus' ? 'award' : 'target'" [size]="28" />
        <strong>{{ emptyTitle() }}</strong>
        <span>{{ emptyText() }}</span>
      </div>
    } @else {
      <div class="list" [class.strengths]="variant() === 'strength'">
        @for (item of items(); track item.area + item.title + item.period) {
          <article class="item" [class]="'item sev-' + (item.severity || 'LOW')" [class.strength]="variant() === 'strength'">
            <div class="head">
              <span class="area">
                <hr-icon [name]="areaIcon(item.area)" [size]="14" />
                {{ areaLabels[item.area] }}
              </span>
              @if (variant() === 'focus' && item.severity) {
                <span class="sev">{{ severityLabels[item.severity] }}</span>
              } @else if (variant() === 'strength') {
                <span class="ok"><hr-icon name="check" [size]="13" /> Hedefte</span>
              }
            </div>

            <h4>{{ item.title }}</h4>
            <span class="period">{{ item.period }}</span>

            @if (item.area === 'ANKET' || item.area === 'QUIZ' || item.area === 'MOLA') {
              <div class="meter">
                <div class="meter-bar">
                  <div class="actual" [style.width.%]="meterWidth(item.actual, item)"></div>
                  <span class="target-line" [style.left.%]="meterWidth(item.target, item)"></span>
                </div>
                <div class="meter-legend">
                  <span>Gerçekleşen <strong>{{ item.actual | number: '1.0-1' }}{{ item.area === 'ANKET' ? '' : '%' }}</strong></span>
                  <span>Hedef <strong>{{ item.target | number: '1.0-1' }}{{ item.area === 'ANKET' ? '' : '%' }}</strong></span>
                </div>
              </div>
            }

            @if (variant() === 'focus') {
              <div class="gap">
                <hr-icon name="trendDown" [size]="14" />
                {{ gapText(item) }}
              </div>
            }

            <p>{{ item.detail }}</p>

            @if (allowNote()) {
              <button type="button" class="note-btn" (click)="noteRequested.emit(item)">
                <hr-icon name="message" [size]="14" /> Bu konu için not yaz
              </button>
            }
          </article>
        }
      </div>
    }
  `,
  styles: [`
    @use '../../../shared/styles/hr-ui' as ui;
    :host { display: block; }
    .empty { @include ui.empty-state; }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 14px; }
    .item {
      @include ui.severity-stripe;
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 16px 16px 16px 20px;
      border: 1px solid ui.$line;
      border-radius: ui.$radius;
      background: ui.$surface;
      overflow: hidden;
      &::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--sev); }
      &.strength { --sev: #{ui.$success}; --sev-soft: #{ui.$success-soft}; }
    }
    .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .area { display: inline-flex; align-items: center; gap: 5px; color: ui.$muted; font-size: 11.5px; font-weight: 750; text-transform: uppercase; letter-spacing: 0.05em; }
    .sev { @include ui.badge(var(--sev), var(--sev-soft)); }
    .ok { @include ui.badge(ui.$success, ui.$success-soft); }
    h4 { margin: 2px 0 0; color: ui.$ink; font-size: 15px; font-weight: 750; }
    .period { color: ui.$subtle; font-size: 12px; }
    .meter { margin-top: 6px; }
    .meter-bar { position: relative; height: 8px; border-radius: 999px; background: ui.$line-soft; }
    .actual { height: 100%; border-radius: inherit; background: var(--sev); }
    .target-line { position: absolute; top: -4px; width: 2px; height: 16px; background: ui.$ink; border-radius: 2px; transform: translateX(-50%); }
    .meter-legend { display: flex; justify-content: space-between; margin-top: 6px; color: ui.$muted; font-size: 12px; strong { color: ui.$ink-2; } }
    .gap { display: inline-flex; align-items: center; gap: 6px; color: var(--sev); font-size: 13px; font-weight: 750; }
    p { margin: 0; color: ui.$text; font-size: 13px; line-height: 1.5; }
    .note-btn {
      align-self: flex-start;
      display: inline-flex; align-items: center; gap: 6px;
      margin-top: 4px; padding: 6px 10px;
      border: 1px solid ui.$line; border-radius: 8px;
      background: ui.$soft; color: ui.$primary;
      font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer;
      &:hover { border-color: ui.$primary; background: ui.$primary-soft; }
    }
  `]
})
export class FocusListComponent {
  readonly items = input.required<FocusItem[]>();
  readonly variant = input<'focus' | 'strength'>('focus');
  readonly allowNote = input(false);
  readonly emptyTitle = input('Hedef altında konu bulunmuyor');
  readonly emptyText = input('Tüm ölçülen alanlarda hedefler karşılanıyor.');
  readonly noteRequested = output<FocusItem>();

  readonly areaLabels = AREA_LABELS;
  readonly severityLabels = SEVERITY_LABELS;

  areaIcon(area: FocusItem['area']): string {
    return { ANKET: 'target', PUANTAJ: 'clock', MOLA: 'coffee', QUIZ: 'file' }[area] ?? 'target';
  }

  meterWidth(value: number, item: FocusItem): number {
    const max = Math.max(100, item.target, item.actual);
    return Math.min(100, Math.max(0, (value / max) * 100));
  }

  gapText(item: FocusItem): string {
    switch (item.area) {
      case 'ANKET':
        return `Hedefin ${item.gap.toLocaleString('tr-TR')} puan altında`;
      case 'QUIZ':
        return `Geçme notunun %${item.gap} altında`;
      case 'PUANTAJ':
        return `Toplam ${item.gap} dk eksik çalışma`;
      case 'MOLA':
        return `Toplam ${item.gap.toLocaleString('tr-TR')} dk mola aşımı`;
      default:
        return '';
    }
  }
}
