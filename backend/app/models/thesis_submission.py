"""Model ORM untuk tabel thesis_submissions."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.mysql import BIGINT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.student import Student
    from app.models.supervisor_assignment import SupervisorAssignment
    from app.models.user import User


class ThesisSubmission(Base):
    __tablename__ = "thesis_submissions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('menunggu_peninjauan', 'diterima', 'ditetapkan', 'ditolak')",
            name="chk_thesis_submissions_status",
        ),
    )

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    student_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("students.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    research_description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="menunggu_peninjauan",
        server_default="menunggu_peninjauan",
        index=True,
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp(), index=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("users.id", onupdate="CASCADE", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=func.current_timestamp(),
        server_onupdate=func.current_timestamp(),
    )

    student: Mapped["Student"] = relationship(back_populates="thesis_submissions")
    reviewed_by_user: Mapped["User | None"] = relationship(
        back_populates="reviewed_submissions",
        foreign_keys=[reviewed_by_user_id],
    )
    supervisor_assignment: Mapped["SupervisorAssignment | None"] = relationship(
        back_populates="submission", uselist=False
    )
