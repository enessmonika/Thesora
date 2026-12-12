from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_mahasiswa
from app.core.database import get_db
from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.lecturer import LecturerResponse, StudentLecturerOptionResponse
from app.schemas.supervisor_assignment import (
    MySupervisorAssignmentResponse,
    SupervisorAssignmentCreate,
    SupervisorAssignmentLecturerResponse,
)
from app.schemas.supervisor_selection import (
    MySupervisorSelectionResponse,
    SelectionRequestLecturer,
    SupervisorSelectionRequestResponse,
)
from app.services.lecturer_service import list_lecturers, serialize_lecturer, serialize_student_lecturer_option
from app.services.supervisor_selection_service import (
    SupervisorSelectionError,
    create_selection_request,
    get_latest_selection_for_student,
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


@router.get("/lecturers/registered", response_model=list[LecturerResponse])
def list_registered_lecturers_for_student(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> list[LecturerResponse]:
    """Daftar seluruh dosen terdaftar (read-only) untuk tampilan mahasiswa."""
    lecturers = list_lecturers(db, active_only=False)
    return [LecturerResponse(**serialize_lecturer(lec)) for lec in lecturers]


@router.post("/supervisor-registrations", response_model=SupervisorSelectionRequestResponse, status_code=status.HTTP_201_CREATED)
def register_supervisors(
    payload: SupervisorAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> SupervisorSelectionRequestResponse:
    """Mahasiswa mengajukan pilihan P1/P2 (menunggu peninjauan Kaprodi), bukan penetapan final."""
    student = current_user.student
    if student is None:
        raise HTTPException(status_code=404, detail="Profil mahasiswa tidak ditemukan.")

    try:
        req = create_selection_request(
            db,
            student=student,
            supervisor_1_id=payload.supervisor_1_id,
            supervisor_2_id=payload.supervisor_2_id,
            requested_by_user_id=current_user.id,
        )
    except SupervisorSelectionError as exc:
        detail = exc.detail
        if "penuh" in detail.lower():
            detail = "Ditolak karena kuota penuh. " + detail
        raise HTTPException(status_code=exc.status_code, detail=detail) from exc
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal mengirim pilihan dosen pembimbing.") from None

    sub = db.get(ThesisSubmission, req.submission_id)
    lec1 = db.get(Lecturer, req.supervisor_1_id)
    lec2 = db.get(Lecturer, req.supervisor_2_id)
    q1 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == req.supervisor_1_id)).scalar_one_or_none()
    q2 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == req.supervisor_2_id)).scalar_one_or_none()
    def _lec(lec, q):
        if lec is None: return None
        max_q = int(q.max_quota) if q else 0
        used_q = int(q.used_quota) if q else 0
        reserved_q = int(getattr(q, 'reserved_quota', 0) or 0) if q else 0
        return SelectionRequestLecturer(id=lec.id, full_name=lec.full_name, nip=getattr(lec, 'lecturer_number', None), lecturer_number=getattr(lec, 'lecturer_number', None), max_quota=max_q, used_quota=used_q, reserved_quota=reserved_q, remaining_quota=max(max_q-used_q-reserved_q,0))
    return SupervisorSelectionRequestResponse(
        id=req.id,
        submission_id=req.submission_id,
        student_id=req.student_id,
        supervisor_1_id=req.supervisor_1_id,
        supervisor_2_id=req.supervisor_2_id,
        status=req.status,
        requested_at=req.requested_at,
        reviewed_at=req.reviewed_at,
        reviewed_by_user_id=req.reviewed_by_user_id,
        review_notes=req.review_notes,
        submission=None if sub is None else {"id": sub.id, "title": sub.title, "research_description": sub.research_description, "status": sub.status, "submitted_at": sub.submitted_at},
        supervisor_1=_lec(lec1,q1),
        supervisor_2=_lec(lec2,q2),
    )


@router.get("/supervisor-selection", response_model=MySupervisorSelectionResponse | None)
def get_my_supervisor_selection(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> MySupervisorSelectionResponse | None:
    """Ambil permintaan pilihan pembimbing terakhir milik mahasiswa login."""
    student = current_user.student
    if student is None:
        raise HTTPException(status_code=404, detail="Profil mahasiswa tidak ditemukan.")
    req = get_latest_selection_for_student(db, student_id=student.id)
    if req is None:
        return None
    sub = db.get(ThesisSubmission, req.submission_id)
    lec1 = db.get(Lecturer, req.supervisor_1_id)
    lec2 = db.get(Lecturer, req.supervisor_2_id)
    q1 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == req.supervisor_1_id)).scalar_one_or_none()
    q2 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == req.supervisor_2_id)).scalar_one_or_none()
    def _lec(lec, q):
        max_q = int(q.max_quota) if q else 0
        used_q = int(q.used_quota) if q else 0
        reserved_q = int(getattr(q, 'reserved_quota', 0) or 0) if q else 0
        return SelectionRequestLecturer(id=lec.id, full_name=lec.full_name, nip=getattr(lec, 'lecturer_number', None), lecturer_number=getattr(lec, 'lecturer_number', None), max_quota=max_q, used_quota=used_q, reserved_quota=reserved_q, remaining_quota=max(max_q-used_q-reserved_q,0))
    return MySupervisorSelectionResponse(
        id=req.id,
        submission_id=req.submission_id,
        submission_status=sub.status if sub else '',
        title=sub.title if sub else '',
        status=req.status,
        requested_at=req.requested_at,
        reviewed_at=req.reviewed_at,
        review_notes=req.review_notes,
        supervisor_1=_lec(lec1,q1),
        supervisor_2=_lec(lec2,q2),
    )


@router.get("/supervisor-assignment", response_model=MySupervisorAssignmentResponse | None)
def get_my_supervisor_assignment(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
) -> MySupervisorAssignmentResponse | None:
    """Ambil penetapan pembimbing final milik mahasiswa (read-only)."""
    student = current_user.student
    if student is None:
        raise HTTPException(status_code=404, detail="Profil mahasiswa tidak ditemukan.")

    row = db.execute(
        select(SupervisorAssignment, ThesisSubmission)
        .join(ThesisSubmission, SupervisorAssignment.submission_id == ThesisSubmission.id)
        .where(ThesisSubmission.student_id == student.id)
        .order_by(SupervisorAssignment.assigned_at.desc(), SupervisorAssignment.id.desc())
    ).first()
    if row is None:
        return None

    assignment, submission = row
    sup1 = db.get(Lecturer, assignment.supervisor_1_id)
    sup2 = db.get(Lecturer, assignment.supervisor_2_id)
    if sup1 is None or sup2 is None:
        raise HTTPException(status_code=500, detail="Data pembimbing tidak dapat dimuat.")

    return MySupervisorAssignmentResponse(
        submission_id=submission.id,
        submission_status=submission.status,
        title=submission.title,
        submitted_at=submission.submitted_at,
        supervisor_1=SupervisorAssignmentLecturerResponse(id=sup1.id, full_name=sup1.full_name, nip=getattr(sup1, 'lecturer_number', None), lecturer_number=getattr(sup1, 'lecturer_number', None)),
        supervisor_2=SupervisorAssignmentLecturerResponse(id=sup2.id, full_name=sup2.full_name, nip=getattr(sup2, 'lecturer_number', None), lecturer_number=getattr(sup2, 'lecturer_number', None)),
        assigned_at=assignment.assigned_at,
    )
