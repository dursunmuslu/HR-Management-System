import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * Hafif, bağımlılıksız çizgi ikon seti (24x24, stroke tabanlı).
 * Kullanım: <hr-icon name="clock" [size]="18" />
 */
const ICONS: Record<string, string> = {
  home: 'M4 11l8-7 8 7 M6 9.5V20h12V9.5 M10 20v-6h4v6',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
  clock: 'M12 7v5l3 2 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  coffee: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9z M16 10h1.5a2.5 2.5 0 0 1 0 5H16 M8 3v3 M12 3v3',
  meal: 'M7 3v8 M5 3v4a2 2 0 0 0 4 0V3 M7 11v10 M17 21V3c-2 1-3 3.5-3 7h3',
  play: 'M8 5.5v13l10-6.5-10-6.5z',
  stop: 'M7 7h10v10H7z',
  alert: 'M12 9v4 M12 17h.01 M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  checkCircle: 'M8.5 12.5l2.5 2.5 5-5.5 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1 M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M21 19v-1a4 4 0 0 0-3-3.9 M15.5 3.2a3.5 3.5 0 0 1 0 6.6',
  upload: 'M12 15V4 M7.5 8.5 12 4l4.5 4.5 M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  download: 'M12 4v11 M7.5 10.5 12 15l4.5-4.5 M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 12h.01',
  message: 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.7A8 8 0 1 1 21 12z',
  trendUp: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
  trendDown: 'M3 7l6 6 4-4 8 8 M15 17h6v-6',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z M14 3v5h5 M9 13h6 M9 17h6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
  refresh: 'M20 11a8 8 0 0 0-14.5-4.5L4 8 M4 4v4h4 M4 13a8 8 0 0 0 14.5 4.5L20 16 M20 20v-4h-4',
  printer: 'M7 9V4h10v5 M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2 M7 14h10v6H7z',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z M8.5 14 7 21l5-3 5 3-1.5-7',
  bell: 'M18 16v-5a6 6 0 0 0-12 0v5l-2 2h16l-2-2z M10 21h4',
  x: 'M6 6l12 12 M18 6 6 18',
  chevronRight: 'M9 6l6 6-6 6',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z'
};

@Component({
  selector: 'hr-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="stroke()"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      @for (segment of segments(); track $index) {
        <path [attr.d]="segment" />
      }
    </svg>
  `,
  styles: [`:host { display: inline-flex; line-height: 0; flex-shrink: 0; }`]
})
export class HrIconComponent {
  readonly name = input.required<string>();
  readonly size = input<number>(18);
  readonly stroke = input<number>(1.8);

  readonly segments = computed(() =>
    (ICONS[this.name()] ?? ICONS['clock'])
      .split(/ (?=M)/)
      .map((part) => part.trim())
  );
}
