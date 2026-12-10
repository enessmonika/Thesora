"""Model ORM untuk tabel students."""

from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Date, DateTime, ForeignKey, String, func
from sqlalchemy.dialects.mysql import BIGINT, SMALLINT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.thesis_submission import ThesisSubmission
    from app.models.user import User


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True), ForeignKey("users.id", onupdate="CASCADE", ondelete="RESTRICT"), nullable=False, unique=True
    )
    student_number: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    study_program: Mapped[str | None] = mapped_column(String(150), nullable=True)
    faculty: Mapped[str | None] = mapped_column(String(150), nullable=True, default=None)
    cohort_year: Mapped[int | None] = mapped_column(SMALLINT(unsigned=True), nullable=True, default=None)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    profile_photo_path: Mapped[str | None] = mapped_column(String(500), nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=func.current_timestamp()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=func.current_timestamp(),
        server_onupdate=func.current_timestamp(),
    )

    user: Mapped["User"] = relationship(back_populates="student")
    thesis_submissions: Mapped[list["ThesisSubmission"]] = relationship(back_populates="student")
