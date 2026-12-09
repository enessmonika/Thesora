"""Routes pengajuan judul skripsi."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_mahasiswa
from app.core.database import get_db
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.thesis_submission import (
    ThesisSubmissionCreate,
    ThesisSubmissionListItemResponse,
    ThesisSubmissionResponse,
)
from app.services.thesis_submission_service import (
    ThesisSubmissionConflictError,
    ThesisSubmissionValidationError,
    create_submission,
)

router = APIRouter(prefix="/api/thesis-submissions", tags=["thesis-submissions"])


@router.post("", response_model=ThesisSubmissionResponse, status_code=status.HTTP_201_CREATED)
def create_thesis_submission(
    payload: ThesisSubmissionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> ThesisSubmissionResponse:
    """Buat pengajuan judul skripsi untuk mahasiswa yang sedang login."""
    student = current_user.student
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profil mahasiswa tidak ditemukan.",
        )

    try:
        submission = create_submission(db, student, payload)
    except ThesisSubmissionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except ThesisSubmissionValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except Exception:
        # Jangan bocorkan detail internal database.
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Gagal menyimpan pengajuan.",
        ) from None

    return ThesisSubmissionResponse(
        id=submission.id,
        student_id=submission.student_id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
    )


@router.get("/my", response_model=list[ThesisSubmissionListItemResponse])
def list_my_thesis_submissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> list[ThesisSubmissionListItemResponse]:
    """Tampilkan seluruh pengajuan milik mahasiswa yang sedang login."""
    student = current_user.student
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profil mahasiswa tidak ditemukan.",
        )

    stmt = (
        select(ThesisSubmission)
        .where(ThesisSubmission.student_id == student.id)
        .order_by(ThesisSubmission.submitted_at.desc(), ThesisSubmission.id.desc())
    )
    submissions = db.execute(stmt).scalars().all()

    return [
        ThesisSubmissionListItemResponse(
            id=submission.id,
            title=submission.title,
            research_description=submission.research_description,
            status=submission.status,
            submitted_at=submission.submitted_at,
        )
        for submission in submissions
    ]


@router.get("/{submission_id}", response_model=ThesisSubmissionListItemResponse)
def get_my_thesis_submission(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> ThesisSubmissionListItemResponse:
    """Tampilkan detail pengajuan milik mahasiswa yang sedang login."""
    student = current_user.student
    if student is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profil mahasiswa tidak ditemukan.",
        )

    stmt = select(ThesisSubmission).where(
        ThesisSubmission.id == submission_id,
        ThesisSubmission.student_id == student.id,
    )
    submission = db.execute(stmt).scalar_one_or_none()
    if submission is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengajuan tidak ditemukan.",
        )

    return ThesisSubmissionListItemResponse(
        id=submission.id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
    )
