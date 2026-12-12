"""Service pengajuan judul skripsi."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.student import Student
from app.models.thesis_submission import ThesisSubmission
from app.schemas.thesis_submission import ThesisSubmissionCreate
from app.services.notification_service import create_event_notification, get_active_kaprodi_user_ids
from app.services.supervisor_assignment_service import ACTIVE_SUBMISSION_STATUSES

INITIAL_SUBMISSION_STATUS = "menunggu_peninjauan"
MAX_RESEARCH_DESCRIPTION_BYTES = 60_000


class ThesisSubmissionValidationError(ValueError):
    """Error validasi pengajuan yang aman ditampilkan ke pengguna."""


class ThesisSubmissionConflictError(Exception):
    """Konflik bisnis pengajuan yang aman ditampilkan ke pengguna."""


def build_research_description(payload: ThesisSubmissionCreate) -> str:
    """Gabungkan field penelitian menjadi satu teks berlabel."""
    sections = [
        ("Latar Belakang Penelitian", payload.research_background.strip()),
        ("Rumusan Masalah", payload.research_problem.strip()),
    ]
    if payload.research_objectives and payload.research_objectives.strip():
        sections.append(("Tujuan Penelitian", payload.research_objectives.strip()))
    if payload.research_method and payload.research_method.strip():
        sections.append(("Metode Penelitian", payload.research_method.strip()))
    return "\n\n".join(f"{label}:\n{value}" for label, value in sections)


def create_submission(
    db: Session,
    student: Student,
    payload: ThesisSubmissionCreate,
) -> ThesisSubmission:
    """Simpan pengajuan baru milik mahasiswa yang sedang login.

    Sebelum insert, baris mahasiswa dikunci dengan ``FOR UPDATE``. Kunci ini
    sama dengan pola yang dipakai service penetapan pembimbing, sehingga
    pembuatan pengajuan dan penetapan untuk mahasiswa yang sama saling
    menunggu, bukan saling menimpa.
    """
    research_description = build_research_description(payload)
    if len(research_description.encode("utf-8")) > MAX_RESEARCH_DESCRIPTION_BYTES:
        raise ThesisSubmissionValidationError("Informasi penelitian terlalu panjang.")

    # Dependency autentikasi sudah menjalankan SELECT biasa untuk User dan
    # relasi Student. Akhiri transaksi tersebut sebelum locking agar read view
    # terbentuk setelah kunci mahasiswa diperoleh, bukan sebelum permintaan
    # konkuren lain melakukan commit.
    student_id = student.id
    db.rollback()

    try:
        locked_student = db.execute(
            select(Student)
            .where(Student.id == student_id)
            .with_for_update()
        ).scalar_one_or_none()
        if locked_student is None:
            raise ThesisSubmissionValidationError("Profil mahasiswa tidak ditemukan.")

        active_submission_ids = db.execute(
            select(ThesisSubmission.id)
            .where(
                ThesisSubmission.student_id == locked_student.id,
                ThesisSubmission.status.in_(ACTIVE_SUBMISSION_STATUSES),
            )
            .order_by(ThesisSubmission.id)
        ).scalars().all()

        if active_submission_ids:
            raise ThesisSubmissionConflictError(
                "Mahasiswa sudah memiliki pengajuan aktif."
            )

        submission = ThesisSubmission(
            student_id=locked_student.id,
            title=payload.title,
            research_description=research_description,
            status=INITIAL_SUBMISSION_STATUS,
        )

        db.add(submission)
        db.flush()  # dapatkan submission.id untuk event_key notifikasi

        # Notifikasi otomatis ke Kaprodi aktif (event-driven, idempotent, transaksi sama).
        kaprodi_user_ids = get_active_kaprodi_user_ids(db)
        notif_result = None
        if kaprodi_user_ids:
            notif_result = create_event_notification(
                db,
                sender_user_id=locked_student.user_id,
                title="Pengajuan judul skripsi baru",
                body=(
                    f"Mahasiswa {locked_student.full_name} (NIM {locked_student.student_number}) "
                    f"mengajukan judul skripsi:\n"
                    f"\"{submission.title}\"\n"
                    f"Waktu pengajuan: {submission.submitted_at.strftime('%d-%m-%Y %H:%M') if submission.submitted_at else 'saat pengajuan diproses'}."
                ),
                event_type="submission_created",
                event_key=f"submission_created:{submission.id}",
                recipient_user_ids=kaprodi_user_ids,
                auto_commit=False,
            )

        db.commit()
        db.refresh(submission)
        if notif_result and notif_result.get("recipient_user_ids"):
            from app.core.notification_realtime import publish_notification_new
            publish_notification_new(notif_result["recipient_user_ids"], notification_id=notif_result.get("id"), event_type=notif_result.get("event_type"))
        return submission
    except (ThesisSubmissionConflictError, ThesisSubmissionValidationError):
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
