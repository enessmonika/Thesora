from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi
from app.core.database import get_db
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.user import User
from app.services.supervisor_selection_service import (
    REQ_APPROVED,
    REQ_NEEDS_FIX,
    REQ_PENDING,
    SupervisorSelectionError,
    approve_selection_request,
    get_selection_request_detail,
    list_selection_requests,
    return_selection_request,
)

router = APIRouter(prefix="/api/kaprodi", tags=["kaprodi-supervisor-selection"])


def _http_error(exc: SupervisorSelectionError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail=exc.detail)


def _lecturer_payload(lec, quota):
    max_q = int(quota.max_quota) if quota else 0
    used_q = int(quota.used_quota) if quota else 0
    reserved_q = int(getattr(quota, 'reserved_quota', 0) or 0) if quota else 0
    return {
        "id": lec.id if lec else None,
        "full_name": lec.full_name if lec else None,
        "max_quota": max_q,
        "used_quota": used_q,
        "reserved_quota": reserved_q,
        "remaining_quota": max(max_q - used_q - reserved_q, 0),
    }


def _request_payload(item: dict) -> dict:
    r = item["request"]
    student = item.get("student")
    sub = item.get("submission")
    return {
        "id": r.id,
        "submission_id": r.submission_id,
        "student_id": r.student_id,
        "supervisor_1_id": r.supervisor_1_id,
        "supervisor_2_id": r.supervisor_2_id,
        "status": r.status,
        "requested_at": r.requested_at,
        "reviewed_at": r.reviewed_at,
        "reviewed_by_user_id": r.reviewed_by_user_id,
        "review_notes": r.review_notes,
        "student": None if student is None else {"id": student.id, "student_number": student.student_number, "full_name": student.full_name, "study_program": student.study_program},
        "submission": None if sub is None else {"id": sub.id, "title": sub.title, "research_description": sub.research_description, "status": sub.status, "submitted_at": sub.submitted_at},
        "supervisor_1": _lecturer_payload(item.get("supervisor_1"), item.get("quota_1")),
        "supervisor_2": _lecturer_payload(item.get("supervisor_2"), item.get("quota_2")),
    }


class ReturnReviewPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notes: str = Field(min_length=1, max_length=2000)


@router.get("/supervisor-selection-requests")
def list_supervisor_selection_requests(
    selection_status: str | None = REQ_PENDING,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    """Daftar permintaan pilihan pembimbing. Default hanya menunggu peninjauan."""
    items = list_selection_requests(db, status=selection_status)
    return [_request_payload(item) for item in items]


@router.get("/supervisor-selection-requests/{request_id}")
def get_supervisor_selection_request(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    detail = get_selection_request_detail(db, request_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="Permintaan pilihan pembimbing tidak ditemukan.")
    payload = _request_payload(detail)
    assignment = detail.get("assignment")
    payload["assignment_id"] = assignment.id if assignment else None
    return payload


@router.post("/supervisor-selection-requests/{request_id}/approve")
def approve_supervisor_selection_request(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    # Endpoint manual dinonaktifkan: penetapan pembimbing sekarang otomatis oleh sistem.
    # Path dipertahankan untuk kompatibilitas; tidak ada mutasi data.
    raise HTTPException(
        status_code=409,
        detail="Persetujuan manual dosen pembimbing sudah dinonaktifkan. Penetapan dilakukan otomatis oleh sistem setelah judul disetujui dan kuota tersedia.",
    )


@router.post("/supervisor-selection-requests/{request_id}/return")
def return_supervisor_selection_request(
    request_id: int,
    payload: ReturnReviewPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    # Endpoint manual dinonaktifkan: penolakan/pengembalian pilihan pembimbing sekarang otomatis oleh sistem.
    # Path dipertahankan untuk kompatibilitas; tidak ada mutasi data.
    raise HTTPException(
        status_code=409,
        detail="Pengembalian manual pilihan dosen pembimbing sudah dinonaktifkan. Sistem otomatis menolak pilihan yang kuotanya penuh dan meminta mahasiswa memilih dosen pengganti.",
    )
