from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field

class SelectionRequestStudent(BaseModel):
    id: int
    student_number: str
    full_name: str
    study_program: str | None = None

class SelectionRequestLecturer(BaseModel):
    id: int
    full_name: str
    nip: str | None = None
    lecturer_number: str | None = None
    max_quota: int = 0
    used_quota: int = 0
    reserved_quota: int = 0
    remaining_quota: int = 0

class SelectionRequestSubmission(BaseModel):
    id: int
    title: str
    research_description: str | None = None
    status: str
    submitted_at: datetime | None = None

class SupervisorSelectionRequestResponse(BaseModel):
    id: int
    submission_id: int
    student_id: int
    supervisor_1_id: int
    supervisor_2_id: int
    status: str
    requested_at: datetime | None = None
    reviewed_at: datetime | None = None
    reviewed_by_user_id: int | None = None
    review_notes: str | None = None
    student: SelectionRequestStudent | None = None
    submission: SelectionRequestSubmission | None = None
    supervisor_1: SelectionRequestLecturer | None = None
    supervisor_2: SelectionRequestLecturer | None = None

class SupervisorSelectionReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notes: str | None = Field(default=None, max_length=2000)

class MySupervisorSelectionResponse(BaseModel):
    id: int
    submission_id: int
    submission_status: str
    title: str
    status: str
    requested_at: datetime | None = None
    reviewed_at: datetime | None = None
    review_notes: str | None = None
    supervisor_1: SelectionRequestLecturer
    supervisor_2: SelectionRequestLecturer
