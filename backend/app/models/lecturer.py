"""Model ORM untuk tabel lecturers."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, String, func
from sqlalchemy.dialects.mysql import BIGINT, TINYINT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.lecturer_quota import LecturerQuota
    from app.models.supervisor_assignment import SupervisorAssignment


class Lecturer(Base):
    __tablename__ = "lecturers"
    __table_args__ = (
        CheckConstraint("is_active IN (0, 1)", name="chk_lecturers_is_active"),
    )

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    lecturer_number: Mapped[str] = mapped_column(String(50), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(191), nullable=True, unique=True)
    faculty: Mapped[str | None] = mapped_column(String(150), nullable=True, default=None)
    study_program: Mapped[str | None] = mapped_column(String(150), nullable=True, default=None)
    is_active: Mapped[int] = mapped_column(
        TINYINT(1), nullable=False, default=1, server_default="1", index=True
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

    quota: Mapped["LecturerQuota | None"] = relationship(
        back_populates="lecturer", uselist=False, cascade="all, delete-orphan"
    )
    supervised_as_first: Mapped[list["SupervisorAssignment"]] = relationship(
        back_populates="supervisor_1",
        foreign_keys="SupervisorAssignment.supervisor_1_id",
    )
    supervised_as_second: Mapped[list["SupervisorAssignment"]] = relationship(
        back_populates="supervisor_2",
        foreign_keys="SupervisorAssignment.supervisor_2_id",
    )
