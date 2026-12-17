"""
Kiracı (şirket) ve rol bazlı erişim kapsamı.

Kural seti:
- Yönetici: yalnızca kendi şirketindeki personel.
- Takım lideri: yalnızca liderlik ettiği takımlar + kendi takımı.
- Personel: yalnızca kendisi.
"""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy.orm import Query, Session

from app.models.employee import Employee
from app.models.team import Team
from app.models.user import User
from app.security.user_role import UserRole


def get_own_employee(db: Session, current_user: User) -> Employee:
    employee = db.query(Employee).filter(Employee.user_id == current_user.id).first()
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hesabınıza bağlı bir personel kartı bulunamadı. Yöneticinizle iletişime geçin.",
        )
    return employee


def leader_team_ids(db: Session, current_user: User) -> list[int]:
    leader = db.query(Employee).filter(Employee.user_id == current_user.id).first()
    if leader is None:
        return []
    led = [row.id for row in db.query(Team.id).filter(Team.team_leader_id == leader.id).all()]
    if leader.team_id and leader.team_id not in led:
        led.append(leader.team_id)
    return led


def scoped_employee_query(db: Session, current_user: User) -> Query:
    """Kullanıcının görmeye yetkili olduğu personel sorgusu."""
    if current_user.company_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bu işlem için bir şirkete bağlı olmanız gerekir.",
        )

    query = (
        db.query(Employee)
        .join(User, User.id == Employee.user_id)
        .filter(User.company_id == current_user.company_id, User.is_active.is_(True))
    )

    if current_user.role == UserRole.YONETICI.value:
        return query

    if current_user.role == UserRole.TAKIM_LIDERI.value:
        team_ids = leader_team_ids(db, current_user)
        if not team_ids:
            return query.filter(Employee.id == -1)
        return query.filter(Employee.team_id.in_(team_ids))

    return query.filter(Employee.user_id == current_user.id)


def get_employee_in_scope(db: Session, current_user: User, employee_id: int) -> Employee:
    employee = scoped_employee_query(db, current_user).filter(Employee.id == employee_id).first()
    if employee is None:
        # Başka şirketin kaydının varlığını sızdırmamak için 404 döner.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Personel bulunamadı.")
    return employee


def is_leader_or_manager(user: User) -> bool:
    return user.role in {UserRole.YONETICI.value, UserRole.TAKIM_LIDERI.value}
