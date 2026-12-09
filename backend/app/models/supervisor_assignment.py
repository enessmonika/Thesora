"""Model ORM untuk tabel supervisor_assignments."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, func
from sqlalchemy.dialects.mysql import BIGINT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.lecturer import Lecturer
    from app.models.thesis_submission import ThesisSubmission
    from app.models.user import User


class SupervisorAssignment(Base):
    __tablename__ = "supervisor_assignments"
    __table_args__ = (
        CheckConstraint(
            "supervisor_1_id <> supervisor_2_id",
            name="chk_supervisor_assignments_distinct_supervisors",
        ),
    )

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    submission_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("thesis_submissions.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
    )
    supervisor_1_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("lecturers.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    supervisor_2_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("lecturers.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    assigned_by_user_id: Mapped[int | None] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("users.id", onupdate="CASCADE", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=func.current_timestamp(),
        server_onupdate=func.current_timestamp(),
    )

    submission: Mapped["ThesisSubmission"] = relationship(back_populates="supervisor_assignment")
    supervisor_1: Mapped["Lecturer"] = relationship(
        back_populates="supervised_as_first",
        foreign_keys=[supervisor_1_id],
    )
    supervisor_2: Mapped["Lecturer"] = relationship(
        back_populates="supervised_as_second",
        foreign_keys=[supervisor_2_id],
    )
    assigned_by_user: Mapped["User | None"] = relationship(
        back_populates="assigned_supervisions",
        foreign_keys=[assigned_by_user_id],
    )
