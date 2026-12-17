from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
)
from sqlalchemy.orm import relationship

from app.database.database import Base


class BreakSession(Base):
    """
    Personelin başlattığı her mola için tek kayıt.

    status:
      ACTIVE    -> mola devam ediyor
      COMPLETED -> personel molayı bitirdi
    break_type:
      SHORT -> kısa mola (varsayılan 15 dk)
      MEAL  -> yemek molası (varsayılan 30 dk)
    """

    __tablename__ = "break_sessions"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)

    work_date = Column(Date, nullable=False, index=True)
    break_type = Column(String(10), nullable=False, default="SHORT")
    sequence_no = Column(Integer, nullable=False, default=1)

    planned_time = Column(String(5), nullable=True)  # "10:30"
    deviation_minutes = Column(Integer, nullable=True)  # + geç, - erken

    allowed_seconds = Column(Integer, nullable=False, default=900)
    started_at = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    ended_at = Column(DateTime(timezone=True), nullable=True)
    actual_seconds = Column(Integer, nullable=True)
    overtime_seconds = Column(Integer, nullable=False, default=0)

    status = Column(String(12), nullable=False, default="ACTIVE", index=True)

    employee = relationship("Employee")

    __table_args__ = (
        Index("ix_break_sessions_employee_date", "employee_id", "work_date"),
    )
