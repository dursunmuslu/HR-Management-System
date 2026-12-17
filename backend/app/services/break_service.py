"""
Mola Takip Servisi

Mobil "Molacı" uygulamasındaki mantığın kurumsal, çok kullanıcılı karşılığı:
- Her personelin günlük planı (vardiya saatleri, kısa mola hakkı, planlı saatler,
  yemek saati) ShiftSchedule tablosundan çözülür.
- Plan sabah Excel ile yüklendiyse (plan_source=EXCEL) kilitlidir; personel
  yalnızca kullanır. Kilitli değilse personel kendi mola sayısını ve saatlerini seçer.
- Başlatılan her mola BreakSession olarak saklanır; süre aşımı, plana göre
  sapma ve gün sonu raporu sunucu tarafında hesaplanır.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.break_session import BreakSession
from app.models.employee import Employee
from app.models.quiz_and_shift import ShiftSchedule
from app.models.user import User
from app.services import time_utils as tu
from app.services.access_scope import get_own_employee, scoped_employee_query

DEFAULT_START = time(9, 0)
DEFAULT_END = time(18, 0)
DEFAULT_QUOTA = 3
MIN_QUOTA = 1
MAX_QUOTA = 4
SHORT = "SHORT"
MEAL = "MEAL"


# =====================================================================
# PLAN ÇÖZÜMLEME
# =====================================================================

@dataclass
class ResolvedPlan:
    work_date: date
    start: time
    end: time
    quota: int
    short_minutes: int
    meal_minutes: int
    planned_breaks: list[time | None] = field(default_factory=list)
    planned_meal: time | None = None
    source: str = "SYSTEM_DEFAULT"
    is_locked: bool = False
    schedule_id: int | None = None

    @property
    def window(self) -> tuple[datetime, datetime]:
        return tu.resolve_shift_window(self.work_date, self.start, self.end)

    def to_dict(self) -> dict:
        start_at, end_at = self.window
        return {
            "schedule_id": self.schedule_id,
            "work_date": self.work_date.isoformat(),
            "start_time": tu.format_clock(self.start),
            "end_time": tu.format_clock(self.end),
            "shift_start_at": start_at.isoformat(),
            "shift_end_at": end_at.isoformat(),
            "short_break_quota": self.quota,
            "short_break_minutes": self.short_minutes,
            "meal_break_minutes": self.meal_minutes,
            "planned_breaks": [tu.format_clock(t) for t in self.planned_breaks],
            "planned_meal": tu.format_clock(self.planned_meal),
            "source": self.source,
            "is_locked": self.is_locked,
            "can_edit": not self.is_locked,
        }


def _plan_from_schedule(row: ShiftSchedule | None, day: date, personal: bool) -> ResolvedPlan:
    if row is None:
        return ResolvedPlan(
            work_date=day,
            start=DEFAULT_START,
            end=DEFAULT_END,
            quota=DEFAULT_QUOTA,
            short_minutes=15,
            meal_minutes=30,
            planned_breaks=[None] * DEFAULT_QUOTA,
            planned_meal=None,
            source="SYSTEM_DEFAULT",
        )

    quota = max(MIN_QUOTA, min(MAX_QUOTA, int(row.short_break_quota or DEFAULT_QUOTA)))
    slots = [row.break_1, row.break_2, row.break_3, getattr(row, "break_4", None)]
    planned = [tu.parse_clock(slot) for slot in slots[:quota]]
    planned += [None] * (quota - len(planned))

    source = (row.plan_source or "MANUAL") if personal else "COMPANY_DEFAULT"
    if source == "MANUAL":
        source = "MANAGER" if personal else "COMPANY_DEFAULT"

    return ResolvedPlan(
        work_date=day,
        start=tu.parse_clock(row.start_time) or DEFAULT_START,
        end=tu.parse_clock(row.end_time) or DEFAULT_END,
        quota=quota,
        short_minutes=int(row.short_break_minutes or 15),
        meal_minutes=int(row.meal_break_minutes or 30),
        planned_breaks=planned,
        planned_meal=tu.parse_clock(row.lunch_break),
        source=source,
        is_locked=bool(row.is_locked) if personal else False,
        schedule_id=row.id,
    )


def _personal_schedule(db: Session, company_id: int, employee_id: int, day: date) -> ShiftSchedule | None:
    return (
        db.query(ShiftSchedule)
        .filter(
            ShiftSchedule.company_id == company_id,
            ShiftSchedule.employee_id == employee_id,
            ShiftSchedule.shift_date == day.isoformat(),
        )
        .first()
    )


def _company_schedule(db: Session, company_id: int, day: date) -> ShiftSchedule | None:
    return (
        db.query(ShiftSchedule)
        .filter(
            ShiftSchedule.company_id == company_id,
            ShiftSchedule.employee_id.is_(None),
            ShiftSchedule.shift_date == day.isoformat(),
        )
        .first()
    )


def resolve_plan(db: Session, company_id: int, employee_id: int, day: date) -> ResolvedPlan:
    personal = _personal_schedule(db, company_id, employee_id, day)
    if personal is not None:
        return _plan_from_schedule(personal, day, personal=True)
    return _plan_from_schedule(_company_schedule(db, company_id, day), day, personal=False)


def _active_session(db: Session, employee_id: int) -> BreakSession | None:
    return (
        db.query(BreakSession)
        .filter(BreakSession.employee_id == employee_id, BreakSession.status == "ACTIVE")
        .order_by(BreakSession.started_at.desc())
        .first()
    )


def current_work_date(db: Session, company_id: int, employee_id: int) -> date:
    """
    Gece vardiyası desteği: dünün planı hâlâ devam ediyorsa iş günü dündür.
    Aktif bir mola varsa onun iş günü esas alınır.
    """
    active = _active_session(db, employee_id)
    if active is not None:
        return active.work_date

    today = tu.local_today()
    yesterday = today - timedelta(days=1)
    yesterday_row = _personal_schedule(db, company_id, employee_id, yesterday)
    if yesterday_row is not None:
        plan = _plan_from_schedule(yesterday_row, yesterday, personal=True)
        start_at, end_at = plan.window
        if start_at <= tu.now_local() < end_at:
            return yesterday
    return today


# =====================================================================
# SERİLEŞTİRME
# =====================================================================

def _session_to_dict(session: BreakSession, now: datetime) -> dict:
    started = tu.to_local(session.started_at)
    expected_end = started + timedelta(seconds=session.allowed_seconds)
    is_active = session.status == "ACTIVE"

    if is_active:
        elapsed = int((now - started).total_seconds())
        remaining = int((expected_end - now).total_seconds())
        overtime = max(0, -remaining)
    else:
        elapsed = int(session.actual_seconds or 0)
        remaining = 0
        overtime = int(session.overtime_seconds or 0)

    return {
        "id": session.id,
        "work_date": session.work_date.isoformat(),
        "break_type": session.break_type,
        "sequence_no": session.sequence_no,
        "title": "Yemek Molası" if session.break_type == MEAL else f"{session.sequence_no}. Kısa Mola",
        "planned_time": session.planned_time,
        "deviation_minutes": session.deviation_minutes,
        "allowed_seconds": session.allowed_seconds,
        "started_at": started.isoformat(),
        "expected_end_at": expected_end.isoformat(),
        "ended_at": tu.to_local(session.ended_at).isoformat() if session.ended_at else None,
        "elapsed_seconds": elapsed,
        "remaining_seconds": remaining,
        "overtime_seconds": overtime,
        "status": session.status,
        "is_overtime": overtime > 0,
    }


def _usage(sessions: list[BreakSession], plan: ResolvedPlan, now: datetime) -> dict:
    shorts = [s for s in sessions if s.break_type == SHORT]
    meals = [s for s in sessions if s.break_type == MEAL]
    total_seconds = 0
    total_overtime = 0
    overtime_count = 0

    for s in sessions:
        data = _session_to_dict(s, now)
        total_seconds += max(0, data["elapsed_seconds"])
        total_overtime += data["overtime_seconds"]
        if data["overtime_seconds"] > 0:
            overtime_count += 1

    completed = [s for s in sessions if s.status == "COMPLETED"]
    on_time = sum(1 for s in completed if (s.overtime_seconds or 0) == 0)
    compliance = round(on_time / len(completed) * 100) if completed else 100

    allowed_total = plan.quota * plan.short_minutes * 60 + plan.meal_minutes * 60
    return {
        "short_used": len(shorts),
        "short_remaining": max(0, plan.quota - len(shorts)),
        "meal_used": len(meals) > 0,
        "breaks_taken": len(sessions),
        "total_break_seconds": total_seconds,
        "allowed_break_seconds": allowed_total,
        "total_overtime_seconds": total_overtime,
        "overtime_count": overtime_count,
        "compliance_rate": compliance,
    }


def _next_planned(plan: ResolvedPlan, usage: dict) -> dict | None:
    start_at, _ = plan.window
    idx = usage["short_used"]
    if idx < plan.quota and idx < len(plan.planned_breaks) and plan.planned_breaks[idx]:
        clock = plan.planned_breaks[idx]
        return {
            "break_type": SHORT,
            "sequence_no": idx + 1,
            "time": tu.format_clock(clock),
            "at": tu.resolve_planned_moment(clock, start_at).isoformat(),
        }
    return None


def _phase(plan: ResolvedPlan, now: datetime) -> str:
    start_at, end_at = plan.window
    if now < start_at:
        return "PRE_SHIFT"
    if now >= end_at:
        return "POST_SHIFT"
    return "ON_SHIFT"


def _sessions_for(db: Session, employee_id: int, day: date) -> list[BreakSession]:
    return (
        db.query(BreakSession)
        .filter(BreakSession.employee_id == employee_id, BreakSession.work_date == day)
        .order_by(BreakSession.started_at.desc())
        .all()
    )


def build_state(db: Session, employee: Employee, company_id: int) -> dict:
    day = current_work_date(db, company_id, employee.id)
    plan = resolve_plan(db, company_id, employee.id, day)
    now = tu.now_local()
    sessions = _sessions_for(db, employee.id, day)
    usage = _usage(sessions, plan, now)
    active = next((s for s in sessions if s.status == "ACTIVE"), None)

    meal_info = None
    if plan.planned_meal and not usage["meal_used"]:
        start_at, _ = plan.window
        meal_info = {
            "time": tu.format_clock(plan.planned_meal),
            "at": tu.resolve_planned_moment(plan.planned_meal, start_at).isoformat(),
        }

    return {
        "server_time": now.isoformat(),
        "employee": {
            "id": employee.id,
            "full_name": f"{employee.first_name} {employee.last_name}",
            "position": employee.position,
            "team_name": employee.team.name if employee.team else None,
        },
        "work_date": day.isoformat(),
        "phase": _phase(plan, now),
        "plan": plan.to_dict(),
        "usage": usage,
        "active_break": _session_to_dict(active, now) if active else None,
        "next_planned_break": _next_planned(plan, usage) if not active else None,
        "planned_meal": meal_info,
        "sessions": [_session_to_dict(s, now) for s in sessions],
    }


# =====================================================================
# PERSONEL İŞLEMLERİ
# =====================================================================

def get_my_state(db: Session, current_user: User) -> dict:
    employee = get_own_employee(db, current_user)
    return build_state(db, employee, current_user.company_id)


def update_my_plan(db: Session, current_user: User, payload) -> dict:
    employee = get_own_employee(db, current_user)
    company_id = current_user.company_id
    day = current_work_date(db, company_id, employee.id)
    plan = resolve_plan(db, company_id, employee.id, day)

    if plan.is_locked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bugünkü mola planınız yöneticiniz tarafından belirlendi; değişiklik için takım liderinize başvurun.",
        )

    used_short = (
        db.query(BreakSession)
        .filter(BreakSession.employee_id == employee.id, BreakSession.work_date == day, BreakSession.break_type == SHORT)
        .count()
    )
    if payload.short_break_quota < used_short:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bugün zaten {used_short} kısa mola kullandınız; hakkı bunun altına düşüremezsiniz.",
        )

    planned = list(payload.planned_breaks or [])[: payload.short_break_quota]
    planned += [None] * (MAX_QUOTA - len(planned))
    parsed = [tu.parse_clock(p) for p in planned]

    row = _personal_schedule(db, company_id, employee.id, day)
    if row is None:
        row = ShiftSchedule(company_id=company_id, employee_id=employee.id, shift_date=day.isoformat())
        db.add(row)

    start = tu.parse_clock(payload.start_time) if payload.start_time else plan.start
    end = tu.parse_clock(payload.end_time) if payload.end_time else plan.end
    if start is None or end is None:
        raise HTTPException(status_code=400, detail="Geçersiz mesai saati.")

    row.start_time = tu.format_clock(start)
    row.end_time = tu.format_clock(end)
    row.short_break_quota = payload.short_break_quota
    row.short_break_minutes = plan.short_minutes
    row.meal_break_minutes = plan.meal_minutes
    row.break_1 = tu.clock_range(parsed[0], plan.short_minutes)
    row.break_2 = tu.clock_range(parsed[1], plan.short_minutes)
    row.break_3 = tu.clock_range(parsed[2], plan.short_minutes)
    row.break_4 = tu.clock_range(parsed[3], plan.short_minutes)
    row.lunch_break = tu.clock_range(tu.parse_clock(payload.planned_meal), plan.meal_minutes)
    row.plan_source = "EMPLOYEE"
    row.is_locked = False

    db.commit()
    return build_state(db, employee, company_id)


def start_break(db: Session, current_user: User, break_type: str) -> dict:
    break_type = break_type.upper()
    if break_type not in {SHORT, MEAL}:
        raise HTTPException(status_code=400, detail="Geçersiz mola türü.")

    employee = get_own_employee(db, current_user)
    company_id = current_user.company_id

    # Aynı anda iki istek gelirse çift mola açılmasını engeller.
    db.query(Employee).filter(Employee.id == employee.id).with_for_update().first()

    if _active_session(db, employee.id) is not None:
        raise HTTPException(status_code=409, detail="Zaten devam eden bir molanız var.")

    day = current_work_date(db, company_id, employee.id)
    plan = resolve_plan(db, company_id, employee.id, day)
    now = tu.now_local()
    sessions = _sessions_for(db, employee.id, day)
    start_at, _ = plan.window

    planned_clock: time | None
    if break_type == MEAL:
        if any(s.break_type == MEAL for s in sessions):
            raise HTTPException(status_code=409, detail="Bugünkü yemek molası hakkınızı kullandınız.")
        sequence = 1
        allowed = plan.meal_minutes * 60
        planned_clock = plan.planned_meal
    else:
        used = sum(1 for s in sessions if s.break_type == SHORT)
        if used >= plan.quota:
            raise HTTPException(status_code=409, detail="Bugünkü kısa mola hakkınız doldu.")
        sequence = used + 1
        allowed = plan.short_minutes * 60
        planned_clock = plan.planned_breaks[used] if used < len(plan.planned_breaks) else None

    deviation = None
    if planned_clock is not None:
        planned_at = tu.resolve_planned_moment(planned_clock, start_at)
        deviation = int((now - planned_at).total_seconds() // 60)

    session = BreakSession(
        company_id=company_id,
        employee_id=employee.id,
        work_date=day,
        break_type=break_type,
        sequence_no=sequence,
        planned_time=tu.format_clock(planned_clock),
        deviation_minutes=deviation,
        allowed_seconds=allowed,
        started_at=tu.now_utc(),
        status="ACTIVE",
    )
    db.add(session)
    db.commit()
    return build_state(db, employee, company_id)


def finish_break(db: Session, current_user: User) -> dict:
    employee = get_own_employee(db, current_user)
    session = _active_session(db, employee.id)
    if session is None:
        raise HTTPException(status_code=404, detail="Devam eden bir mola bulunamadı.")

    ended = tu.now_utc()
    started = session.started_at if session.started_at.tzinfo else session.started_at.replace(tzinfo=ended.tzinfo)
    actual = max(1, int((ended - started).total_seconds()))

    session.ended_at = ended
    session.actual_seconds = actual
    session.overtime_seconds = max(0, actual - session.allowed_seconds)
    session.status = "COMPLETED"
    db.commit()
    return build_state(db, employee, current_user.company_id)


def get_my_history(db: Session, current_user: User, days: int) -> list[dict]:
    employee = get_own_employee(db, current_user)
    return employee_history(db, employee, days)


def employee_history(db: Session, employee: Employee, days: int) -> list[dict]:
    days = max(1, min(days, 90))
    since = tu.local_today() - timedelta(days=days - 1)
    rows = (
        db.query(BreakSession)
        .filter(BreakSession.employee_id == employee.id, BreakSession.work_date >= since)
        .order_by(BreakSession.work_date.desc(), BreakSession.started_at.asc())
        .all()
    )
    grouped: dict[date, list[BreakSession]] = {}
    for row in rows:
        grouped.setdefault(row.work_date, []).append(row)

    result = []
    for day, items in grouped.items():
        completed = [s for s in items if s.status == "COMPLETED"]
        overtime = sum(int(s.overtime_seconds or 0) for s in completed)
        on_time = sum(1 for s in completed if (s.overtime_seconds or 0) == 0)
        result.append({
            "work_date": day.isoformat(),
            "breaks_taken": len(items),
            "total_break_seconds": sum(int(s.actual_seconds or 0) for s in completed),
            "total_overtime_seconds": overtime,
            "overtime_count": sum(1 for s in completed if (s.overtime_seconds or 0) > 0),
            "compliance_rate": round(on_time / len(completed) * 100) if completed else 100,
        })
    return result


# =====================================================================
# YÖNETİCİ / TAKIM LİDERİ GÖRÜNÜMÜ
# =====================================================================

def team_overview(db: Session, current_user: User, day: date | None = None) -> dict:
    company_id = current_user.company_id
    day = day or tu.local_today()
    now = tu.now_local()

    employees = scoped_employee_query(db, current_user).order_by(Employee.first_name, Employee.last_name).all()
    employee_ids = [e.id for e in employees]

    personal_rows = {
        row.employee_id: row
        for row in db.query(ShiftSchedule).filter(
            ShiftSchedule.company_id == company_id,
            ShiftSchedule.shift_date == day.isoformat(),
            ShiftSchedule.employee_id.in_(employee_ids or [-1]),
        )
    }
    company_row = _company_schedule(db, company_id, day)

    sessions_by_emp: dict[int, list[BreakSession]] = {}
    for s in db.query(BreakSession).filter(
        BreakSession.company_id == company_id,
        BreakSession.work_date == day,
        BreakSession.employee_id.in_(employee_ids or [-1]),
    ).order_by(BreakSession.started_at.desc()):
        sessions_by_emp.setdefault(s.employee_id, []).append(s)

    rows = []
    on_break = in_overtime = total_overtime = breaks_taken = 0
    completed_all = on_time_all = 0
    excel_plans = 0

    for emp in employees:
        personal = personal_rows.get(emp.id)
        plan = _plan_from_schedule(personal, day, True) if personal else _plan_from_schedule(company_row, day, False)
        if plan.source == "EXCEL":
            excel_plans += 1

        sessions = sessions_by_emp.get(emp.id, [])
        usage = _usage(sessions, plan, now)
        active = next((s for s in sessions if s.status == "ACTIVE"), None)
        active_dict = _session_to_dict(active, now) if active else None

        phase = _phase(plan, now)
        if active_dict:
            state = "OVERTIME" if active_dict["is_overtime"] else "ON_BREAK"
        elif phase == "PRE_SHIFT":
            state = "NOT_STARTED"
        elif phase == "POST_SHIFT":
            state = "OFF_SHIFT"
        else:
            state = "WORKING"

        on_break += 1 if state in {"ON_BREAK", "OVERTIME"} else 0
        in_overtime += 1 if state == "OVERTIME" else 0
        total_overtime += usage["total_overtime_seconds"]
        breaks_taken += usage["breaks_taken"]
        completed = [s for s in sessions if s.status == "COMPLETED"]
        completed_all += len(completed)
        on_time_all += sum(1 for s in completed if (s.overtime_seconds or 0) == 0)

        rows.append({
            "employee_id": emp.id,
            "full_name": f"{emp.first_name} {emp.last_name}",
            "employee_number": emp.employee_number,
            "position": emp.position,
            "team_name": emp.team.name if emp.team else "Genel Ekip",
            "status": state,
            "plan": plan.to_dict(),
            "usage": usage,
            "active_break": active_dict,
            "next_planned_break": _next_planned(plan, usage) if not active else None,
        })

    status_order = {"OVERTIME": 0, "ON_BREAK": 1, "WORKING": 2, "NOT_STARTED": 3, "OFF_SHIFT": 4}
    rows.sort(key=lambda r: (status_order.get(r["status"], 9), r["full_name"]))

    return {
        "server_time": now.isoformat(),
        "work_date": day.isoformat(),
        "summary": {
            "total_employees": len(employees),
            "on_break": on_break,
            "in_overtime": in_overtime,
            "working": sum(1 for r in rows if r["status"] == "WORKING"),
            "breaks_taken": breaks_taken,
            "total_overtime_seconds": total_overtime,
            "compliance_rate": round(on_time_all / completed_all * 100) if completed_all else 100,
            "excel_plans": excel_plans,
        },
        "employees": rows,
    }
