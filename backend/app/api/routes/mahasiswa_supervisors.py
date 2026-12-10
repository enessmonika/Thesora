from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.dependencies import require_mahasiswa
from app.core.database import get_db
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.lecturer import StudentLecturerOptionResponse
from app.services.lecturer_service import list_lecturers, serialize_student_lecturer_option
from app.services.supervisor_assignment_service import SupervisorAssignmentError, assign_supervisors
from app.schemas.supervisor_assignment import (
    MySupervisorAssignmentResponse,
    SupervisorAssignmentCreate,
    SupervisorAssignmentLecturerResponse,
    SupervisorAssignmentResponse,
    SupervisorAssignmentStudentResponse,
)

router = APIRouter(prefix="/api/mahasiswa", tags=["mahasiswa-supervisors"])


@router.get("/lecturers", response_model=list[StudentLecturerOptionResponse])
def list_available_lecturers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> list[StudentLecturerOptionResponse]:
    """Daftar dosen aktif beserta kuota untuk mahasiswa yang memilih pembimbing."""
    lecturers = list_lecturers(db, active_only=True)
    return [StudentLecturerOptionResponse(**serialize_student_lecturer_option(lec)) for lec in lecturers]


@router.post("/supervisor-registrations", response_model=SupervisorAssignmentResponse, status_code=status.HTTP_201_CREATED)
def register_supervisors(
    payload: SupervisorAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> SupervisorAssignmentResponse:
    """Mahasiswa memilih P1/P2 untuk pengajuan pending miliknya; sistem memvalidasi kuota atomik."""
    student = current_user.student
    if student is None:
        raise HTTPException(status_code=404, detail="Profil mahasiswa tidak ditemukan.")

    # Cari pengajuan pending terbaru milik mahasiswa.
    submission = db.execute(
        select(ThesisSubmission)
        .where(ThesisSubmission.student_id == student.id, ThesisSubmission.status == "menunggu_peninjauan")
        .order_by(ThesisSubmission.submitted_at.desc(), ThesisSubmission.id.desc())
    ).scalars().first()
    if submission is None:
        # bisa jadi sudah ditetapkan/ditolak/belum ada
        any_submission = db.execute(
            select(ThesisSubmission).where(ThesisSubmission.student_id == student.id).order_by(ThesisSubmission.submitted_at.desc(), ThesisSubmission.id.desc())
        ).scalars().first()
        if any_submission is None:
            raise HTTPException(status_code=409, detail="Belum ada pengajuan judul. Ajukan judul terlebih dahulu sebelum memilih dosen pembimbing.")
        if any_submission.status == "ditetapkan":
            raise HTTPException(status_code=409, detail="Pendaftaran pembimbing sudah diterima dan ditetapkan.")
        raise HTTPException(status_code=409, detail="Tidak ada pengajuan yang sedang menunggu peninjauan untuk didaftarkan pembimbing.")

    try:
        result = assign_supervisors(
            db,
            submission_id=submission.id,
            supervisor_1_id=payload.supervisor_1_id,
            supervisor_2_id=payload.supervisor_2_id,
            assigned_by_user_id=current_user.id,
        )
    except SupervisorAssignmentError as exc:
        # Map quota-full to explicit message
        detail = exc.detail
        if "penuh" in detail.lower():
            detail = "Ditolak karena kuota penuh. " + detail
        raise HTTPException(status_code=exc.status_code, detail=detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memproses pendaftaran pembimbing.") from None

    return SupervisorAssignmentResponse(
        submission_id=result.submission_id,
        status=result.status,
        student=SupervisorAssignmentStudentResponse(
            student_number=result.student_number,
            full_name=result.student_full_name,
            study_program=result.study_program,
        ),
        supervisor_1=SupervisorAssignmentLecturerResponse(id=result.supervisor_1_id, full_name=result.supervisor_1_full_name),
        supervisor_2=SupervisorAssignmentLecturerResponse(id=result.supervisor_2_id, full_name=result.supervisor_2_full_name),
        assigned_by_user_id=result.assigned_by_user_id,
        assigned_at=result.assigned_at,
    )

@router.get("/supervisor-assignment", response_model=MySupervisorAssignmentResponse | None)
def get_my_supervisor_assignment(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> MySupervisorAssignmentResponse | None:
    """Ambil penetapan pembimbing milik mahasiswa yang sedang login (read-only).

    Hanya data milik mahasiswa login yang dikembalikan. Mengembalikan null
    jika belum ada penetapan.
    """
    student = current_user.student
    if student is None:
        raise HTTPException(status_code=404, detail="Profil mahasiswa tidak ditemukan.")

    row = db.execute(
        select(SupervisorAssignment, ThesisSubmission)
        .join(ThesisSubmission, SupervisorAssignment.submission_id == ThesisSubmission.id)
        .options(
            joinedload(SupervisorAssignment.supervisor_1),
            joinedload(SupervisorAssignment.supervisor_2),
        )
        .where(ThesisSubmission.student_id == student.id)
        .order_by(SupervisorAssignment.assigned_at.desc(), SupervisorAssignment.id.desc())
    ).first()

    if row is None:
        return None

    assignment, submission = row
    # Eager-load lecturer names via relationships already configured on model
    sup1 = assignment.supervisor_1
    sup2 = assignment.supervisor_2
    if sup1 is None or sup2 is None:
        # Data relasi tidak lengkap; jangan bocorkan detail internal.
        raise HTTPException(status_code=500, detail="Data pembimbing tidak dapat dimuat.")

    return MySupervisorAssignmentResponse(
        submission_id=submission.id,
        submission_status=submission.status,
        title=submission.title,
        submitted_at=submission.submitted_at,
        supervisor_1=SupervisorAssignmentLecturerResponse(id=sup1.id, full_name=sup1.full_name),
        supervisor_2=SupervisorAssignmentLecturerResponse(id=sup2.id, full_name=sup2.full_name),
        assigned_at=assignment.assigned_at,
    )
