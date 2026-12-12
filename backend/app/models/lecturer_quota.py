"""Model ORM untuk tabel lecturer_quotas."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, func
from sqlalchemy.dialects.mysql import BIGINT, INTEGER
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.lecturer import Lecturer


class LecturerQuota(Base):
    __tablename__ = "lecturer_quotas"
    __table_args__ = (
        CheckConstraint("max_quota >= 0 AND used_quota >= 0 AND reserved_quota >= 0", name="chk_lecturer_quotas_non_negative"),
        CheckConstraint("used_quota + reserved_quota <= max_quota", name="chk_lecturer_quotas_not_exceeded"),
        Index("idx_lecturer_quotas_used_max", "used_quota", "max_quota"),
    )

    id: Mapped[int] = mapped_column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    lecturer_id: Mapped[int] = mapped_column(
        BIGINT(unsigned=True),
        ForeignKey("lecturers.id", onupdate="CASCADE", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
    )
    max_quota: Mapped[int] = mapped_column(
        INTEGER(unsigned=True), nullable=False, default=0, server_default="0"
    )
    used_quota: Mapped[int] = mapped_column(
        INTEGER(unsigned=True), nullable=False, default=0, server_default="0"
    )
    reserved_quota: Mapped[int] = mapped_column(
        INTEGER(unsigned=True), nullable=False, default=0, server_default="0"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        server_default=func.current_timestamp(),
        server_onupdate=func.current_timestamp(),
    )

    lecturer: Mapped["Lecturer"] = relationship(back_populates="quota")
