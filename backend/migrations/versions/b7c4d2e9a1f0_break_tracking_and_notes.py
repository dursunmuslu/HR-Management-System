"""break tracking, daily break plan fields and manager notes

Revision ID: b7c4d2e9a1f0
Revises: e251adddcbef
Create Date: 2026-12-17
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7c4d2e9a1f0"
down_revision: str | None = "e251adddcbef"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def _has_column(inspector: sa.Inspector, table: str, column: str) -> bool:
    return any(c["name"] == column for c in inspector.get_columns(table))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if "shift_schedules" in tables:
        new_columns = [
            sa.Column("break_4", sa.String(20), nullable=True),
            sa.Column("short_break_quota", sa.Integer(), nullable=False, server_default="3"),
            sa.Column("short_break_minutes", sa.Integer(), nullable=False, server_default="15"),
            sa.Column("meal_break_minutes", sa.Integer(), nullable=False, server_default="30"),
            sa.Column("plan_source", sa.String(20), nullable=False, server_default="MANUAL"),
            sa.Column("is_locked", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        ]
        for column in new_columns:
            if not _has_column(inspector, "shift_schedules", column.name):
                op.add_column("shift_schedules", column)

    if "break_sessions" not in tables:
        op.create_table(
            "break_sessions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("employee_id", sa.Integer(), sa.ForeignKey("employees.id", ondelete="CASCADE"), nullable=False),
            sa.Column("work_date", sa.Date(), nullable=False),
            sa.Column("break_type", sa.String(10), nullable=False),
            sa.Column("sequence_no", sa.Integer(), nullable=False),
            sa.Column("planned_time", sa.String(5), nullable=True),
            sa.Column("deviation_minutes", sa.Integer(), nullable=True),
            sa.Column("allowed_seconds", sa.Integer(), nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("actual_seconds", sa.Integer(), nullable=True),
            sa.Column("overtime_seconds", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(12), nullable=False),
        )
        op.create_index("ix_break_sessions_company_id", "break_sessions", ["company_id"])
        op.create_index("ix_break_sessions_employee_id", "break_sessions", ["employee_id"])
        op.create_index("ix_break_sessions_work_date", "break_sessions", ["work_date"])
        op.create_index("ix_break_sessions_status", "break_sessions", ["status"])
        op.create_index("ix_break_sessions_employee_date", "break_sessions", ["employee_id", "work_date"])

    if "employee_notes" not in tables:
        op.create_table(
            "employee_notes",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("employee_id", sa.Integer(), sa.ForeignKey("employees.id", ondelete="CASCADE"), nullable=False),
            sa.Column("author_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("author_name", sa.String(120), nullable=False),
            sa.Column("author_role", sa.String(30), nullable=False),
            sa.Column("category", sa.String(20), nullable=False),
            sa.Column("priority", sa.String(10), nullable=False),
            sa.Column("related_metric", sa.String(150), nullable=True),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("is_acknowledged", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("employee_reply", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_employee_notes_company_id", "employee_notes", ["company_id"])
        op.create_index("ix_employee_notes_employee_id", "employee_notes", ["employee_id"])


def downgrade() -> None:
    op.drop_table("employee_notes")
    op.drop_table("break_sessions")
    for column in (
        "updated_at", "is_locked", "plan_source", "meal_break_minutes",
        "short_break_minutes", "short_break_quota", "break_4",
    ):
        op.drop_column("shift_schedules", column)
