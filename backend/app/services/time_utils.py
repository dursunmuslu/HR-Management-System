"""
Şirket saat dilimine göre zaman yardımcıları.

Sunucu (ör. Render) UTC çalışır; vardiya ve mola planları ise
şirketin yerel saatine göre girilir. Tüm "bugün" ve "şu an"
hesapları bu modül üzerinden yapılır.
"""

from __future__ import annotations

import math
import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app.config.settings import settings


def company_tz() -> ZoneInfo:
    return ZoneInfo(settings.APP_TIMEZONE)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def now_local() -> datetime:
    return datetime.now(company_tz())


def local_today() -> date:
    return now_local().date()


def to_local(value: datetime) -> datetime:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(company_tz())


def combine_local(day: date, clock: time) -> datetime:
    return datetime.combine(day, clock).replace(tzinfo=company_tz())


_TIME_PATTERN = re.compile(r"^\s*(\d{1,2})\s*[:.]\s*(\d{2})(?:\s*[:.]\s*\d{2})?")


def parse_clock(raw: object) -> time | None:
    """
    Excel ve formlardan gelen saat değerlerini normalize eder.

    Desteklenen biçimler:
      "10:30", "10.30", "10:30:00", "10:30 - 10:45" (ilk saat alınır),
      "1900-01-01 10:30:00", Excel ondalık gün kesri (0.4375),
      datetime.time / datetime nesneleri.
    """
    if raw is None:
        return None

    if isinstance(raw, datetime):
        return raw.time().replace(second=0, microsecond=0)

    if isinstance(raw, time):
        return raw.replace(second=0, microsecond=0)

    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        if isinstance(raw, float) and math.isnan(raw):
            return None
        if 0 <= float(raw) < 1:
            total_minutes = int(round(float(raw) * 24 * 60))
            return time(total_minutes // 60 % 24, total_minutes % 60)
        return None

    text = str(raw).strip()
    if not text or text.lower() in {"nan", "none", "nat", "-", "yok"}:
        return None

    # "1900-01-01 10:30:00" veya "2026-12-17 10:30:00"
    if " " in text and re.match(r"^\d{4}-\d{2}-\d{2}", text):
        text = text.split(" ", 1)[1]

    try:
        fraction = float(text.replace(",", "."))
        if 0 <= fraction < 1 and ":" not in text:
            total_minutes = int(round(fraction * 24 * 60))
            return time(total_minutes // 60 % 24, total_minutes % 60)
    except ValueError:
        pass

    match = _TIME_PATTERN.match(text)
    if not match:
        return None

    hour, minute = int(match.group(1)), int(match.group(2))
    if hour > 23 or minute > 59:
        return None
    return time(hour, minute)


def parse_date(raw: object, fallback: date | None = None) -> date | None:
    if raw is None:
        return fallback
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw

    text = str(raw).strip()
    if not text or text.lower() in {"nan", "none", "nat"}:
        return fallback

    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text[:10], fmt).date()
        except ValueError:
            continue
    return fallback


def format_clock(value: time | None) -> str | None:
    return value.strftime("%H:%M") if value else None


def clock_range(start: time | None, minutes: int) -> str | None:
    """10:30 + 15 dk -> "10:30 - 10:45" (mevcut vardiya ekranının biçimi)."""
    if start is None:
        return None
    begin = datetime.combine(date(2000, 1, 1), start)
    end = begin + timedelta(minutes=minutes)
    return f"{begin:%H:%M} - {end:%H:%M}"


def resolve_shift_window(day: date, start: time, end: time) -> tuple[datetime, datetime]:
    """Gece vardiyası desteği: bitiş başlangıçtan önceyse ertesi güne taşınır."""
    start_dt = combine_local(day, start)
    end_dt = combine_local(day, end)
    if end_dt <= start_dt:
        end_dt += timedelta(days=1)
    return start_dt, end_dt


def resolve_planned_moment(clock: time, shift_start: datetime) -> datetime:
    """
    Planlanan saat vardiya başlangıcından 3 saatten daha önceyse
    (gece vardiyası) ertesi güne aittir.
    """
    candidate = shift_start.replace(hour=clock.hour, minute=clock.minute, second=0, microsecond=0)
    if candidate < shift_start - timedelta(hours=3):
        candidate += timedelta(days=1)
    return candidate
