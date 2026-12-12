"""Schema API untuk data dosen pembimbing dan kuota."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LecturerQuotaPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_quota: int = Field(ge=0, le=5)


class LecturerCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lecturer_number: str = Field(min_length=1, max_length=50)
    full_name: str = Field(min_length=1, max_length=150)
    email: str | None = Field(default=None, max_length=191)
    faculty: str | None = Field(default=None, max_length=150)
    study_program: str | None = Field(default=None, max_length=150)
    is_active: bool = True
    max_quota: int = Field(default=0, ge=0, le=5)

    @field_validator("lecturer_number", "full_name")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Field tidak boleh kosong.")
        return normalized

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("faculty", "study_program")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class LecturerUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lecturer_number: str = Field(min_length=1, max_length=50)
    full_name: str = Field(min_length=1, max_length=150)
    email: str | None = Field(default=None, max_length=191)
    faculty: str | None = Field(default=None, max_length=150)
    study_program: str | None = Field(default=None, max_length=150)
    is_active: bool = True
    max_quota: int = Field(ge=0)

    @field_validator("lecturer_number", "full_name")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Field tidak boleh kosong.")
        return normalized

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @field_validator("faculty", "study_program")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class LecturerQuotaResponse(BaseModel):
    max_quota: int
    used_quota: int
    reserved_quota: int = 0
    remaining_quota: int
    is_full: bool


class LecturerResponse(BaseModel):
    id: int
    lecturer_number: str
    nip: str | None = None
    full_name: str
    email: str | None
    is_active: bool
    quota: LecturerQuotaResponse
    faculty: str | None = None
    study_program: str | None = None


class StudentLecturerOptionResponse(BaseModel):
    id: int
    lecturer_number: str
    nip: str | None = None
    full_name: str
    email: str | None
    is_active: bool
    max_quota: int
    used_quota: int
    reserved_quota: int = 0
    remaining_quota: int
    is_available: bool


class LecturerImportRowResponse(BaseModel):
    row: int
    lecturer_number: str = ""
    full_name: str = ""
    email: str | None = None
    faculty: str = ""
    study_program: str = ""
    max_quota: int | None = None
    is_active: bool = True
    errors: list[str] = Field(default_factory=list)


class LecturerImportPreviewResponse(BaseModel):
    total_rows: int
    valid_rows: int
    invalid_rows: int
    rows: list[LecturerImportRowResponse]


class LecturerImportResultResponse(BaseModel):
    message: str
    imported: int
    total_rows: int


class StudentSupervisorRegistrationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    supervisor_1_id: int = Field(gt=0)
    supervisor_2_id: int = Field(gt=0)

    @field_validator("supervisor_1_id", "supervisor_2_id")
    @classmethod
    def validate_positive(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Dosen pembimbing tidak valid.")
        return value


class StudentSupervisorRegistrationResponse(BaseModel):
    submission_id: int
    status: str
    result: str
    message: str
    supervisor_1: LecturerResponse | None = None
    supervisor_2: LecturerResponse | None = None
