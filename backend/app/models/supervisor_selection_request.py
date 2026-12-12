from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.mysql import BIGINT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.lecturer import Lecturer
    from app.models.student import Student
    from app.models.thesis_submission import ThesisSubmission
    from app.models.user import User


class SupervisorSelectionRequest(Base):
    __tablename__ = "supervisor_selection_requests"
    __table_args__ = (
        CheckConstraint(
            "supervisor_1_id <> supervisor_2_id",
            name="chk_ssr_distinct_supervisors",
        ),
        CheckConstraint(
            "status IN ('menunggu_peninjauan','disetujui','perlu_perbaikan')",
            name="chk_ssr_status",
        ),
    )

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    submission_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("thesis_submissions.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    student_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("students.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        index=True,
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
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="menunggu_peninjauan", server_default="menunggu_peninjauan", index=True)
    requested_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.current_timestamp())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("users.id", onupdate="CASCADE", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.current_timestamp())
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, server_default=func.current_timestamp(), server_onupdate=func.current_timestamp())

    submission: Mapped["ThesisSubmission"] = relationship("ThesisSubmission")
    student: Mapped["Student"] = relationship("Student")
    supervisor_1: Mapped["Lecturer"] = relationship("Lecturer", foreign_keys=[supervisor_1_id])
    supervisor_2: Mapped["Lecturer"] = relationship("Lecturer", foreign_keys=[supervisor_2_id])
    reviewed_by_user: Mapped["User | None"] = relationship("User", foreign_keys=[reviewed_by_user_id])
