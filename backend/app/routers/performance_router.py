from typing import Literal, Optional

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.database import get_db
from app.models.user import User
from app.security.auth_dependency import require_company_user, require_leader_or_manager
from app.services import performance_service

router = APIRouter(prefix="/performance", tags=["Performans & Gelişim"])


class NoteCreate(BaseModel):
    category: Literal["PERFORMANS", "MOLA", "PUANTAJ", "QUIZ", "GENEL", "TAKDIR"] = "GENEL"
    priority: Literal["LOW", "NORMAL", "HIGH"] = "NORMAL"
    related_metric: Optional[str] = Field(default=None, max_length=150)
    content: str = Field(min_length=3, max_length=2000)


class NoteAcknowledge(BaseModel):
    reply: Optional[str] = Field(default=None, max_length=1000)


# ---------------- PERSONEL ----------------

@router.get("/me/insights")
def get_my_insights(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    """Hedef altı konular, güçlü yönler, dönem trendi ve yönetici notları."""
    return performance_service.my_insights(db, current_user)


@router.post("/notes/{note_id}/acknowledge")
def acknowledge_note(
    note_id: int,
    payload: NoteAcknowledge,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_company_user),
):
    return performance_service.acknowledge_note(db, current_user, note_id, payload.reply)


# ---------------- YÖNETİCİ / TAKIM LİDERİ ----------------

@router.get("/team/overview")
def get_team_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_leader_or_manager),
):
    return performance_service.team_overview(db, current_user)


@router.get("/employees/{employee_id}/insights")
def get_employee_insights(
    employee_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_leader_or_manager),
):
    return performance_service.employee_insights(db, current_user, employee_id)


@router.post("/employees/{employee_id}/notes", status_code=status.HTTP_201_CREATED)
def create_note(
    employee_id: int,
    payload: NoteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_leader_or_manager),
):
    return performance_service.add_note(db, current_user, employee_id, payload)


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_leader_or_manager),
):
    performance_service.delete_note(db, current_user, note_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
