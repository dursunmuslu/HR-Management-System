from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database.database import Base


class EmployeeNote(Base):
    """
    Yönetici / takım liderinin personele bıraktığı koçluk ve geri bildirim notu.

    category: PERFORMANS | MOLA | PUANTAJ | QUIZ | GENEL | TAKDIR
    priority: LOW | NORMAL | HIGH
    """

    __tablename__ = "employee_notes"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    author_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    author_name = Column(String(120), nullable=False)
    author_role = Column(String(30), nullable=False)

    category = Column(String(20), nullable=False, default="GENEL")
    priority = Column(String(10), nullable=False, default="NORMAL")
    related_metric = Column(String(150), nullable=True)  # ör. "CSAT • 2026-11"
    content = Column(Text, nullable=False)

    is_acknowledged = Column(Boolean, nullable=False, default=False)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    employee_reply = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))

    employee = relationship("Employee")
