"""Service penetapan dua dosen pembimbing secara atomik."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota
from app.models.student import Student
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.thesis_submission import ThesisSubmission
from app.services.notification_service import create_event_notification

PENDING_STATUS = "menunggu_peninjauan"
ACCEPTED_STATUS = "diterima"
ASSIGNED_STATUS = "ditetapkan"
REJECTED_STATUS = "ditolak"
# Status pengajuan yang masih "aktif" untuk mahasiswa (mencegah penetapan ganda
# pada pengajuan lain). Termasuk diterima (menunggu penetapan pembimbing).
ACTIVE_SUBMISSION_STATUSES = (PENDING_STATUS, ACCEPTED_STATUS, ASSIGNED_STATUS)

MYSQL_DUPLICATE_ENTRY = 1062
MYSQL_LOCK_WAIT_TIMEOUT = 1205
MYSQL_DEADLOCK = 1213


class SupervisorAssignmentError(Exception):
    """Error bisnis penetapan yang aman ditampilkan kepada pengguna."""

    def __init__(self, detail: str, *, status_code: int = 409) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class SupervisorAssignmentResult:
    """Data hasil penetapan yang sudah siap dipetakan ke response API."""

    submission_id: int
    status: str
    student_number: str
    student_full_name: str
    study_program: str | None
    supervisor_1_id: int
    supervisor_1_full_name: str
    supervisor_2_id: int
    supervisor_2_full_name: str
    assigned_by_user_id: int
    assigned_at: datetime


def _mysql_error_code(exc: DBAPIError) -> int | None:
    """Ambil kode error MariaDB/MySQL dari exception DBAPI tanpa membocorkan detail."""
    orig = getattr(exc, "orig", None)
    args = getattr(orig, "args", None)
    if not args:
        return None
    code = args[0]
    return code if isinstance(code, int) else None


def assign_supervisors(
    db: Session,
    *,
    submission_id: int,
    supervisor_1_id: int,
    supervisor_2_id: int,
    assigned_by_user_id: int,
) -> SupervisorAssignmentResult:
    """Tetapkan dua dosen pembimbing dalam satu transaksi InnoDB.

    Seluruh validasi, penyimpanan penetapan, penambahan kuota, dan perubahan
    status pengajuan dilakukan sebelum satu kali commit. Kegagalan apa pun
    menyebabkan rollback total.
    """
    if supervisor_1_id == supervisor_2_id:
        raise SupervisorAssignmentError(
            "Pembimbing 1 dan Pembimbing 2 harus berbeda.",
            status_code=422,
        )

    try:
        result = _assign_supervisors_in_transaction(
            db,
            submission_id=submission_id,
            supervisor_1_id=supervisor_1_id,
            supervisor_2_id=supervisor_2_id,
            assigned_by_user_id=assigned_by_user_id,
        )

        # Notifikasi otomatis ke mahasiswa (same transaction, setelah assignment sukses).
        row = db.execute(
            select(Student.user_id, ThesisSubmission.title)
            .join(ThesisSubmission, ThesisSubmission.student_id == Student.id)
            .where(ThesisSubmission.id == submission_id)
        ).one_or_none()
        notif_result = None
        if row and row[0]:
            student_user_id, submission_title = row
            notif_result = create_event_notification(
                db,
                sender_user_id=assigned_by_user_id,
                title="Dosen pembimbing telah ditetapkan",
                body=(
                    f"Pengajuan judul skripsi Anda telah ditetapkan pembimbing oleh Kaprodi.\n"
                    f"Judul: \"{submission_title}\"\n"
                    f"Pembimbing 1: {result.supervisor_1_full_name}\n"
                    f"Pembimbing 2: {result.supervisor_2_full_name}"
                ),
                event_type="supervisor_assigned",
                event_key=f"supervisor_assigned:{submission_id}",
                recipient_user_ids=[int(student_user_id)],
                auto_commit=False,
            )

        db.commit()
        if notif_result and notif_result.get("recipient_user_ids"):
            from app.core.notification_realtime import publish_notification_new
            publish_notification_new(notif_result["recipient_user_ids"], notification_id=notif_result.get("id"), event_type=notif_result.get("event_type"))
        return result
    except SupervisorAssignmentError:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        if _mysql_error_code(exc) == MYSQL_DUPLICATE_ENTRY:
            raise SupervisorAssignmentError(
                "Pengajuan sudah memiliki penetapan pembimbing."
            ) from exc
        raise SupervisorAssignmentError(
            "Penetapan gagal disimpan karena konflik data."
        ) from exc
    except DBAPIError as exc:
        db.rollback()
        if _mysql_error_code(exc) in (MYSQL_DEADLOCK, MYSQL_LOCK_WAIT_TIMEOUT):
            raise SupervisorAssignmentError(
                "Proses penetapan sedang sibuk. Silakan coba lagi.",
                status_code=503,
            ) from exc
        raise
    except Exception:
        db.rollback()
        raise


def _assign_supervisors_in_transaction(
    db: Session,
    *,
    submission_id: int,
    supervisor_1_id: int,
    supervisor_2_id: int,
    assigned_by_user_id: int,
) -> SupervisorAssignmentResult:
    """Jalankan seluruh operasi penetapan tanpa commit di tengah proses."""
    submission = db.execute(
        select(ThesisSubmission)
        .where(ThesisSubmission.id == submission_id)
        .with_for_update()
    ).scalar_one_or_none()

    if submission is None:
        raise SupervisorAssignmentError(
            "Pengajuan tidak ditemukan.",
            status_code=404,
        )

    if submission.status == REJECTED_STATUS:
        raise SupervisorAssignmentError(
            "Pengajuan yang ditolak tidak dapat ditetapkan."
        )
    if submission.status == ASSIGNED_STATUS:
        raise SupervisorAssignmentError(
            "Pengajuan sudah ditetapkan."
        )
    # Penetapan diizinkan hanya setelah pengajuan diterima Kaprodi.
    if submission.status != ACCEPTED_STATUS:
        raise SupervisorAssignmentError(
            "Pengajuan harus diterima Kaprodi sebelum dapat ditetapkan pembimbing."
        )

    # Jalur penetapan final melalui permintaan pilihan mahasiswa + persetujuan Kaprodi.
    from app.models.supervisor_selection_request import SupervisorSelectionRequest
    has_pending_selection = db.execute(
        select(SupervisorSelectionRequest.id)
        .where(SupervisorSelectionRequest.submission_id == submission_id, SupervisorSelectionRequest.status == "menunggu_peninjauan")
    ).scalar_one_or_none()
    if has_pending_selection is not None:
        raise SupervisorAssignmentError(
            "Ada pilihan pembimbing mahasiswa yang menunggu peninjauan. Gunakan persetujuan pilihan Kaprodi."
        )

    # Kunci baris mahasiswa untuk menyerialkan seluruh percobaan penetapan
    # milik mahasiswa yang sama, termasuk pengajuan yang berbeda.
    student = db.execute(
        select(Student)
        .where(Student.id == submission.student_id)
        .with_for_update()
    ).scalar_one_or_none()
    if student is None:
        raise SupervisorAssignmentError(
            "Data mahasiswa pengajuan tidak ditemukan.",
            status_code=500,
        )

    other_active_ids = db.execute(
        select(ThesisSubmission.id)
        .where(
            ThesisSubmission.student_id == submission.student_id,
            ThesisSubmission.id != submission_id,
            ThesisSubmission.status.in_(ACTIVE_SUBMISSION_STATUSES),
        )
        .order_by(ThesisSubmission.id)
        .with_for_update()
    ).scalars().all()

    if other_active_ids:
        raise SupervisorAssignmentError(
            "Mahasiswa masih memiliki pengajuan aktif lain."
        )

    quota_rows = db.execute(
        select(LecturerQuota, Lecturer)
        .join(Lecturer, Lecturer.id == LecturerQuota.lecturer_id)
        .where(
            LecturerQuota.lecturer_id.in_((supervisor_1_id, supervisor_2_id))
        )
        .order_by(LecturerQuota.lecturer_id)
        .with_for_update()
        # Current read harus menimpa instance ORM lama di identity map,
        # sama seperti jalur pemilihan pembimbing.
        .execution_options(populate_existing=True)
    ).all()

    if len(quota_rows) != 2:
        raise SupervisorAssignmentError(
            "Salah satu dosen tidak memiliki data kuota."
        )

    lecturers_by_id: dict[int, Lecturer] = {}
    for quota, lecturer in quota_rows:
        if not bool(lecturer.is_active):
            raise SupervisorAssignmentError(
                "Salah satu dosen tidak aktif."
            )
        # Reservasi aktif juga mengoccupied kapasitas (konsisten dengan jalur
        # pemilihan pembimbing), sehingga tidak boleh dilampaui jalur langsung.
        if int(quota.used_quota or 0) + int(getattr(quota, "reserved_quota", 0) or 0) >= int(quota.max_quota):
            raise SupervisorAssignmentError(
                "Kuota salah satu dosen sudah penuh."
            )
        lecturers_by_id[lecturer.id] = lecturer

    supervisor_1 = lecturers_by_id.get(supervisor_1_id)
    supervisor_2 = lecturers_by_id.get(supervisor_2_id)
    if supervisor_1 is None or supervisor_2 is None:
        raise SupervisorAssignmentError(
            "Salah satu dosen tidak memiliki data kuota."
        )

    assignment = SupervisorAssignment(
        submission_id=submission_id,
        supervisor_1_id=supervisor_1_id,
        supervisor_2_id=supervisor_2_id,
        assigned_by_user_id=assigned_by_user_id,
        assigned_at=func.current_timestamp(),
    )
    db.add(assignment)
    db.flush()

    quota_update = db.execute(
        update(LecturerQuota)
        .where(
            LecturerQuota.lecturer_id.in_((supervisor_1_id, supervisor_2_id))
        )
        .values(used_quota=LecturerQuota.used_quota + 1)
        .execution_options(synchronize_session=False)
    )
    if quota_update.rowcount != 2:
        raise SupervisorAssignmentError(
            "Gagal memperbarui kuota kedua dosen."
        )

    status_update = db.execute(
        update(ThesisSubmission)
        .where(
            ThesisSubmission.id == submission_id,
            ThesisSubmission.status == ACCEPTED_STATUS,
        )
        .values(
            status=ASSIGNED_STATUS,
            reviewed_at=func.current_timestamp(),
            reviewed_by_user_id=assigned_by_user_id,
        )
        .execution_options(synchronize_session=False)
    )
    if status_update.rowcount != 1:
        raise SupervisorAssignmentError(
            "Status pengajuan gagal diperbarui."
        )

    db.refresh(assignment)
    db.refresh(submission)

    return SupervisorAssignmentResult(
        submission_id=submission.id,
        status=submission.status,
        student_number=student.student_number,
        student_full_name=student.full_name,
        study_program=student.study_program,
        supervisor_1_id=supervisor_1.id,
        supervisor_1_full_name=supervisor_1.full_name,
        supervisor_2_id=supervisor_2.id,
        supervisor_2_full_name=supervisor_2.full_name,
        assigned_by_user_id=assignment.assigned_by_user_id
        if assignment.assigned_by_user_id is not None
        else assigned_by_user_id,
        assigned_at=assignment.assigned_at,
    )
