"""Schemas sistem pemberitahuan Kaprodi -> Mahasiswa."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class NotificationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1)
    target_type: Literal["all_students", "selected_students"]
    recipient_student_ids: list[int] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Judul pemberitahuan wajib diisi.")
        return normalized

    @field_validator("body")
    @classmethod
    def validate_body(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Isi pemberitahuan wajib diisi.")
        return normalized

    @model_validator(mode="after")
    def validate_target(self) -> "NotificationCreateRequest":
        ids = []
        seen = set()
        for raw in self.recipient_student_ids:
            try:
                sid = int(raw)
            except (TypeError, ValueError):
                raise ValueError("ID mahasiswa penerima tidak valid.")
            if sid <= 0 or sid in seen:
                continue
            seen.add(sid)
            ids.append(sid)
        self.recipient_student_ids = ids
        if self.target_type == "selected_students" and not self.recipient_student_ids:
            raise ValueError("Pilih minimal satu mahasiswa penerima.")
        if self.target_type == "all_students":
            # Backend menentukan penerima semua mahasiswa aktif; abaikan daftar dari client.
            self.recipient_student_ids = []
        return self


class NotificationRecipientOptionResponse(BaseModel):
    student_id: int
    user_id: int
    student_number: str
    full_name: str
    study_program: str | None = None


class NotificationCreateResponse(BaseModel):
    id: int
    title: str
    target_type: str
    recipient_count: int
    created_at: datetime


class KaprodiNotificationListItemResponse(BaseModel):
    id: int
    title: str
    body_preview: str
    target_type: str
    event_type: str | None = None
    event_key: str | None = None
    is_read: bool = False
    created_at: datetime
    recipient_count: int
    read_count: int
    unread_count: int


class KaprodiNotificationRecipientStatusResponse(BaseModel):
    student_id: int | None = None
    recipient_user_id: int
    student_number: str | None = None
    full_name: str
    is_read: bool
    read_at: datetime | None = None


class KaprodiNotificationDetailResponse(BaseModel):
    id: int
    title: str
    body: str
    target_type: str
    event_type: str | None = None
    created_at: datetime
    recipient_count: int
    read_count: int
    unread_count: int
    recipients: list[KaprodiNotificationRecipientStatusResponse]


class MahasiswaNotificationItemResponse(BaseModel):
    notification_id: int
    title: str
    body: str
    body_preview: str
    event_type: str | None = None
    sender_name: str
    created_at: datetime
    is_read: bool
    read_at: datetime | None = None


class MahasiswaUnreadCountResponse(BaseModel):
    unread_count: int


class MahasiswaMarkReadResponse(BaseModel):
    notification_id: int
    is_read: bool
    read_at: datetime | None = None
