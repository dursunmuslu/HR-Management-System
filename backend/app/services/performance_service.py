"""
Performans & Gelişim Servisi

Personelin hedef altında kaldığı konuları tek ekranda toplar:
- Anket / KPI puanları (PerformanceSurveyScore: actual < target)
- Puantaj eksikleri (AttendanceTimesheet: diff_minutes < 0)
- Mola süre aşımları (BreakSession: overtime_seconds > 0)
- Değerlendirme quizleri (%70 altı)

Yöneticiler ve takım liderleri bu tabloya göre koçluk notu bırakır;
personel notu okuduğunu onaylar ve isterse yanıt yazar.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.attendance_timesheet import AttendanceTimesheet, PerformanceSurveyScore
from app.models.break_session import BreakSession
from app.models.employee import Employee
from app.models.employee_note import EmployeeNote
from app.models.quiz_and_shift import Quiz, QuizSubmission
from app.models.user import User
from app.security.user_role import UserRole
from app.services import time_utils as tu
from app.services.access_scope import get_employee_in_scope, get_own_employee, scoped_employee_query

LOOKBACK_DAYS = 30
SURVEY_PERIODS = 3
QUIZ_PASS_RATE = 0.70

NOTE_CATEGORIES = {"PERFORMANS", "MOLA", "PUANTAJ", "QUIZ", "GENEL", "TAKDIR"}
NOTE_PRIORITIES = {"LOW", "NORMAL", "HIGH"}


# =====================================================================
# VERİ TOPLAMA (toplu sorgu – N+1 önlenir)
# =====================================================================

def _collect(db: Session, employees: list[Employee]) -> dict:
    ids = [e.id for e in employees] or [-1]
    user_ids = [e.user_id for e in employees] or [-1]
    since = tu.local_today() - timedelta(days=LOOKBACK_DAYS - 1)

    surveys = defaultdict(list)
    for row in db.query(PerformanceSurveyScore).filter(PerformanceSurveyScore.employee_id.in_(ids)):
        surveys[row.employee_id].append(row)

    timesheets = defaultdict(list)
    for row in db.query(AttendanceTimesheet).filter(
        AttendanceTimesheet.employee_id.in_(ids), AttendanceTimesheet.work_date >= since
    ):
        timesheets[row.employee_id].append(row)

    breaks = defaultdict(list)
    for row in db.query(BreakSession).filter(
        BreakSession.employee_id.in_(ids), BreakSession.work_date >= since, BreakSession.status == "COMPLETED"
    ):
        breaks[row.employee_id].append(row)

    quizzes = defaultdict(list)
    for sub, quiz in (
        db.query(QuizSubmission, Quiz)
        .join(Quiz, Quiz.id == QuizSubmission.quiz_id)
        .filter(QuizSubmission.user_id.in_(user_ids))
    ):
        quizzes[sub.user_id].append((sub, quiz))

    notes = defaultdict(list)
    for row in (
        db.query(EmployeeNote)
        .filter(EmployeeNote.employee_id.in_(ids))
        .order_by(EmployeeNote.created_at.desc())
    ):
        notes[row.employee_id].append(row)

    return {"surveys": surveys, "timesheets": timesheets, "breaks": breaks, "quizzes": quizzes, "notes": notes}


def _severity(score: float, high: float, medium: float) -> str:
    if score >= high:
        return "HIGH"
    if score >= medium:
        return "MEDIUM"
    return "LOW"


def note_to_dict(note: EmployeeNote) -> dict:
    return {
        "id": note.id,
        "employee_id": note.employee_id,
        "author_user_id": note.author_user_id,
        "author_name": note.author_name,
        "author_role": note.author_role,
        "category": note.category,
        "priority": note.priority,
        "related_metric": note.related_metric,
        "content": note.content,
        "is_acknowledged": note.is_acknowledged,
        "acknowledged_at": note.acknowledged_at.isoformat() if note.acknowledged_at else None,
        "employee_reply": note.employee_reply,
        "created_at": note.created_at.isoformat() if note.created_at else None,
    }


def _analyse(employee: Employee, data: dict) -> dict:
    focus: list[dict] = []
    strengths: list[dict] = []

    # ---- 1. Anket / KPI puanları (son N dönem)
    survey_rows = sorted(data["surveys"].get(employee.id, []), key=lambda r: r.period_month, reverse=True)
    periods = sorted({r.period_month for r in survey_rows}, reverse=True)[:SURVEY_PERIODS]
    recent_surveys = [r for r in survey_rows if r.period_month in periods]
    trend: list[dict] = []

    for r in recent_surveys:
        target = float(r.target_score or 0)
        actual = float(r.actual_score or 0)
        gap = round(target - actual, 2)
        item = {
            "area": "ANKET",
            "title": r.survey_type,
            "period": r.period_month,
            "target": target,
            "actual": actual,
            "gap": gap,
            "unit": "puan",
            "detail": r.feedback_note or f"{r.survey_count} anket üzerinden hesaplandı.",
        }
        if actual < target:
            item["severity"] = _severity(gap, 10, 5)
            focus.append(item)
        else:
            strengths.append(item)

    for period in sorted(periods):
        rows = [r for r in recent_surveys if r.period_month == period]
        trend.append({
            "period": period,
            "avg_actual": round(sum(float(r.actual_score or 0) for r in rows) / len(rows), 1),
            "avg_target": round(sum(float(r.target_score or 0) for r in rows) / len(rows), 1),
        })

    # ---- 2. Puantaj eksikleri
    ts_rows = data["timesheets"].get(employee.id, [])
    missing = [r for r in ts_rows if (r.diff_minutes or 0) < 0]
    missing_total = -sum(r.diff_minutes for r in missing)
    if missing:
        worst = min(missing, key=lambda r: r.diff_minutes)
        focus.append({
            "area": "PUANTAJ",
            "title": "Login / çalışma süresi eksiği",
            "period": f"Son {LOOKBACK_DAYS} gün",
            "target": 0,
            "actual": -missing_total,
            "gap": missing_total,
            "unit": "dk",
            "severity": _severity(missing_total, 120, 45),
            "detail": f"{len(missing)} günde eksik süre. En yüksek: {worst.work_date:%d.%m} ({-worst.diff_minutes} dk).",
        })

    # ---- 3. Mola süre aşımları
    br_rows = data["breaks"].get(employee.id, [])
    over = [r for r in br_rows if (r.overtime_seconds or 0) > 0]
    over_seconds = sum(r.overtime_seconds for r in over)
    break_compliance = round((len(br_rows) - len(over)) / len(br_rows) * 100) if br_rows else 100
    if over:
        focus.append({
            "area": "MOLA",
            "title": "Mola süresi aşımı",
            "period": f"Son {LOOKBACK_DAYS} gün",
            "target": 100,
            "actual": break_compliance,
            "gap": round(over_seconds / 60, 1),
            "unit": "dk aşım",
            "severity": _severity(len(over), 5, 2),
            "detail": f"{len(br_rows)} moladan {len(over)} tanesi süreyi aştı; toplam {round(over_seconds / 60)} dk.",
        })

    # ---- 4. Quizler
    for sub, quiz in data["quizzes"].get(employee.user_id, []):
        total = sub.total_questions or 0
        if not total:
            continue
        rate = sub.score / total
        item = {
            "area": "QUIZ",
            "title": quiz.title,
            "period": sub.completed_at.strftime("%Y-%m") if sub.completed_at else "",
            "target": round(QUIZ_PASS_RATE * 100),
            "actual": round(rate * 100),
            "gap": round((QUIZ_PASS_RATE - rate) * 100),
            "unit": "%",
            "detail": f"{sub.score}/{total} doğru.",
        }
        if rate < QUIZ_PASS_RATE:
            item["severity"] = _severity(item["gap"], 30, 15)
            focus.append(item)
        else:
            strengths.append(item)

    order = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
    focus.sort(key=lambda f: (order.get(f["severity"], 3), -float(f.get("gap") or 0)))

    notes = data["notes"].get(employee.id, [])
    on_target_surveys = sum(1 for r in recent_surveys if float(r.actual_score or 0) >= float(r.target_score or 0))

    return {
        "employee": {
            "id": employee.id,
            "full_name": f"{employee.first_name} {employee.last_name}",
            "position": employee.position,
            "department": employee.department,
            "team_name": employee.team.name if employee.team else "Genel Ekip",
            "employee_number": employee.employee_number,
        },
        "kpis": {
            "below_target_count": len(focus),
            "high_severity_count": sum(1 for f in focus if f["severity"] == "HIGH"),
            "survey_on_target_rate": round(on_target_surveys / len(recent_surveys) * 100) if recent_surveys else None,
            "missing_minutes_30d": missing_total,
            "break_overtime_minutes_30d": round(over_seconds / 60),
            "break_compliance_rate": break_compliance,
            "unacknowledged_notes": sum(1 for n in notes if not n.is_acknowledged),
            "total_notes": len(notes),
        },
        "focus_areas": focus,
        "strengths": strengths,
        "survey_trend": trend,
        "notes": [note_to_dict(n) for n in notes],
    }


# =====================================================================
# PUBLIC API
# =====================================================================

def my_insights(db: Session, current_user: User) -> dict:
    employee = get_own_employee(db, current_user)
    return _analyse(employee, _collect(db, [employee]))


def employee_insights(db: Session, current_user: User, employee_id: int) -> dict:
    employee = get_employee_in_scope(db, current_user, employee_id)
    return _analyse(employee, _collect(db, [employee]))


def team_overview(db: Session, current_user: User) -> dict:
    employees = (
        scoped_employee_query(db, current_user)
        .filter(Employee.user_id != current_user.id)
        .order_by(Employee.first_name, Employee.last_name)
        .all()
    )
    data = _collect(db, employees)
    rows = []
    for emp in employees:
        result = _analyse(emp, data)
        notes = data["notes"].get(emp.id, [])
        rows.append({
            **result["employee"],
            "kpis": result["kpis"],
            "top_focus": result["focus_areas"][:3],
            "last_note_at": notes[0].created_at.isoformat() if notes and notes[0].created_at else None,
        })

    rows.sort(key=lambda r: (-r["kpis"]["high_severity_count"], -r["kpis"]["below_target_count"], r["full_name"]))
    return {
        "summary": {
            "employees": len(rows),
            "employees_below_target": sum(1 for r in rows if r["kpis"]["below_target_count"] > 0),
            "high_severity_items": sum(r["kpis"]["high_severity_count"] for r in rows),
            "notes_awaiting_ack": sum(r["kpis"]["unacknowledged_notes"] for r in rows),
            "without_feedback": sum(
                1 for r in rows if r["kpis"]["below_target_count"] > 0 and r["kpis"]["total_notes"] == 0
            ),
        },
        "employees": rows,
    }


def _author_name(db: Session, user: User) -> str:
    emp = db.query(Employee).filter(Employee.user_id == user.id).first()
    return f"{emp.first_name} {emp.last_name}" if emp else user.username


def add_note(db: Session, current_user: User, employee_id: int, payload) -> dict:
    employee = get_employee_in_scope(db, current_user, employee_id)
    category = (payload.category or "GENEL").upper()
    priority = (payload.priority or "NORMAL").upper()
    if category not in NOTE_CATEGORIES:
        raise HTTPException(status_code=400, detail="Geçersiz not kategorisi.")
    if priority not in NOTE_PRIORITIES:
        raise HTTPException(status_code=400, detail="Geçersiz öncelik.")

    note = EmployeeNote(
        company_id=current_user.company_id,
        employee_id=employee.id,
        author_user_id=current_user.id,
        author_name=_author_name(db, current_user),
        author_role=current_user.role,
        category=category,
        priority=priority,
        related_metric=(payload.related_metric or None),
        content=payload.content.strip(),
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note_to_dict(note)


def acknowledge_note(db: Session, current_user: User, note_id: int, reply: str | None) -> dict:
    employee = get_own_employee(db, current_user)
    note = (
        db.query(EmployeeNote)
        .filter(EmployeeNote.id == note_id, EmployeeNote.employee_id == employee.id)
        .first()
    )
    if note is None:
        raise HTTPException(status_code=404, detail="Not bulunamadı.")

    note.is_acknowledged = True
    note.acknowledged_at = tu.now_utc()
    if reply is not None and reply.strip():
        note.employee_reply = reply.strip()
    db.commit()
    db.refresh(note)
    return note_to_dict(note)


def delete_note(db: Session, current_user: User, note_id: int) -> None:
    note = (
        db.query(EmployeeNote)
        .filter(EmployeeNote.id == note_id, EmployeeNote.company_id == current_user.company_id)
        .first()
    )
    if note is None:
        raise HTTPException(status_code=404, detail="Not bulunamadı.")

    is_author = note.author_user_id == current_user.id
    is_manager = current_user.role == UserRole.YONETICI.value
    if not (is_author or is_manager):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bu notu yalnızca yazarı veya şirket yöneticisi silebilir.")

    # Takım lideri yalnızca kapsamındaki personelin notunu silebilir
    get_employee_in_scope(db, current_user, note.employee_id)
    db.delete(note)
    db.commit()
