from __future__ import annotations

import random
import time
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.student import Student
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.supervisor_selection_request import SupervisorSelectionRequest
from app.models.thesis_submission import ThesisSubmission
from app.services.notification_service import create_event_notification, get_active_kaprodi_user_ids

PENDING_SUBMISSION = "menunggu_peninjauan"
ACCEPTED_SUBMISSION = "diterima"
REJECTED_SUBMISSION = "ditolak"
ASSIGNED_SUBMISSION = "ditetapkan"

REQ_PENDING = "menunggu_peninjauan"
REQ_APPROVED = "disetujui"
REQ_NEEDS_FIX = "perlu_perbaikan"

# Kontensi normal (lock wait timeout / deadlock) aman dicoba ulang beberapa kali.
# Error database lain tidak boleh di-retry membabi buta.
_CONTENTION_RETRY_ATTEMPTS = 3
_CONTENTION_RETRY_BASE_DELAY_SECONDS = 0.05
_RETRYABLE_OPERATIONAL_ERRNOS = frozenset({1205, 1213})


def _is_retryable_contention_error(exc: OperationalError) -> bool:
    """True hanya untuk lock wait timeout (1205) dan deadlock (1213) InnoDB."""
    orig = getattr(exc, "orig", None)
    args = getattr(orig, "args", None) or ()
    if not args:
        return False
    try:
        errno = int(args[0])
    except (TypeError, ValueError):
        return False
    return errno in _RETRYABLE_OPERATIONAL_ERRNOS


def _contention_backoff(attempt: int) -> None:
    """Jeda pendek dengan jitter agar retry tidak langsung bertabrakan lagi."""
    delay = _CONTENTION_RETRY_BASE_DELAY_SECONDS * (2 ** attempt)
    delay += random.uniform(0, _CONTENTION_RETRY_BASE_DELAY_SECONDS)
    time.sleep(delay)


def _integrity_error_detail(exc: IntegrityError) -> str:
    """Pesan 409 yang spesifik untuk constraint duplikat yang diketahui."""
    orig = getattr(exc, "orig", None)
    message = str(orig) if orig is not None else str(exc)
    if "uq_supervisor_assignments_submission_id" in message:
        return "Pembimbing sudah ditetapkan untuk pengajuan ini."
    if "uq_ssr_active_submission" in message:
        return "Pilihan pembimbing Anda sudah dikirim dan sedang menunggu peninjauan Kaprodi."
    return "Pilihan/kuota tidak dapat direservasi karena konflik data. Muat ulang lalu coba lagi."


class SupervisorSelectionError(Exception):
    def __init__(self, detail: str, *, status_code: int = 409) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _lock_quota_rows(db: Session, supervisor_1_id: int, supervisor_2_id: int):
    rows = db.execute(
        select(LecturerQuota, Lecturer)
        .join(Lecturer, Lecturer.id == LecturerQuota.lecturer_id)
        .where(LecturerQuota.lecturer_id.in_((supervisor_1_id, supervisor_2_id)))
        .order_by(LecturerQuota.lecturer_id.asc())
        .with_for_update()
        # Locking read adalah current read. populate_existing memaksa nilai
        # ORM di-refresh dari hasil baca terbaru setelah menunggu lock.
        .execution_options(populate_existing=True)
    ).all()
    if len(rows) != 2:
        raise SupervisorSelectionError("Salah satu dosen tidak memiliki data kuota.")
    by_id = {lec.id: (quota, lec) for quota, lec in rows}
    if supervisor_1_id not in by_id or supervisor_2_id not in by_id:
        raise SupervisorSelectionError("Salah satu dosen tidak memiliki data kuota.")
    return by_id[supervisor_1_id], by_id[supervisor_2_id]


def _validate_lecturer_for_reservation(quota: LecturerQuota, lecturer: Lecturer, label: str) -> None:
    if not bool(lecturer.is_active):
        raise SupervisorSelectionError(f"{label} tidak aktif.")
    available = int(quota.max_quota) - int(quota.used_quota) - int(quota.reserved_quota or 0)
    if available <= 0:
        raise SupervisorSelectionError(f"Kuota {label} sudah penuh.")


def create_selection_request(
    db: Session,
    *,
    student: Student,
    supervisor_1_id: int,
    supervisor_2_id: int,
    requested_by_user_id: int,
) -> SupervisorSelectionRequest:
    if supervisor_1_id == supervisor_2_id:
        raise SupervisorSelectionError("Pembimbing 1 dan Pembimbing 2 harus berbeda.", status_code=422)

    student_id = int(student.id)
    req: SupervisorSelectionRequest | None = None
    notif_result: dict | None = None

    for attempt in range(_CONTENTION_RETRY_ATTEMPTS):
        try:
            req, notif_result = _create_selection_request_once(
                db,
                student_id=student_id,
                supervisor_1_id=supervisor_1_id,
                supervisor_2_id=supervisor_2_id,
                requested_by_user_id=requested_by_user_id,
            )
            break
        except SupervisorSelectionError:
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise SupervisorSelectionError(_integrity_error_detail(exc)) from exc
        except OperationalError as exc:
            db.rollback()
            if _is_retryable_contention_error(exc) and attempt + 1 < _CONTENTION_RETRY_ATTEMPTS:
                _contention_backoff(attempt)
                continue
            raise SupervisorSelectionError(
                "Proses kuota sedang sibuk. Silakan coba lagi.",
                status_code=503,
            ) from exc
        except Exception:
            db.rollback()
            raise

    if req is None:
        raise SupervisorSelectionError(
            "Proses kuota sedang sibuk. Silakan coba lagi.",
            status_code=503,
        )

    db.refresh(req)
    if notif_result and notif_result.get("recipient_user_ids"):
        from app.core.notification_realtime import publish_notification_new
        publish_notification_new(
            notif_result["recipient_user_ids"],
            notification_id=notif_result.get("id"),
            event_type=notif_result.get("event_type"),
        )
    return req


def _create_selection_request_once(
    db: Session,
    *,
    student_id: int,
    supervisor_1_id: int,
    supervisor_2_id: int,
    requested_by_user_id: int,
) -> tuple[SupervisorSelectionRequest, dict | None]:
    locked_student = db.execute(
        select(Student).where(Student.id == student_id).with_for_update()
    ).scalar_one_or_none()
    if locked_student is None:
        raise SupervisorSelectionError("Profil mahasiswa tidak ditemukan.", status_code=404)

    submission = db.execute(
        select(ThesisSubmission)
        .where(ThesisSubmission.student_id == locked_student.id)
        .order_by(ThesisSubmission.submitted_at.desc(), ThesisSubmission.id.desc())
        .with_for_update()
    ).scalars().first()
    if submission is None:
        raise SupervisorSelectionError("Belum ada pengajuan judul. Ajukan judul terlebih dahulu.")
    if submission.status not in {ACCEPTED_SUBMISSION, PENDING_SUBMISSION}:
        if submission.status == REJECTED_SUBMISSION:
            raise SupervisorSelectionError("Pengajuan judul Anda ditolak. Ajukan judul kembali sebelum memilih pembimbing.")
        if submission.status == ASSIGNED_SUBMISSION:
            raise SupervisorSelectionError("Pembimbing sudah ditetapkan untuk pengajuan ini.")
        raise SupervisorSelectionError("Status pengajuan tidak memungkinkan pemilihan pembimbing.")

    # Pengecekan ini sengaja TANPA FOR UPDATE. Locking read pada index non-unik
    # (submission_id, status) mengambil gap lock dan dapat memicu deadlock
    # dengan INSERT pada tabel yang sama. Duplikasi tetap dicegah oleh
    # uq_ssr_active_submission + lock baris submission, dan duplikasi assignment
    # dicegah oleh uq_supervisor_assignments_submission_id.
    existing_pending = db.execute(
        select(SupervisorSelectionRequest.id)
        .where(
            SupervisorSelectionRequest.submission_id == submission.id,
            SupervisorSelectionRequest.status == REQ_PENDING,
        )
        .limit(1)
    ).scalar_one_or_none()
    if existing_pending is not None:
        raise SupervisorSelectionError("Pilihan pembimbing Anda sudah dikirim dan sedang menunggu peninjauan Kaprodi.")

    existing_returned = db.execute(
        select(SupervisorSelectionRequest.id)
        .where(
            SupervisorSelectionRequest.submission_id == submission.id,
            SupervisorSelectionRequest.status == REQ_NEEDS_FIX,
        )
        .limit(1)
    ).scalar_one_or_none()
    notif_event_type = "supervisor_selection_resubmitted" if existing_returned is not None else "supervisor_selection_submitted"

    existing_assignment = db.execute(
        select(SupervisorAssignment.id)
        .where(SupervisorAssignment.submission_id == submission.id)
        .limit(1)
    ).scalar_one_or_none()
    if existing_assignment is not None:
        raise SupervisorSelectionError("Pembimbing sudah ditetapkan untuk pengajuan ini.")

    (q1, lec1), (q2, lec2) = _lock_quota_rows(db, supervisor_1_id, supervisor_2_id)
    _validate_lecturer_for_reservation(q1, lec1, "Dosen pembimbing 1")
    _validate_lecturer_for_reservation(q2, lec2, "Dosen pembimbing 2")

    q1.reserved_quota = int(q1.reserved_quota or 0) + 1
    q2.reserved_quota = int(q2.reserved_quota or 0) + 1
    db.add(q1)
    db.add(q2)

    requested_at_value = datetime.now()
    req = SupervisorSelectionRequest(
        submission_id=submission.id,
        student_id=locked_student.id,
        supervisor_1_id=supervisor_1_id,
        supervisor_2_id=supervisor_2_id,
        status=REQ_PENDING,
        requested_at=requested_at_value,
    )
    db.add(req)
    db.flush()

    kaprodi_ids = get_active_kaprodi_user_ids(db)
    notif_result = None
    if kaprodi_ids:
        notif_result = create_event_notification(
            db,
            sender_user_id=requested_by_user_id,
            title="Pengajuan ulang pilihan dosen pembimbing" if existing_returned is not None else "Pengajuan pilihan dosen pembimbing",
            body=(
                f"Mahasiswa {locked_student.full_name} ({locked_student.student_number}) {'mengirim ulang' if existing_returned is not None else 'telah mengajukan'} pilihan dosen pembimbing "
                f"untuk penelitian berjudul \"{submission.title}\".\n"
                f"Program Studi: {locked_student.study_program or '-'}\n"
                f"Pembimbing 1: {lec1.full_name}\n"
                f"Pembimbing 2: {lec2.full_name}\n"
                f"Tanggal pengajuan pilihan: {requested_at_value.strftime('%Y-%m-%d %H:%M:%S')}\n"
                f"ID pengajuan: {submission.id}; ID pilihan pembimbing: {req.id}\n"
                f"Status: Menunggu persetujuan judul / proses otomatis sistem."
            ),
            event_type=notif_event_type,
            event_key=f"{notif_event_type}:{req.id}",
            recipient_user_ids=kaprodi_ids,
            auto_commit=False,
        )

    # Jika judul sudah DITERIMA, otomatis tetapkan pembimbing (tanpa approval manual Kaprodi).
    # Reservasi sudah dipegang atomik pada transaksi ini (first-come, first-served).
    if submission.status == ACCEPTED_SUBMISSION:
        if int(q1.reserved_quota or 0) <= 0 or int(q2.reserved_quota or 0) <= 0:
            _release_reservation(q1, q2)
            db.add(q1); db.add(q2)
            req.status = REQ_NEEDS_FIX
            req.reviewed_at = func.current_timestamp()
            req.reviewed_by_user_id = requested_by_user_id
            req.review_notes = "Ditolak otomatis oleh sistem: reservasi kuota tidak valid. Silakan pilih ulang dosen pembimbing."
            db.add(req)
        elif int(q1.used_quota) + 1 > int(q1.max_quota) or int(q2.used_quota) + 1 > int(q2.max_quota):
            _release_reservation(q1, q2)
            db.add(q1); db.add(q2)
            req.status = REQ_NEEDS_FIX
            req.reviewed_at = func.current_timestamp()
            req.reviewed_by_user_id = requested_by_user_id
            req.review_notes = "Ditolak otomatis oleh sistem: kuota dosen sudah penuh. Silakan pilih dosen pengganti yang tersedia."
            db.add(req)
            if locked_student.user_id:
                create_event_notification(
                    db,
                    sender_user_id=requested_by_user_id,
                    title="Pilihan dosen pembimbing perlu diganti (kuota penuh)",
                    body=(
                        f"Pilihan dosen pembimbing untuk judul \"{submission.title}\" tidak dapat ditetapkan karena kuota penuh.\n"
                        f"Pilihan Anda tidak diganti otomatis. Silakan pilih dosen pengganti yang masih tersedia."
                    ),
                    event_type="supervisor_selection_returned",
                    event_key=f"supervisor_selection_auto_returned:{req.id}",
                    recipient_user_ids=[int(locked_student.user_id)],
                    auto_commit=False,
                )
        else:
            q1.reserved_quota = int(q1.reserved_quota) - 1
            q2.reserved_quota = int(q2.reserved_quota) - 1
            q1.used_quota = int(q1.used_quota) + 1
            q2.used_quota = int(q2.used_quota) + 1
            db.add(q1); db.add(q2)
            assignment = SupervisorAssignment(
                submission_id=submission.id,
                supervisor_1_id=req.supervisor_1_id,
                supervisor_2_id=req.supervisor_2_id,
                assigned_by_user_id=requested_by_user_id,
                assigned_at=func.current_timestamp(),
            )
            db.add(assignment)
            req.status = REQ_APPROVED
            req.reviewed_at = func.current_timestamp()
            req.reviewed_by_user_id = requested_by_user_id
            req.review_notes = "Ditetapkan otomatis oleh sistem berdasarkan ketersediaan kuota (first-come, first-served)."
            db.add(req)
            submission.status = ASSIGNED_SUBMISSION
            db.add(submission)
            if locked_student.user_id:
                create_event_notification(
                    db,
                    sender_user_id=requested_by_user_id,
                    title="Dosen pembimbing ditetapkan otomatis",
                    body=(
                        f"Pilihan dosen pembimbing Anda untuk judul \"{submission.title}\" diterima otomatis oleh sistem karena kuota tersedia.\n"
                        f"Pembimbing 1: {lec1.full_name}\n"
                        f"Pembimbing 2: {lec2.full_name}\n"
                        f"Status: Ditetapkan otomatis (first-come, first-served)."
                    ),
                    event_type="supervisor_selection_approved",
                    event_key=f"supervisor_selection_auto_approved:{req.id}",
                    recipient_user_ids=[int(locked_student.user_id)],
                    auto_commit=False,
                )

    db.commit()
    return req, notif_result


def get_latest_selection_for_student(db: Session, *, student_id: int) -> SupervisorSelectionRequest | None:
    return db.execute(
        select(SupervisorSelectionRequest)
        .where(SupervisorSelectionRequest.student_id == student_id)
        .order_by(SupervisorSelectionRequest.requested_at.desc(), SupervisorSelectionRequest.id.desc())
    ).scalars().first()


def list_selection_requests(db: Session, *, status: str | None = None) -> list[dict]:
    reqs = db.execute(
        select(SupervisorSelectionRequest).order_by(SupervisorSelectionRequest.requested_at.desc(), SupervisorSelectionRequest.id.desc())
    ).scalars().all()
    if status:
        reqs = [r for r in reqs if r.status == status]
    result = []
    for r in reqs:
        student = db.get(Student, r.student_id)
        sub = db.get(ThesisSubmission, r.submission_id)
        lec1 = db.get(Lecturer, r.supervisor_1_id)
        lec2 = db.get(Lecturer, r.supervisor_2_id)
        q1 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == r.supervisor_1_id)).scalar_one_or_none()
        q2 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == r.supervisor_2_id)).scalar_one_or_none()
        result.append({
            "request": r, "student": student, "submission": sub, "supervisor_1": lec1, "supervisor_2": lec2,
            "quota_1": q1, "quota_2": q2,
        })
    return result


def get_selection_request_detail(db: Session, request_id: int) -> dict | None:
    r = db.get(SupervisorSelectionRequest, request_id)
    if r is None:
        return None
    student = db.get(Student, r.student_id)
    sub = db.get(ThesisSubmission, r.submission_id)
    lec1 = db.get(Lecturer, r.supervisor_1_id)
    lec2 = db.get(Lecturer, r.supervisor_2_id)
    q1 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == r.supervisor_1_id)).scalar_one_or_none()
    q2 = db.execute(select(LecturerQuota).where(LecturerQuota.lecturer_id == r.supervisor_2_id)).scalar_one_or_none()
    assignment = db.execute(select(SupervisorAssignment).where(SupervisorAssignment.submission_id == r.submission_id)).scalar_one_or_none()
    return {"request": r, "student": student, "submission": sub, "supervisor_1": lec1, "supervisor_2": lec2, "quota_1": q1, "quota_2": q2, "assignment": assignment}


def _release_reservation(q1: LecturerQuota, q2: LecturerQuota) -> None:
    if int(q1.reserved_quota or 0) <= 0 or int(q2.reserved_quota or 0) <= 0:
        # still clamp safely
        pass
    q1.reserved_quota = max(int(q1.reserved_quota or 0) - 1, 0)
    q2.reserved_quota = max(int(q2.reserved_quota or 0) - 1, 0)



def _auto_assign_locked_request(
    db: Session,
    *,
    req: SupervisorSelectionRequest,
    submission: ThesisSubmission,
    student: Student,
    q1: LecturerQuota,
    lec1: Lecturer,
    q2: LecturerQuota,
    lec2: Lecturer,
    actor_user_id: int,
) -> SupervisorAssignment:
    # Asumsi: rows sudah di-lock & tervalidasi, reservasi milik request ini ada.
    if int(q1.reserved_quota or 0) <= 0 or int(q2.reserved_quota or 0) <= 0:
        raise SupervisorSelectionError("Reservasi kuota tidak valid. Silakan ajukan ulang pilihan.", status_code=409)
    if int(q1.used_quota) + 1 > int(q1.max_quota) or int(q2.used_quota) + 1 > int(q2.max_quota):
        raise SupervisorSelectionError("Kuota dosen sudah penuh. Penetapan tidak dapat diproses.", status_code=409)

    q1.reserved_quota = int(q1.reserved_quota) - 1
    q2.reserved_quota = int(q2.reserved_quota) - 1
    q1.used_quota = int(q1.used_quota) + 1
    q2.used_quota = int(q2.used_quota) + 1
    db.add(q1); db.add(q2)

    assignment = SupervisorAssignment(
        submission_id=submission.id,
        supervisor_1_id=req.supervisor_1_id,
        supervisor_2_id=req.supervisor_2_id,
        assigned_by_user_id=actor_user_id,
        assigned_at=func.current_timestamp(),
    )
    db.add(assignment)
    db.flush()

    req.status = REQ_APPROVED
    req.reviewed_at = func.current_timestamp()
    req.reviewed_by_user_id = actor_user_id
    req.review_notes = "Ditetapkan otomatis oleh sistem berdasarkan ketersediaan kuota (first-come, first-served)."
    db.add(req)

    submission.status = ASSIGNED_SUBMISSION
    db.add(submission)

    if student.user_id:
        create_event_notification(
            db,
            sender_user_id=actor_user_id,
            title="Dosen pembimbing ditetapkan otomatis",
            body=(
                f"Pilihan dosen pembimbing Anda untuk judul \"{submission.title}\" diterima otomatis oleh sistem karena kuota tersedia.\n"
                f"Pembimbing 1: {lec1.full_name}\n"
                f"Pembimbing 2: {lec2.full_name}\n"
                f"Status: Ditetapkan otomatis (first-come, first-served)."
            ),
            event_type="supervisor_selection_approved",
            event_key=f"supervisor_selection_auto_approved:{req.id}",
            recipient_user_ids=[int(student.user_id)],
            auto_commit=False,
        )
    return assignment


def auto_process_pending_selection_for_submission(
    db: Session,
    *,
    submission: ThesisSubmission,
    reviewer_user_id: int,
) -> dict:
    # Dipanggil saat Kaprodi menyetujui judul. TANPA commit (bagian dari transaksi pemanggil).
    req = db.execute(
        select(SupervisorSelectionRequest)
        .where(SupervisorSelectionRequest.submission_id == submission.id, SupervisorSelectionRequest.status == REQ_PENDING)
        .order_by(SupervisorSelectionRequest.requested_at.desc(), SupervisorSelectionRequest.id.desc())
        .with_for_update()
    ).scalars().first()
    if req is None:
        return {"status": "no_selection"}

    student = db.execute(select(Student).where(Student.id == req.student_id).with_for_update()).scalar_one_or_none()
    if student is None:
        raise SupervisorSelectionError("Data mahasiswa tidak ditemukan.", status_code=404)

    (q1, lec1), (q2, lec2) = _lock_quota_rows(db, req.supervisor_1_id, req.supervisor_2_id)

    reasons = []
    if not bool(lec1.is_active):
        reasons.append(f"Dosen pembimbing 1 ({lec1.full_name}) tidak aktif")
    if not bool(lec2.is_active):
        reasons.append(f"Dosen pembimbing 2 ({lec2.full_name}) tidak aktif")
    if int(q1.reserved_quota or 0) <= 0 or int(q2.reserved_quota or 0) <= 0:
        reasons.append("Reservasi kuota tidak valid")
    if int(q1.used_quota) + 1 > int(q1.max_quota):
        reasons.append(f"Kuota Dosen pembimbing 1 ({lec1.full_name}) sudah penuh")
    if int(q2.used_quota) + 1 > int(q2.max_quota):
        reasons.append(f"Kuota Dosen pembimbing 2 ({lec2.full_name}) sudah penuh")

    if reasons:
        _release_reservation(q1, q2)
        db.add(q1); db.add(q2)
        req.status = REQ_NEEDS_FIX
        req.reviewed_at = func.current_timestamp()
        req.reviewed_by_user_id = reviewer_user_id
        reason_text = "; ".join(reasons)
        req.review_notes = f"Ditolak otomatis oleh sistem: {reason_text}. Silakan pilih dosen pengganti yang masih tersedia."
        db.add(req)
        # judul tetap diterima agar mahasiswa bisa memilih ulang
        submission.status = ACCEPTED_SUBMISSION
        db.add(submission)
        if student.user_id:
            create_event_notification(
                db,
                sender_user_id=reviewer_user_id,
                title="Pilihan dosen pembimbing ditolak otomatis (kuota tidak tersedia)",
                body=(
                    f"Judul \"{submission.title}\" telah disetujui Kaprodi, namun pilihan dosen pembimbing tidak dapat ditetapkan otomatis.\n"
                    f"Alasan: {reason_text}.\n"
                    f"Pilihan Anda tidak diganti otomatis. Silakan pilih dosen pengganti yang masih tersedia melalui sistem."
                ),
                event_type="supervisor_selection_returned",
                event_key=f"supervisor_selection_auto_returned:{req.id}",
                recipient_user_ids=[int(student.user_id)],
                auto_commit=False,
            )
        return {"status": "needs_fix", "reasons": reasons, "request_id": req.id}

    _auto_assign_locked_request(db, req=req, submission=submission, student=student, q1=q1, lec1=lec1, q2=q2, lec2=lec2, actor_user_id=reviewer_user_id)
    return {"status": "assigned", "request_id": req.id, "assignment_submission_id": submission.id}

def approve_selection_request(db: Session, *, request_id: int, reviewer_user_id: int) -> dict:
    try:
        req = db.execute(
            select(SupervisorSelectionRequest).where(SupervisorSelectionRequest.id == request_id).with_for_update()
        ).scalar_one_or_none()
        if req is None:
            raise SupervisorSelectionError("Permintaan pilihan pembimbing tidak ditemukan.", status_code=404)
        if req.status != REQ_PENDING:
            raise SupervisorSelectionError("Permintaan pilihan pembimbing ini sudah diproses.")
        if req.supervisor_1_id == req.supervisor_2_id:
            raise SupervisorSelectionError("Pembimbing 1 dan Pembimbing 2 harus berbeda.")

        submission = db.execute(select(ThesisSubmission).where(ThesisSubmission.id == req.submission_id).with_for_update()).scalar_one_or_none()
        student = db.execute(select(Student).where(Student.id == req.student_id).with_for_update()).scalar_one_or_none()
        if submission is None or student is None:
            raise SupervisorSelectionError("Data pengajuan/mahasiswa tidak ditemukan.", status_code=404)
        if submission.status != ACCEPTED_SUBMISSION:
            raise SupervisorSelectionError("Pengajuan judul harus berstatus diterima sebelum pilihan pembimbing disetujui.")

        existing_assignment = db.execute(select(SupervisorAssignment).where(SupervisorAssignment.submission_id == submission.id).with_for_update()).scalar_one_or_none()
        if existing_assignment is not None:
            raise SupervisorSelectionError("Pembimbing sudah ditetapkan untuk pengajuan ini.")

        (q1, lec1), (q2, lec2) = _lock_quota_rows(db, req.supervisor_1_id, req.supervisor_2_id)
        if not bool(lec1.is_active) or not bool(lec2.is_active):
            raise SupervisorSelectionError("Salah satu dosen tidak aktif.")
        # reservation must exist (was reserved at submit). Convert reserved -> used.
        if int(q1.reserved_quota or 0) <= 0 or int(q2.reserved_quota or 0) <= 0:
            raise SupervisorSelectionError("Reservasi kuota tidak valid. Minta mahasiswa mengajukan ulang pilihan.")
        if int(q1.used_quota) + 1 > int(q1.max_quota) or int(q2.used_quota) + 1 > int(q2.max_quota):
            raise SupervisorSelectionError("Kuota dosen sudah penuh. Penetapan tidak dapat diproses.")

        # convert reservation to final used
        q1.reserved_quota = int(q1.reserved_quota) - 1
        q2.reserved_quota = int(q2.reserved_quota) - 1
        q1.used_quota = int(q1.used_quota) + 1
        q2.used_quota = int(q2.used_quota) + 1
        db.add(q1); db.add(q2)

        assignment = SupervisorAssignment(
            submission_id=submission.id,
            supervisor_1_id=req.supervisor_1_id,
            supervisor_2_id=req.supervisor_2_id,
            assigned_by_user_id=student.user_id,  # akun mahasiswa yang mengirim pilihan (pemilik)
            assigned_at=func.current_timestamp(),
        )
        db.add(assignment)
        db.flush()

        req.status = REQ_APPROVED
        req.reviewed_at = func.current_timestamp()
        req.reviewed_by_user_id = reviewer_user_id
        db.add(req)

        # mark submission as assigned (final). Do not overwrite title-review notes/semantics except status.
        submission.status = ASSIGNED_SUBMISSION
        db.add(submission)

        notif_result = None
        if student.user_id:
            notif_result = create_event_notification(
                db,
                sender_user_id=reviewer_user_id,
                title="Pilihan dosen pembimbing disetujui",
                body=(
                    f"Pilihan dosen pembimbing Anda untuk judul \"{submission.title}\" telah disetujui Kaprodi.\n"
                    f"Pembimbing 1: {lec1.full_name}\n"
                    f"Pembimbing 2: {lec2.full_name}\n"
                    f"Status: Ditetapkan. Pembimbing final telah ditetapkan oleh Kaprodi."
                ),
                event_type="supervisor_selection_approved",
                event_key=f"supervisor_selection_approved:{req.id}",
                recipient_user_ids=[int(student.user_id)],
                auto_commit=False,
            )

        db.commit()
        db.refresh(req)
        if notif_result and notif_result.get("recipient_user_ids"):
            from app.core.notification_realtime import publish_notification_new
            publish_notification_new(notif_result["recipient_user_ids"], notification_id=notif_result.get("id"), event_type=notif_result.get("event_type"))
        return {"request": req, "assignment": assignment}
    except SupervisorSelectionError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def return_selection_request(db: Session, *, request_id: int, reviewer_user_id: int, notes: str) -> SupervisorSelectionRequest:
    notes = (notes or "").strip()
    if not notes:
        raise SupervisorSelectionError("Alasan pengembalian wajib diisi.", status_code=422)
    try:
        req = db.execute(
            select(SupervisorSelectionRequest).where(SupervisorSelectionRequest.id == request_id).with_for_update()
        ).scalar_one_or_none()
        if req is None:
            raise SupervisorSelectionError("Permintaan pilihan pembimbing tidak ditemukan.", status_code=404)
        if req.status != REQ_PENDING:
            raise SupervisorSelectionError("Permintaan pilihan pembimbing ini sudah diproses.")

        submission = db.execute(select(ThesisSubmission).where(ThesisSubmission.id == req.submission_id).with_for_update()).scalar_one_or_none()
        student = db.execute(select(Student).where(Student.id == req.student_id).with_for_update()).scalar_one_or_none()
        if submission is None or student is None:
            raise SupervisorSelectionError("Data pengajuan/mahasiswa tidak ditemukan.", status_code=404)

        (q1, lec1), (q2, lec2) = _lock_quota_rows(db, req.supervisor_1_id, req.supervisor_2_id)
        _release_reservation(q1, q2)
        db.add(q1); db.add(q2)

        req.status = REQ_NEEDS_FIX
        req.reviewed_at = func.current_timestamp()
        req.reviewed_by_user_id = reviewer_user_id
        req.review_notes = notes
        db.add(req)

        notif_result = None
        if student.user_id:
            notif_result = create_event_notification(
                db,
                sender_user_id=reviewer_user_id,
                title="Pilihan dosen pembimbing perlu diperbaiki",
                body=(
                    f"Pilihan dosen pembimbing Anda untuk judul \"{submission.title}\" perlu diperbaiki.\n"
                    f"Catatan Kaprodi: {notes}\n"
                    f"Silakan ajukan ulang pilihan dosen pembimbing melalui sistem."
                ),
                event_type="supervisor_selection_returned",
                event_key=f"supervisor_selection_returned:{req.id}",
                recipient_user_ids=[int(student.user_id)],
                auto_commit=False,
            )

        db.commit()
        db.refresh(req)
        if notif_result and notif_result.get("recipient_user_ids"):
            from app.core.notification_realtime import publish_notification_new
            publish_notification_new(notif_result["recipient_user_ids"], notification_id=notif_result.get("id"), event_type=notif_result.get("event_type"))
        return req
    except SupervisorSelectionError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
