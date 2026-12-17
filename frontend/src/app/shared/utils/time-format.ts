/** Saat / süre biçimlendirme yardımcıları (mola ve performans ekranları). */

const pad = (value: number): string => String(Math.floor(Math.abs(value))).padStart(2, '0');

/** 3725 -> "01:02:05" */
export function formatHms(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${pad(s / 3600)}:${pad((s % 3600) / 60)}:${pad(s % 60)}`;
}

/** 125 -> "02:05" (dakika:saniye) */
export function formatMs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Math.abs(totalSeconds)));
  return `${pad(s / 60)}:${pad(s % 60)}`;
}

/** 4500 -> "1 sa 15 dk", 75 -> "1 dk 15 sn" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return m > 0 ? `${h} sa ${m} dk` : `${h} sa`;
  if (m > 0) return sec > 0 ? `${m} dk ${sec} sn` : `${m} dk`;
  return `${sec} sn`;
}

/** 95 -> "1 sa 35 dk" */
export function formatMinutes(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h > 0) return rest > 0 ? `${h} sa ${rest} dk` : `${h} sa`;
  return `${rest} dk`;
}

/** ISO -> "14:05" (cihaz saatine göre) */
export function formatClock(iso: string | null | undefined): string {
  if (!iso) return '--:--';
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Planlanan saate göre sapma metni. */
export function formatDeviation(planned: string | null, deviation: number | null): string | null {
  if (!planned || deviation === null || deviation === undefined) return null;
  if (deviation > 0) return `Plan ${planned} • ${deviation} dk geç`;
  if (deviation < 0) return `Plan ${planned} • ${Math.abs(deviation)} dk erken`;
  return `Plan ${planned} • Tam vaktinde`;
}

/** "2026-12-17" -> "17 Aralık 2026, Perşembe" */
export function formatLongDate(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  return date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long'
  });
}

/** "2026-12-17" -> "17 Ara" */
export function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  return date.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
}

/** ISO tarih-saat -> "17.12.2026 14:05" */
export function formatDateTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return `${date.toLocaleDateString('tr-TR')} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Yerel saate göre bugünün "YYYY-MM-DD" karşılığı. */
export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function initials(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase('tr-TR'))
    .join('');
}
