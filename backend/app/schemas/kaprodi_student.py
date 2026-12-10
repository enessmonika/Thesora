"""Schemas pengelolaan data mahasiswa Kaprodi."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class KaprodiStudentCreate(BaseModel):
    """Tambah profil untuk akun mahasiswa existing yang belum punya profil."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=1, max_length=150)
    student_number: str = Field(min_length=1, max_length=50)
    faculty: str | None = Field(default=None, max_length=150)
    study_program: str | None = Field(default=None, max_length=150)
    cohort_year: int | None = Field(default=None, ge=1, le=32767)
    date_of_birth: date
    email: str = Field(min_length=1, max_length=191)

    @field_validator("full_name", "student_number", "email")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Field tidak boleh kosong.")
        return normalized

    @field_validator("faculty", "study_program")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip()
        local, sep, domain = normalized.partition("@")
        if not local or not sep or not domain or "." not in domain or any(ch.isspace() for ch in normalized):
            raise ValueError("Email harus valid.")
        return normalized

class KaprodiStudentUpdate(BaseModel):
    """Edit identitas mahasiswa; user_id tidak pernah diterima."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=1, max_length=150)
    student_number: str = Field(min_length=1, max_length=50)
    faculty: str | None = Field(default=None, max_length=150)
    study_program: str | None = Field(default=None, max_length=150)
    cohort_year: int | None = Field(default=None, ge=1, le=32767)
    date_of_birth: date | None = None
    email: str = Field(min_length=1, max_length=191)

    @field_validator("full_name", "student_number")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Field tidak boleh kosong.")
        return normalized

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip()
        local, sep, domain = normalized.partition("@")
        if not local or not sep or not domain or "." not in domain or any(ch.isspace() for ch in normalized):
            raise ValueError("Email harus valid.")
        return normalized

    @field_validator("faculty", "study_program")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class KaprodiResetPasswordRequest(BaseModel):
    """Reset password mahasiswa oleh Kaprodi; tidak ada password lama."""

    model_config = ConfigDict(extra="forbid")

    new_password: str = Field(min_length=8)
    confirm_password: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_confirmation(self) -> "KaprodiResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Konfirmasi kata sandi harus sama.")
        return self


class KaprodiSupervisorRef(BaseModel):
    id: int
    full_name: str


class KaprodiStudentResponse(BaseModel):
    id: int
    user_id: int | None = None
    student_number: str
    full_name: str
    faculty: str | None = None
    study_program: str | None = None
    cohort_year: int | None = None
    date_of_birth: date | None = None
    email: str | None = None
    profile_photo_url: str | None = None
    submission_id: int | None = None
    submission_title: str | None = None
    submission_status: str | None = None
    submitted_at: datetime | None = None
    supervisor_1: KaprodiSupervisorRef | None = None
    supervisor_2: KaprodiSupervisorRef | None = None
    assigned_at: datetime | None = None


class StudentImportRowResponse(BaseModel):
    """Satu baris preview import Excel. Kata sandi TIDAK pernah dikembalikan."""

    row: int
    full_name: str = ""
    student_number: str = ""
    faculty: str = ""
    study_program: str = ""
    cohort_year: int | None = None
    date_of_birth: date | None = None
    email: str = ""
    errors: list[str] = Field(default_factory=list)


class StudentImportPreviewResponse(BaseModel):
    total_rows: int
    valid_rows: int
    invalid_rows: int
    rows: list[StudentImportRowResponse]


class StudentImportResultResponse(BaseModel):
    message: str
    imported: int
    total_rows: int
