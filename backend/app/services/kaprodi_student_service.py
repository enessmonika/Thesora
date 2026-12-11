"""Pengelolaan identitas mahasiswa Kaprodi (tanpa hard delete)."""

from __future__ import annotations

from sqlalchemy import bindparam, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.academic_card_image import AcademicCardImage
from app.models.notification import Notification
from app.models.notification_recipient import NotificationRecipient
from app.models.student import Student
from app.models.supervisor_assignment import SupervisorAssignment
from app.models.thesis_submission import ThesisSubmission
from app.models.user import User
from app.schemas.kaprodi_student import KaprodiStudentCreate, KaprodiStudentUpdate
from app.services.student_profile_compat import get_students_columns


class KaprodiStudentError(Exception):
    def __init__(self, detail: str, *, status_code: int = 400) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _extra_columns(db: Session) -> set[str]:
    """Return only verified optional identity columns; never invent schema."""

    if not hasattr(db, "get_bind"):
        return set()
    return get_students_columns(db, allowed_columns={"faculty", "cohort_year"})


def _normalize_required(value: str) -> str:
    normalized = value.strip()
    if not normalized:
        raise KaprodiStudentError("Field tidak boleh kosong.", status_code=422)
    return normalized


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


def _submission_payload(db: Session, students: list[Student]) -> dict[int, dict]:
    if not students:
        return {}
    student_ids = [s.id for s in students]
    submissions = db.execute(select(ThesisSubmission).where(ThesisSubmission.student_id.in_(student_ids))).scalars().all()
    by_student: dict[int, ThesisSubmission] = {}
    for submission in submissions:
        current = by_student.get(submission.student_id)
        if current is None:
            by_student[submission.student_id] = submission
            continue
        # Penetapan existing didahulukan, lalu pending, lalu pengajuan terbaru.
        if current.status != "ditetapkan" and submission.status == "ditetapkan":
            by_student[submission.student_id] = submission
        elif current.status != "ditetapkan" and submission.submitted_at > current.submitted_at:
            by_student[submission.student_id] = submission

    assigned_submission_ids = [s.id for s in by_student.values() if s.status == "ditetapkan"]
    assignments_by_submission: dict[int, SupervisorAssignment] = {}
    if assigned_submission_ids:
        assignments = db.execute(select(SupervisorAssignment).where(SupervisorAssignment.submission_id.in_(assigned_submission_ids))).scalars().all()
        assignments_by_submission = {a.submission_id: a for a in assignments}

    payload: dict[int, dict] = {}
    for student_id, submission in by_student.items():
        assignment = assignments_by_submission.get(submission.id)
        payload[student_id] = {
            "submission_id": submission.id,
            "submission_title": submission.title,
            "submission_status": submission.status,
            "submitted_at": submission.submitted_at,
            "supervisor_1": (
                {"id": assignment.supervisor_1.id, "full_name": assignment.supervisor_1.full_name}
                if assignment and assignment.supervisor_1 else None
            ),
            "supervisor_2": (
                {"id": assignment.supervisor_2.id, "full_name": assignment.supervisor_2.full_name}
                if assignment and assignment.supervisor_2 else None
            ),
            "assigned_at": assignment.assigned_at if assignment else None,
        }
    return payload


def _extra_student_values(db: Session, student_ids: list[int]) -> dict[int, dict]:
    if not student_ids:
        return {}
    available = _extra_columns(db)
    columns = ["id"] + sorted(available)
    if len(columns) == 1:
        return {student_id: {} for student_id in student_ids}
    quoted_columns = ", ".join(columns)  # internal whitelist only
    stmt = text(f"SELECT {quoted_columns} FROM students WHERE id IN :ids").bindparams(bindparam("ids", expanding=True))
    rows = db.execute(stmt, {"ids": student_ids}).mappings().all()
    return {int(row["id"]): dict(row) for row in rows}


def serialize_student(student: Student, *, email: str | None = None, extra: dict | None = None, progress: dict | None = None) -> dict:
    extra = extra or {}
    progress = progress or {}
    return {
        "id": student.id,
        "user_id": student.user_id,
        "student_number": student.student_number,
        "full_name": student.full_name,
        "faculty": extra.get("faculty"),
        "study_program": student.study_program,
        "cohort_year": extra.get("cohort_year"),
        "date_of_birth": student.date_of_birth,
        "email": email,
        "profile_photo_url": (
            f"/api/kaprodi/students/{student.id}/photo"
            if bool(student.profile_photo_path)
            else None
        ),
        **progress,
    }


def list_kaprodi_students(db: Session) -> list[dict]:
    students = db.execute(select(Student).order_by(Student.full_name.asc(), Student.id.asc())).scalars().all()
    if not students:
        return []
    user_ids = [s.user_id for s in students]
    users = {u.id: u for u in db.execute(select(User).where(User.id.in_(user_ids))).scalars().all()}
    extras = _extra_student_values(db, [s.id for s in students])
    progress = _submission_payload(db, students)
    return [serialize_student(s, email=(users.get(s.user_id).email if users.get(s.user_id) else None), extra=extras.get(s.id), progress=progress.get(s.id)) for s in students]


def get_kaprodi_student_or_404(db: Session, student_id: int) -> dict:
    student = db.execute(select(Student).where(Student.id == student_id)).scalar_one_or_none()
    if student is None:
        raise KaprodiStudentError("Mahasiswa tidak ditemukan.", status_code=404)
    user = db.execute(select(User).where(User.id == student.user_id)).scalar_one_or_none()
    extras = _extra_student_values(db, [student.id]).get(student.id, {})
    progress = _submission_payload(db, [student]).get(student.id, {})
    return serialize_student(student, email=user.email if user else None, extra=extras, progress=progress)


def _ensure_nim_available(db: Session, student_number: str, *, exclude_student_id: int | None = None) -> None:
    stmt = select(Student.id).where(Student.student_number == student_number)
    if exclude_student_id is not None:
        stmt = stmt.where(Student.id != exclude_student_id)
    if db.execute(stmt).scalar_one_or_none() is not None:
        raise KaprodiStudentError("NIM sudah terdaftar.", status_code=409)


def _ensure_email_available(db: Session, email: str, *, exclude_user_id: int | None = None) -> None:
    stmt = select(User.id).where(User.email == email)
    if exclude_user_id is not None:
        stmt = stmt.where(User.id != exclude_user_id)
    if db.execute(stmt).scalar_one_or_none() is not None:
        raise KaprodiStudentError("Email sudah digunakan.", status_code=409)


def _update_optional_columns(db: Session, student_id: int, *, faculty: str | None, cohort_year: int | None) -> None:
    available = _extra_columns(db)
    normalized_faculty = _normalize_optional(faculty)
    if normalized_faculty is not None and "faculty" not in available:
        raise KaprodiStudentError("Kolom students.faculty belum tersedia; migration perlu disetujui.", status_code=409)
    if cohort_year is not None and "cohort_year" not in available:
        raise KaprodiStudentError("Kolom students.cohort_year belum tersedia; migration perlu disetujui.", status_code=409)

    # Clearing a field is safe only when the column exists.
    if "faculty" in available:
        db.execute(text("UPDATE students SET faculty = :faculty WHERE id = :student_id"), {"faculty": normalized_faculty, "student_id": student_id})
    elif faculty not in (None, ""):
        raise KaprodiStudentError("Kolom students.faculty belum tersedia; migration perlu disetujui.", status_code=409)
    if "cohort_year" in available:
        db.execute(text("UPDATE students SET cohort_year = :cohort_year WHERE id = :student_id"), {"cohort_year": cohort_year, "student_id": student_id})
    elif cohort_year is not None:
        raise KaprodiStudentError("Kolom students.cohort_year belum tersedia; migration perlu disetujui.", status_code=409)


def create_kaprodi_student(db: Session, payload: KaprodiStudentCreate) -> dict:
    """Create `users` + `students`, linked and atomic, with Argon2id initial password."""

    full_name = _normalize_required(payload.full_name)
    student_number = _normalize_required(payload.student_number)
    email = _normalize_required(payload.email).lower()

    if payload.date_of_birth is None:
        raise KaprodiStudentError("Tanggal lahir wajib diisi.", status_code=422)

    # Kata sandi awal dibuat di backend dari tanggal lahir, format YYYYMMDD.
    # Password hanya di-hash; tidak disimpan plaintext, tidak dikembalikan, tidak di-log.
    initial_password = payload.date_of_birth.strftime("%Y%m%d")

    try:
        _ensure_nim_available(db, student_number)
        _ensure_email_available(db, email)

        user = User(
            name=full_name,
            email=email,
            password_hash=hash_password(initial_password),
            role="mahasiswa",
            is_active=1,
            must_change_password=True,
            nip=None,
        )
        db.add(user)
        db.flush()

        student = Student(
            user_id=user.id,
            student_number=student_number,
            full_name=full_name,
            study_program=_normalize_optional(payload.study_program),
            date_of_birth=payload.date_of_birth,
        )
        db.add(student)
        db.flush()
        _update_optional_columns(
            db,
            student.id,
            faculty=payload.faculty,
            cohort_year=payload.cohort_year,
        )
        db.commit()
        db.refresh(student)
        return get_kaprodi_student_or_404(db, student.id)
    except KaprodiStudentError:
        db.rollback(); raise
    except IntegrityError as exc:
        db.rollback(); raise KaprodiStudentError("NIM, email, atau data mahasiswa sudah digunakan.", status_code=409) from exc
    except Exception:
        db.rollback(); raise


def reset_kaprodi_student_password(db: Session, student_id: int, new_password: str, confirm_password: str) -> None:
    if new_password != confirm_password:
        raise KaprodiStudentError("Konfirmasi kata sandi harus sama.", status_code=422)
    if len(new_password) < 8:
        raise KaprodiStudentError("Kata sandi baru minimal 8 karakter.", status_code=422)
    if not new_password:
        raise KaprodiStudentError("Kata sandi baru wajib diisi.", status_code=422)

    student = db.execute(select(Student).where(Student.id == student_id).with_for_update()).scalar_one_or_none()
    if student is None:
        raise KaprodiStudentError("Mahasiswa tidak ditemukan.", status_code=404)

    try:
        user = db.execute(select(User).where(User.id == student.user_id).with_for_update()).scalar_one_or_none()
        if user is None:
            raise KaprodiStudentError("Akun mahasiswa tidak ditemukan.", status_code=409)
        if user.role != "mahasiswa":
            raise KaprodiStudentError("Relasi akun bukan mahasiswa.", status_code=409)
        user.password_hash = hash_password(new_password)
        user.must_change_password = True
        # No identity, user_id, JWT/session/secret, or existing academic history changes.
        db.commit()
    except KaprodiStudentError:
        db.rollback(); raise
    except Exception:
        db.rollback(); raise


def update_kaprodi_student(db: Session, student_id: int, payload: KaprodiStudentUpdate) -> dict:
    student = db.execute(select(Student).where(Student.id == student_id).with_for_update()).scalar_one_or_none()
    if student is None:
        raise KaprodiStudentError("Mahasiswa tidak ditemukan.", status_code=404)

    full_name = _normalize_required(payload.full_name)
    student_number = _normalize_required(payload.student_number)
    email = _normalize_required(payload.email).lower()
    original_user_id = student.user_id

    try:
        _ensure_nim_available(db, student_number, exclude_student_id=student.id)
        _ensure_email_available(db, email, exclude_user_id=original_user_id)
        user = db.execute(select(User).where(User.id == original_user_id).with_for_update()).scalar_one_or_none()
        if user is None:
            raise KaprodiStudentError("Akun mahasiswa tidak ditemukan.", status_code=409)
        if user.role != "mahasiswa":
            raise KaprodiStudentError("Relasi akun bukan mahasiswa.", status_code=409)

        student.student_number = student_number
        student.full_name = full_name
        student.study_program = _normalize_optional(payload.study_program)
        student.date_of_birth = payload.date_of_birth
        user.email = email
        user.name = full_name  # keep account display name consistent; user_id unchanged
        # Password, role, is_active, must_change_password, nip are intentionally untouched.
        db.flush()
        _update_optional_columns(db, student.id, faculty=payload.faculty, cohort_year=payload.cohort_year)
        db.commit(); db.refresh(student)
        return get_kaprodi_student_or_404(db, student.id)
    except KaprodiStudentError:
        db.rollback(); raise
    except IntegrityError as exc:
        db.rollback(); raise KaprodiStudentError("NIM, email, atau data mahasiswa sudah digunakan.", status_code=409) from exc
    except Exception:
        db.rollback(); raise


from pathlib import Path


def _safe_remove_profile_photo(photo_path: str | None) -> None:
    if not photo_path:
        return
    try:
        # Path disimpan relatif (mis. storage/profile_photos/..). Hapus hanya di dalam storage.
        base = Path(__file__).resolve().parents[2]  # backend/
        candidate = (base / photo_path).resolve()
        storage_root = (base / 'storage' / 'profile_photos').resolve()
        if storage_root in candidate.parents and candidate.is_file():
            candidate.unlink()
    except Exception:
        # Jangan gagalkan response utama jika cleanup file gagal; data DB sudah diputuskan aman.
        pass


def delete_kaprodi_student(db: Session, student_id: int) -> dict:
    """Hapus satu mahasiswa berdasarkan ID hanya jika aman (tanpa riwayat akademik/relasi penting).

    - Tidak menghapus jika ada thesis_submissions (riwayat pengajuan/akademik).
    - Tidak menghapus jika user punya notification_recipients / notifications terkirim / academic_card_images.
    - Tidak menyentuh data mahasiswa lain / Kaprodi / dosen.
    - Transaksi + rollback.
    """
    student = db.execute(select(Student).where(Student.id == student_id).with_for_update()).scalar_one_or_none()
    if student is None:
        raise KaprodiStudentError("Mahasiswa tidak ditemukan.", status_code=404)

    user = db.execute(select(User).where(User.id == student.user_id).with_for_update()).scalar_one_or_none()
    if user is None:
        raise KaprodiStudentError("Akun mahasiswa tidak ditemukan.", status_code=409)
    if user.role != "mahasiswa":
        raise KaprodiStudentError("Akun terkait bukan mahasiswa. Penghapusan dibatalkan.", status_code=409)

    # Cek relasi akademik / riwayat yang harus dipertahankan.
    submission_count = db.execute(
        select(func.count()).select_from(ThesisSubmission).where(ThesisSubmission.student_id == student.id)
    ).scalar_one()
    if int(submission_count or 0) > 0:
        raise KaprodiStudentError(
            "Mahasiswa tidak dapat dihapus karena memiliki riwayat pengajuan tugas akhir. Data akademik harus dipertahankan.",
            status_code=409,
        )

    # Cek FK lain ke user yang akan menghalangi delete fisik atau menandakan riwayat.
    recipient_count = db.execute(
        select(func.count()).select_from(NotificationRecipient).where(NotificationRecipient.recipient_user_id == user.id)
    ).scalar_one()
    if int(recipient_count or 0) > 0:
        raise KaprodiStudentError(
            "Mahasiswa tidak dapat dihapus karena memiliki riwayat notifikasi terkait akun. Data tidak dihapus.",
            status_code=409,
        )

    sent_notification_count = db.execute(
        select(func.count()).select_from(Notification).where(Notification.sender_user_id == user.id)
    ).scalar_one()
    if int(sent_notification_count or 0) > 0:
        raise KaprodiStudentError(
            "Mahasiswa tidak dapat dihapus karena akun memiliki riwayat notifikasi. Data tidak dihapus.",
            status_code=409,
        )

    card_count = db.execute(
        select(func.count()).select_from(AcademicCardImage).where(AcademicCardImage.uploaded_by == user.id)
    ).scalar_one()
    if int(card_count or 0) > 0:
        raise KaprodiStudentError(
            "Mahasiswa tidak dapat dihapus karena memiliki data kartu akademik terkait akun. Data tidak dihapus.",
            status_code=409,
        )

    payload = {
        "id": int(student.id),
        "user_id": int(user.id),
        "student_number": student.student_number,
        "full_name": student.full_name,
    }
    photo_path = getattr(student, "profile_photo_path", None)

    try:
        # Hapus student dulu (FK students.user_id -> users RESTRICT).
        db.delete(student)
        db.flush()
        db.delete(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise KaprodiStudentError(
            "Mahasiswa tidak dapat dihapus karena masih terhubung dengan data lain. Data tidak dihapus.",
            status_code=409,
        )
    except KaprodiStudentError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    _safe_remove_profile_photo(photo_path)
    return payload
