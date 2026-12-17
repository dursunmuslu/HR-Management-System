from datetime import date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.database import get_db
from app.models.user import User
from app.security.auth_dependency import require_company_user, require_leader_or_manager
from app.services import break_service
from app.services.access_scope import get_employee_in_scope

router = APIRouter(prefix="/breaks", tags=["Mola Takibi"])


class BreakPlanUpdate(BaseModel):
    short_break_quota: int = Field(ge=1, le=4, description="Günlük kısa mola hakkı (1-4)")
    planned_breaks: Optional[List[Optional[str]]] = Field(default=None, max_length=4)
    planned_meal: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None


class BreakStartRequest(BaseModel):
    break_type: Literal["SHORT", "MEAL"]


# ---------------- PERSONEL ----------------

@router.get("/me/today")
def get_my_today(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    """Bugünkü plan, kalan haklar, aktif mola ve mola geçmişi."""
    return break_service.get_my_state(db, current_user)


@router.put("/me/plan")
def update_my_plan(
    payload: BreakPlanUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    """Kilitli değilse personel kendi mola sayısını ve saatlerini belirler."""
    return break_service.update_my_plan(db, current_user, payload)


@router.post("/me/start")
def start_my_break(
    payload: BreakStartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    return break_service.start_break(db, current_user, payload.break_type)


@router.post("/me/finish")
def finish_my_break(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    return break_service.finish_break(db, current_user)


@router.get("/me/history")
def get_my_history(
    days: int = Query(14, ge=1, le=90),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    return break_service.get_my_history(db, current_user, days)


# ---------------- YÖNETİCİ / TAKIM LİDERİ ----------------

@router.get("/team/live")
def get_team_live(
    work_date: Optional[date] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_leader_or_manager),
):
    """Ekip mola monitörü: kim molada, kim süreyi aştı, uyum oranı."""
    return break_service.team_overview(db, current_user, work_date)


@router.get("/team/{employee_id}/history")
def get_employee_history(
    employee_id: int,
    days: int = Query(14, ge=1, le=90),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_leader_or_manager),
):
    employee = get_employee_in_scope(db, current_user, employee_id)
    return break_service.employee_history(db, employee, days)
