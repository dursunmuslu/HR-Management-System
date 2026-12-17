from datetime import datetime, timezone
from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from app.database.database import Base


class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    duration_minutes = Column(Integer, default=15)
    questions = Column(JSON, nullable=False, default=list)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class QuizSubmission(Base):
    __tablename__ = "quiz_submissions"

    id = Column(Integer, primary_key=True, index=True)
    quiz_id = Column(Integer, ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    score = Column(Integer, nullable=False)
    total_questions = Column(Integer, nullable=False)
    is_completed = Column(Boolean, default=True)
    completed_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class ShiftSchedule(Base):
    __tablename__ = "shift_schedules"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False)
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="CASCADE"), nullable=True)  # None ise şirket geneli
    shift_date = Column(String(10), nullable=False)
    start_time = Column(String(5), default="09:00")
    end_time = Column(String(5), default="18:00")
    break_1 = Column(String(20), default="10:30 - 10:45")
    lunch_break = Column(String(20), default="12:30 - 13:00")
    break_2 = Column(String(20), default="15:00 - 15:15")
    break_3 = Column(String(20), default="16:45 - 17:00")
    break_4 = Column(String(20), nullable=True)

    # Mola takip modülü: günlük kısa mola hakkı ve planın kaynağı
    short_break_quota = Column(Integer, nullable=False, default=3, server_default="3")
    short_break_minutes = Column(Integer, nullable=False, default=15, server_default="15")
    meal_break_minutes = Column(Integer, nullable=False, default=30, server_default="30")
    plan_source = Column(String(20), nullable=False, default="MANUAL", server_default="MANUAL")  # EXCEL | MANAGER | EMPLOYEE | MANUAL
    is_locked = Column(Boolean, nullable=False, default=False, server_default="false")
    updated_at = Column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))