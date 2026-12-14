"""Delegasi pengujian integrasi (test-only, default MATI).

Mekanisme ini TIDAK membuat token mahasiswa dan TIDAK mengubah akun apa pun.
Syarat akses yang seluruhnya harus terpenuhi:

1. ``THESORA_TEST_DELEGATION=true`` pada proses server (default mati).
2. JWT Kaprodi sah yang diterbitkan oleh endpoint login resmi.
3. Koneksi berasal dari loopback (127.0.0.1/::1).

Setiap aksi dicatat ke audit log keamanan: user id operator, role, NIM
mahasiswa yang diproses, aksi, hasil, dan waktu. Operasi tetap memanggil
service bisnis yang sama dengan jalur mahasiswa (validasi, kuota, transaksi).
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi
from app.core.config import settings
from app.core.database import get_db
from app.core.security_logging import (
    get_client_ip,
    get_security_logger,
    log_security_event,
    mask_identifier,
)
from app.models.student import Student
from app.models.user import User
from app.schemas.supervisor_assignment import SupervisorAssignmentCreate
from app.schemas.thesis_submission import (
    ThesisSubmissionCreate,
    ThesisSubmissionResponse,
)
from app.services.supervisor_selection_service import (
    SupervisorSelectionError,
    create_selection_request,
)
from app.services.thesis_submission_service import (
    ThesisSubmissionConflictError,
    ThesisSubmissionValidationError,
    create_submission,
)

router = APIRouter(prefix="/api/test-delegation", tags=["test-delegation"])
security_logger = get_security_logger()
LOOPBACK_IPS = {"127.0.0.1", "::1", "localhost"}


class DelegatedSelectionResult(BaseModel):
    request_id: int
    submission_id: int
    status: str


def require_test_delegation(
    request: Request,
    current_user: User = Depends(require_kaprodi),
) -> User:
    """Wajib Kaprodi sah, flag test aktif, dan koneksi loopback."""
    if not settings.test_delegation_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Delegasi pengujian tidak aktif pada server ini.",
        )
    client_ip = get_client_ip(request)
    if client_ip not in LOOPBACK_IPS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Delegasi pengujian hanya diizinkan dari localhost.",
        )
    return current_user


def _resolve_student(db: Session, student_number: str) -> Student:
    student = db.execute(
        select(Student).where(Student.student_number == student_number)
    ).scalar_one_or_none()
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mahasiswa tidak ditemukan pada database ini.",
        )
    return student


def _audit(request: Request, operator: User, student: Student, action: str, outcome: str) -> None:
    log_security_event(
        security_logger,
        logging.INFO,
        event_type="TEST_DELEGATION",
        outcome=outcome,
        endpoint=f"{request.method} {request.url.path}",
        client_ip=get_client_ip(request),
        request_id=getattr(request.state, "request_id", None),
        user_id=operator.id,
        role=operator.role,
        masked_identifier=mask_identifier(student.student_number),
        reason_code="test_only_delegation",
        operator_user_id=operator.id,
        delegated_student_id=student.id,
        delegated_student_number=student.student_number,
        delegated_action=action,
    )


@router.post(
    "/mahasiswa/{student_number}/thesis-submissions",
    response_model=ThesisSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
def delegated_create_submission(
    student_number: str,
    payload: ThesisSubmissionCreate,
    request: Request,
    db: Session = Depends(get_db),
    operator: User = Depends(require_test_delegation),
) -> ThesisSubmissionResponse:
    """Buat pengajuan judul atas nama mahasiswa terdaftar, lewat service resmi."""
    student = _resolve_student(db, student_number)
    try:
        submission = create_submission(db, student, payload)
    except ThesisSubmissionConflictError as exc:
        _audit(request, operator, student, "create_submission", "failure")
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ThesisSubmissionValidationError as exc:
        _audit(request, operator, student, "create_submission", "failure")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    _audit(request, operator, student, "create_submission", "success")
    return ThesisSubmissionResponse(
        id=submission.id,
        student_id=submission.student_id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
    )


@router.post(
    "/mahasiswa/{student_number}/supervisor-registrations",
    response_model=DelegatedSelectionResult,
    status_code=status.HTTP_201_CREATED,
)
def delegated_register_supervisors(
    student_number: str,
    payload: SupervisorAssignmentCreate,
    request: Request,
    db: Session = Depends(get_db),
    operator: User = Depends(require_test_delegation),
) -> DelegatedSelectionResult:
    """Daftarkan pembimbing atas nama mahasiswa terdaftar, lewat service resmi."""
    student = _resolve_student(db, student_number)
    try:
        req = create_selection_request(
            db,
            student=student,
            supervisor_1_id=payload.supervisor_1_id,
            supervisor_2_id=payload.supervisor_2_id,
            requested_by_user_id=operator.id,
        )
    except SupervisorSelectionError as exc:
        _audit(request, operator, student, "register_supervisors", "failure")
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    _audit(request, operator, student, "register_supervisors", "success")
    return DelegatedSelectionResult(
        request_id=req.id,
        submission_id=req.submission_id,
        status=req.status,
    )
