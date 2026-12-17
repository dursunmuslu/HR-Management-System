"""
Sabah Excel'i ile günlük vardiya & mola planı aktarımı.

Yönetici/takım lideri her sabah tek bir Excel yükler; ilgili personelin o günkü
vardiya saatleri, kısa mola hakkı, planlı mola saatleri ve yemek saati otomatik
ayarlanır. Excel ile gelen planlar kilitlidir (personel değiştiremez).

Beklenen sayfa: "Gunluk_Mola_Plani" (yoksa ilk sayfa)
Kolonlar (Türkçe veya İngilizce başlık kabul edilir):
  tc_no | sicil_no, tarih, baslangic, bitis, mola_hakki,
  mola_1, mola_2, mola_3, mola_4, yemek, mola_suresi_dk, yemek_suresi_dk
"""

from __future__ import annotations

import unicodedata
from datetime import date
from io import BytesIO

import pandas as pd
from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.utils import get_column_letter
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.employee import Employee
from app.models.quiz_and_shift import ShiftSchedule
from app.models.user import User
from app.services import time_utils as tu
from app.services.access_scope import scoped_employee_query

SHEET_NAME = "Gunluk_Mola_Plani"

COLUMN_ALIASES = {
    "tc_no": {"tc_no", "tc", "tckn", "tc_kimlik_no"},
    "employee_number": {"sicil_no", "sicil", "employee_number", "personel_no"},
    "shift_date": {"tarih", "shift_date", "date", "gun"},
    "start_time": {"baslangic", "start_time", "mesai_baslangic", "giris"},
    "end_time": {"bitis", "end_time", "mesai_bitis", "cikis", "paydos"},
    "quota": {"mola_hakki", "break_count", "kisa_mola_hakki", "mola_sayisi"},
    "break_1": {"mola_1", "break_1", "1_mola"},
    "break_2": {"mola_2", "break_2", "2_mola"},
    "break_3": {"mola_3", "break_3", "3_mola"},
    "break_4": {"mola_4", "break_4", "4_mola"},
    "meal": {"yemek", "lunch_break", "yemek_molasi", "ogle_yemegi"},
    "short_minutes": {"mola_suresi_dk", "short_break_minutes", "mola_suresi"},
    "meal_minutes": {"yemek_suresi_dk", "meal_break_minutes", "yemek_suresi"},
}


def _normalize_header(value: object) -> str:
    text = str(value or "").strip().lower()
    text = text.replace("ı", "i").replace("İ", "i")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    for ch in (" ", "-", ".", "/"):
        text = text.replace(ch, "_")
    while "__" in text:
        text = text.replace("__", "_")
    return text.strip("_")


def _map_columns(columns: list[str]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for original in columns:
        key = _normalize_header(original)
        for canonical, aliases in COLUMN_ALIASES.items():
            if key in aliases and canonical not in mapping:
                mapping[canonical] = original
    return mapping


def _cell(row: pd.Series, mapping: dict[str, str], key: str) -> object:
    column = mapping.get(key)
    if column is None:
        return None
    value = row.get(column)
    if value is None:
        return None
    text = str(value).strip()
    return None if text.lower() in {"", "nan", "none", "nat"} else value


def _clean_id(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if text.endswith(".0"):
        text = text[:-2]
    return text or None


def _int_or(value: object, default: int, low: int, high: int) -> int:
    try:
        number = int(float(str(value).replace(",", ".")))
    except (TypeError, ValueError):
        return default
    return max(low, min(high, number))


def import_daily_plan(db: Session, current_user: User, content: bytes, filename: str) -> dict:
    try:
        if filename.lower().endswith(".csv"):
            df = pd.read_csv(BytesIO(content), dtype=str)
        else:
            xls = pd.ExcelFile(BytesIO(content))
            sheet = SHEET_NAME if SHEET_NAME in xls.sheet_names else xls.sheet_names[0]
            df = pd.read_excel(xls, sheet_name=sheet, dtype=str)
    except Exception as exc:  # pragma: no cover - bozuk dosya
        raise HTTPException(status_code=400, detail=f"Dosya okunamadı: {exc}") from exc

    mapping = _map_columns(list(df.columns))
    if "tc_no" not in mapping and "employee_number" not in mapping:
        raise HTTPException(
            status_code=400,
            detail="Excel'de 'tc_no' veya 'sicil_no' kolonu bulunamadı. Şablonu indirip kullanın.",
        )

    today = tu.local_today()
    scope = scoped_employee_query(db, current_user)

    created = updated = 0
    issues: list[dict] = []
    dates: set[str] = set()

    for position, (_, row) in enumerate(df.iterrows()):
        excel_row = position + 2  # başlık satırı + 1 tabanlı
        tc = _clean_id(_cell(row, mapping, "tc_no"))
        sicil = _clean_id(_cell(row, mapping, "employee_number"))
        if not tc and not sicil:
            continue

        filters = []
        if tc:
            filters.append(Employee.tc_no == tc)
        if sicil:
            filters.append(Employee.employee_number == sicil)
        employee = scope.filter(or_(*filters)).first()
        if employee is None:
            issues.append({"row": excel_row, "identifier": tc or sicil, "reason": "Personel bulunamadı veya yetki kapsamınız dışında."})
            continue

        day = tu.parse_date(_cell(row, mapping, "shift_date")) or today
        start = tu.parse_clock(_cell(row, mapping, "start_time")) or tu.parse_clock("09:00")
        end = tu.parse_clock(_cell(row, mapping, "end_time")) or tu.parse_clock("18:00")
        short_minutes = _int_or(_cell(row, mapping, "short_minutes"), 15, 5, 60)
        meal_minutes = _int_or(_cell(row, mapping, "meal_minutes"), 30, 10, 90)

        planned = [tu.parse_clock(_cell(row, mapping, f"break_{i}")) for i in range(1, 5)]
        filled = sum(1 for p in planned if p is not None)
        quota = _int_or(_cell(row, mapping, "quota"), filled or 3, 1, 4)
        planned = [p if i < quota else None for i, p in enumerate(planned)]
        meal = tu.parse_clock(_cell(row, mapping, "meal"))

        schedule = (
            db.query(ShiftSchedule)
            .filter(
                ShiftSchedule.company_id == current_user.company_id,
                ShiftSchedule.employee_id == employee.id,
                ShiftSchedule.shift_date == day.isoformat(),
            )
            .first()
        )
        if schedule is None:
            schedule = ShiftSchedule(
                company_id=current_user.company_id,
                employee_id=employee.id,
                shift_date=day.isoformat(),
            )
            db.add(schedule)
            created += 1
        else:
            updated += 1

        schedule.start_time = tu.format_clock(start)
        schedule.end_time = tu.format_clock(end)
        schedule.short_break_quota = quota
        schedule.short_break_minutes = short_minutes
        schedule.meal_break_minutes = meal_minutes
        schedule.break_1 = tu.clock_range(planned[0], short_minutes)
        schedule.break_2 = tu.clock_range(planned[1], short_minutes)
        schedule.break_3 = tu.clock_range(planned[2], short_minutes)
        schedule.break_4 = tu.clock_range(planned[3], short_minutes)
        schedule.lunch_break = tu.clock_range(meal, meal_minutes)
        schedule.plan_source = "EXCEL"
        schedule.is_locked = True
        dates.add(day.isoformat())

    db.commit()

    processed = created + updated
    return {
        "status": "success" if processed else "warning",
        "processed": processed,
        "created": created,
        "updated": updated,
        "skipped": len(issues),
        "dates": sorted(dates),
        "issues": issues[:50],
        "message": (
            f"{processed} personelin mola planı güncellendi"
            + (f", {len(issues)} satır atlandı." if issues else ".")
        ),
    }


def build_template(db: Session, current_user: User, day: date | None = None) -> bytes:
    """Yetki kapsamındaki personelle önceden doldurulmuş şablon üretir."""
    day = day or tu.local_today()
    employees = scoped_employee_query(db, current_user).order_by(Employee.first_name).all()

    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = SHEET_NAME

    headers = [
        "tc_no", "sicil_no", "ad_soyad", "tarih", "baslangic", "bitis",
        "mola_hakki", "mola_1", "mola_2", "mola_3", "mola_4", "yemek",
        "mola_suresi_dk", "yemek_suresi_dk",
    ]
    ws.append(headers)

    header_fill = PatternFill("solid", fgColor="0F172A")
    thin = Side(style="thin", color="E2E8F0")
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 24

    defaults = ["09:00", "18:00", 3, "10:30", "15:00", "16:45", "", "12:30", 15, 30]
    rows = employees or [None]
    for emp in rows:
        ws.append([
            emp.tc_no if emp else "12345678901",
            emp.employee_number if emp else "P001",
            f"{emp.first_name} {emp.last_name}" if emp else "Örnek Personel",
            day.isoformat(),
            *defaults,
        ])

    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.border = Border(top=thin, bottom=thin, left=thin, right=thin)
            cell.number_format = "@"

    quota_rule = DataValidation(type="whole", operator="between", formula1="1", formula2="4", allow_blank=True)
    quota_rule.error = "Mola hakkı 1 ile 4 arasında olmalıdır."
    ws.add_data_validation(quota_rule)
    quota_rule.add(f"G2:G{ws.max_row + 200}")

    widths = [14, 11, 24, 12, 11, 10, 11, 9, 9, 9, 9, 9, 15, 16]
    for i, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = width
    ws.freeze_panes = "D2"

    guide = wb.create_sheet("Aciklama")
    lines = [
        ("Günlük Mola Planı – Kullanım Kılavuzu", True),
        ("", False),
        ("• Her satır bir personelin bir günlük planıdır. Personel tc_no veya sicil_no ile eşleşir.", False),
        ("• tarih boş bırakılırsa yükleme günü kabul edilir (YYYY-AA-GG veya GG.AA.YYYY).", False),
        ("• Saatler SS:DD biçimindedir (ör. 10:30). Gece vardiyasında bitiş saati başlangıçtan küçük olabilir.", False),
        ("• mola_hakki 1–4 arasıdır; boşsa doldurulan mola kolonları sayılır.", False),
        ("• mola_1…mola_4 planlı kısa mola başlangıçlarıdır; yemek planlı yemek başlangıcıdır.", False),
        ("• Excel ile yüklenen planlar personel tarafından değiştirilemez (kilitli plan).", False),
        ("• ad_soyad kolonu yalnızca okunabilirlik içindir, sistem tarafından kullanılmaz.", False),
    ]
    for text, bold in lines:
        guide.append([text])
        guide.cell(row=guide.max_row, column=1).font = Font(bold=bold, size=13 if bold else 11)
    guide.column_dimensions["A"].width = 110

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
