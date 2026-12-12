"""Schema penetapan dua dosen pembimbing."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SupervisorAssignmentCreate(BaseModel):
    """Request penetapan Pembimbing 1 dan Pembimbing 2 oleh Kaprodi.

    Hanya dua ID pembimbing yang diterima. Identitas Kaprodi, ID pengajuan,
    waktu penetapan, dan kuota ditentukan oleh backend.
    """

    model_config = ConfigDict(extra="forbid")

    supervisor_1_id: int = Field(gt=0)
    supervisor_2_id: int = Field(gt=0)

    @model_validator(mode="after")
    def validate_distinct_supervisors(self) -> "SupervisorAssignmentCreate":
        if self.supervisor_1_id == self.supervisor_2_id:
            raise ValueError("Pembimbing 1 dan Pembimbing 2 harus berbeda.")
        return self


class SupervisorAssignmentStudentResponse(BaseModel):
    """Identitas mahasiswa pemilik pengajuan."""

    student_number: str
    full_name: str
    study_program: str | None


class SupervisorAssignmentLecturerResponse(BaseModel):
    """Identitas dosen pembimbing."""

    id: int
    full_name: str
    nip: str | None = None
    lecturer_number: str | None = None


class SupervisorAssignmentResponse(BaseModel):
    """Hasil penetapan dua dosen pembimbing."""

    submission_id: int
    status: str
    student: SupervisorAssignmentStudentResponse
    supervisor_1: SupervisorAssignmentLecturerResponse
    supervisor_2: SupervisorAssignmentLecturerResponse
    assigned_by_user_id: int
    assigned_at: datetime

class MySupervisorAssignmentResponse(BaseModel):
    """Penetapan pembimbing milik mahasiswa yang sedang login (read-only)."""

    submission_id: int
    submission_status: str
    title: str
    submitted_at: datetime
    supervisor_1: SupervisorAssignmentLecturerResponse
    supervisor_2: SupervisorAssignmentLecturerResponse
    assigned_at: datetime
