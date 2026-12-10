"""Model ORM untuk tabel users."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, String, func
from sqlalchemy.dialects.mysql import BIGINT, TINYINT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.student import Student
    from app.models.supervisor_assignment import SupervisorAssignment
    from app.models.thesis_submission import ThesisSubmission


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('mahasiswa', 'kaprodi')", name="chk_users_role"),
        CheckConstraint("is_active IN (0, 1)", name="chk_users_is_active"),
        CheckConstraint("must_change_password IN (0, 1)", name="chk_users_must_change_password"),
    )

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(191), nullable=False, unique=True)
    nip: Mapped[str | None] = mapped_column(String(50), nullable=True, unique=True, default=None)
    profile_photo_path: Mapped[str | None] = mapped_column(String(500), nullable=True, default=None)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    is_active: Mapped[int] = mapped_column(TINYINT(1), nullable=False, default=1, server_default="1")
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="0"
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

    student: Mapped["Student | None"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    reviewed_submissions: Mapped[list["ThesisSubmission"]] = relationship(
        back_populates="reviewed_by_user",
        foreign_keys="ThesisSubmission.reviewed_by_user_id",
    )
    assigned_supervisions: Mapped[list["SupervisorAssignment"]] = relationship(
        back_populates="assigned_by_user",
        foreign_keys="SupervisorAssignment.assigned_by_user_id",
    )