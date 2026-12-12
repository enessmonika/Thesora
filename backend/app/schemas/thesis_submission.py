"""Schema pengajuan judul skripsi."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ThesisSubmissionCreate(BaseModel):
    """Request pengajuan judul skripsi oleh mahasiswa.

    Tiga field penelitian utama wajib diisi. Field `research_objectives`
    dan `research_method` tetap diterima untuk klien lama, tetapi bersifat
    opsional. Semua field disimpan dalam kolom `research_description`.
    Field supervisor dan `student_id` sengaja tidak diterima; keduanya
    ditentukan oleh backend berdasarkan akun yang sedang login.
    """

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=255)
    research_background: str = Field(min_length=1)
    research_problem: str = Field(min_length=1)
    research_objectives: str | None = None
    research_method: str | None = None

    @field_validator(
        "title",
        "research_background",
        "research_problem",
    )
    @classmethod
    def validate_not_blank(cls, value: str) -> str:
        normalized = value.strip()
        if normalized == "":
            raise ValueError("Field tidak boleh kosong.")
        return normalized

    @field_validator("research_objectives", "research_method")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class ThesisSubmissionResponse(BaseModel):
    """Data pengajuan yang berhasil disimpan."""

    id: int
    student_id: int
    title: str
    research_description: str
    status: str
    submitted_at: datetime


class ThesisSubmissionListItemResponse(BaseModel):
    """Ringkasan pengajuan pada daftar milik mahasiswa."""

    id: int
    title: str
    research_description: str
    status: str
    submitted_at: datetime


class KaprodiThesisSubmissionListItemResponse(BaseModel):
    """Pengajuan beserta identitas mahasiswa untuk daftar Kaprodi."""

    id: int
    title: str
    research_description: str
    status: str
    submitted_at: datetime
    student_number: str
    full_name: str
    study_program: str | None
    student_id: int | None = None
    profile_photo_url: str | None = None


class KaprodiThesisSubmissionStatusUpdateRequest(BaseModel):
    """Request pembaruan status pengajuan oleh Kaprodi.

    Status yang diizinkan melalui endpoint ini:
    - `ditolak` (wajib menyertakan catatan/alasan)
    - `diterima`

    Status `ditetapkan` hanya boleh dihasilkan oleh proses penetapan pembimbing.
    """

    model_config = ConfigDict(extra="forbid")

    status: Literal["ditolak", "diterima"]
    notes: str | None = None

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


# Alias kompatibilitas untuk import lama.
KaprodiThesisSubmissionRejectRequest = KaprodiThesisSubmissionStatusUpdateRequest
KaprodiThesisSubmissionAcceptRequest = KaprodiThesisSubmissionStatusUpdateRequest


class KaprodiThesisSubmissionStatusResponse(KaprodiThesisSubmissionListItemResponse):
    """Pengajuan yang sudah diperbarui statusnya beserta alasan penolakan."""

    notes: str | None
    reviewed_at: datetime | None
