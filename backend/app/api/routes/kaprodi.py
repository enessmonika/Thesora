"""Routes khusus Kaprodi."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi
from app.core.database import get_db
from app.models.student import Student
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.supervisor_assignment import (
    SupervisorAssignmentCreate,
    SupervisorAssignmentLecturerResponse,
    SupervisorAssignmentResponse,
    SupervisorAssignmentStudentResponse,
)
from app.schemas.thesis_submission import (
    KaprodiThesisSubmissionListItemResponse,
    KaprodiThesisSubmissionRejectRequest,
    KaprodiThesisSubmissionStatusResponse,
)
from app.services.supervisor_assignment_service import (
    SupervisorAssignmentError,
    assign_supervisors,
)

router = APIRouter(prefix="/api/kaprodi", tags=["kaprodi"])


@router.get(
    "/thesis-submissions",
    response_model=list[KaprodiThesisSubmissionListItemResponse],
)
def list_all_thesis_submissions(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> list[KaprodiThesisSubmissionListItemResponse]:
    """Tampilkan seluruh pengajuan mahasiswa beserta identitas mahasiswa.

    Relasi Student di-join dalam satu query agar tidak terjadi N+1 query.
    """
    stmt = (
        select(ThesisSubmission, Student)
        .join(Student, ThesisSubmission.student_id == Student.id)
        .order_by(ThesisSubmission.submitted_at.desc(), ThesisSubmission.id.desc())
    )
    rows = db.execute(stmt).all()

    return [
        KaprodiThesisSubmissionListItemResponse(
            id=submission.id,
            title=submission.title,
            research_description=submission.research_description,
            status=submission.status,
            submitted_at=submission.submitted_at,
            student_number=student.student_number,
            full_name=student.full_name,
            study_program=student.study_program,
        )
        for submission, student in rows
    ]


@router.get(
    "/thesis-submissions/{submission_id}",
    response_model=KaprodiThesisSubmissionListItemResponse,
)
def get_thesis_submission_detail(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiThesisSubmissionListItemResponse:
    """Tampilkan detail satu pengajuan beserta identitas mahasiswa.

    Relasi Student di-join dalam satu query agar tidak terjadi N+1 query.
    """
    stmt = (
        select(ThesisSubmission, Student)
        .join(Student, ThesisSubmission.student_id == Student.id)
        .where(ThesisSubmission.id == submission_id)
    )
    row = db.execute(stmt).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengajuan tidak ditemukan.",
        )

    submission, student = row
    return KaprodiThesisSubmissionListItemResponse(
        id=submission.id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
        student_number=student.student_number,
        full_name=student.full_name,
        study_program=student.study_program,
    )


@router.patch(
    "/thesis-submissions/{submission_id}/status",
    response_model=KaprodiThesisSubmissionStatusResponse,
)
def reject_thesis_submission(
    submission_id: int,
    payload: KaprodiThesisSubmissionRejectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiThesisSubmissionStatusResponse:
    """Tolak pengajuan yang masih menunggu peninjauan.

    Hanya transisi `menunggu_peninjauan` -> `ditolak` yang diizinkan.
    Pengajuan yang sudah `ditolak` atau `ditetapkan` tidak dapat diubah
    melalui endpoint ini.
    """
    stmt = (
        select(ThesisSubmission, Student)
        .join(Student, ThesisSubmission.student_id == Student.id)
        .where(ThesisSubmission.id == submission_id)
        .with_for_update()
    )
    row = db.execute(stmt).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pengajuan tidak ditemukan.",
        )

    submission, student = row
    if submission.status != "menunggu_peninjauan":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Status pengajuan tidak dapat diubah.",
        )

    submission.status = "ditolak"
    submission.notes = payload.notes
    submission.reviewed_at = datetime.now()
    submission.reviewed_by_user_id = current_user.id

    response = KaprodiThesisSubmissionStatusResponse(
        id=submission.id,
        title=submission.title,
        research_description=submission.research_description,
        status=submission.status,
        submitted_at=submission.submitted_at,
        student_number=student.student_number,
        full_name=student.full_name,
        study_program=student.study_program,
        notes=submission.notes,
        reviewed_at=submission.reviewed_at,
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Gagal menyimpan penolakan.",
        )

    return response


@router.post(
    "/thesis-submissions/{submission_id}/assignments",
    response_model=SupervisorAssignmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_supervisor_assignment(
    submission_id: int,
    payload: SupervisorAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> SupervisorAssignmentResponse:
    """Tetapkan Pembimbing 1 dan Pembimbing 2 secara atomik.

    Penetapan hanya dapat dilakukan untuk pengajuan berstatus
    `menunggu_peninjauan`, oleh Kaprodi, dengan dua dosen aktif yang berbeda
    dan masih memiliki kuota. Penetapan, penambahan kuota, dan perubahan
    status disimpan dalam satu transaksi.
    """
    try:
        result = assign_supervisors(
            db,
            submission_id=submission_id,
            supervisor_1_id=payload.supervisor_1_id,
            supervisor_2_id=payload.supervisor_2_id,
            assigned_by_user_id=current_user.id,
        )
    except SupervisorAssignmentError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc
    except Exception:
        # Jangan bocorkan detail internal database.
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Gagal menyimpan penetapan pembimbing.",
        ) from None

    return SupervisorAssignmentResponse(
        submission_id=result.submission_id,
        status=result.status,
        student=SupervisorAssignmentStudentResponse(
            student_number=result.student_number,
            full_name=result.student_full_name,
            study_program=result.study_program,
        ),
        supervisor_1=SupervisorAssignmentLecturerResponse(
            id=result.supervisor_1_id,
            full_name=result.supervisor_1_full_name,
        ),
        supervisor_2=SupervisorAssignmentLecturerResponse(
            id=result.supervisor_2_id,
            full_name=result.supervisor_2_full_name,
        ),
        assigned_by_user_id=result.assigned_by_user_id,
        assigned_at=result.assigned_at,
    )
