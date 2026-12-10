"""Service bootstrap akun development lokal Thesora.

Digunakan hanya oleh CLI manual. Tidak dipakai oleh startup FastAPI.
Membuat/mengecek akun kaprodi/mahasiswa secara aman dengan hash_password() yang sudah ada.
"""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import hash_password
from app.models.student import Student
from app.models.user import User

ALLOWED_ROLES = {"mahasiswa", "kaprodi"}
ALLOWED_HOSTS = {"127.0.0.1", "localhost"}
ALLOWED_PORT = 3314
ALLOWED_DB_NAME = "thesora_db"
EXPECTED_TARGET_CONFIRMATION = "127.0.0.1:3314/thesora_db"


class DevAccountBootstrapError(ValueError):
    """Error aman untuk bootstrap akun development."""


@dataclass(frozen=True)
class KaprodiAccountInput:
    name: str
    email: str
    nip: str
    password: str
    must_change_password: bool = False


@dataclass(frozen=True)
class MahasiswaAccountInput:
    name: str
    email: str
    nim: str
    password: str
    study_program: str | None = None
    must_change_password: bool = False


@dataclass(frozen=True)
class KaprodiEnsureResult:
    user: User
    created: bool


@dataclass(frozen=True)
class MahasiswaEnsureResult:
    user: User
    student: Student
    created: bool


def normalize_email(email: str) -> str:
    if not isinstance(email, str):
        raise DevAccountBootstrapError("Email tidak valid.")
    normalized = email.strip().lower()
    if not normalized or "@" not in normalized or normalized.startswith("@") or normalized.endswith("@"):
        raise DevAccountBootstrapError("Email tidak valid.")
    return normalized


def normalize_name(name: str) -> str:
    if not isinstance(name, str):
        raise DevAccountBootstrapError("Nama tidak valid.")
    normalized = " ".join(name.strip().split())
    if not normalized:
        raise DevAccountBootstrapError("Nama wajib diisi.")
    if len(normalized) > 150:
        raise DevAccountBootstrapError("Nama terlalu panjang.")
    return normalized


def normalize_nim(nim: str) -> str:
    if not isinstance(nim, str):
        raise DevAccountBootstrapError("NIM tidak valid.")
    normalized = nim.strip()
    if not normalized:
        raise DevAccountBootstrapError("NIM wajib diisi.")
    if len(normalized) > 50:
        raise DevAccountBootstrapError("NIM terlalu panjang.")
    return normalized


def normalize_nip(nip: str) -> str:
    if not isinstance(nip, str):
        raise DevAccountBootstrapError("NIP tidak valid.")
    normalized = nip.strip()
    if not normalized:
        raise DevAccountBootstrapError("NIP wajib diisi.")
    if len(normalized) > 50:
        raise DevAccountBootstrapError("NIP terlalu panjang.")
    return normalized


def normalize_study_program(study_program: str | None) -> str | None:
    if study_program is None:
        return None
    if not isinstance(study_program, str):
        raise DevAccountBootstrapError("Program studi tidak valid.")
    normalized = " ".join(study_program.strip().split())
    if not normalized:
        return None
    if len(normalized) > 150:
        raise DevAccountBootstrapError("Program studi terlalu panjang.")
    return normalized


def validate_password(password: str) -> str:
    if not isinstance(password, str) or not password:
        raise DevAccountBootstrapError("Password wajib diisi.")
    if len(password) < 8:
        raise DevAccountBootstrapError("Password minimal 8 karakter.")
    return password


def validate_role(role: str) -> str:
    if role not in ALLOWED_ROLES:
        raise DevAccountBootstrapError("Role tidak diizinkan.")
    return role


def validate_target_settings(settings: Settings, confirm_target: str) -> None:
    """Tolak target non-development. Tidak melakukan koneksi DB."""
    if confirm_target != EXPECTED_TARGET_CONFIRMATION:
        raise DevAccountBootstrapError(
            "Konfirmasi target tidak cocok. Gunakan target development lokal yang eksplisit."
        )

    host = (settings.db_host or "").strip().lower()
    port = int(settings.db_port)
    db_name = (settings.db_name or "").strip()

    if host not in ALLOWED_HOSTS or port != ALLOWED_PORT or db_name != ALLOWED_DB_NAME:
        raise DevAccountBootstrapError(
            "Target database tidak diizinkan. Hanya 127.0.0.1:3314/thesora_db yang boleh digunakan."
        )


def verify_runtime_target(db: Session) -> None:
    """Verifikasi identitas DB runtime sebelum operasi tulis (read-only)."""
    db_name = db.execute(text("SELECT DATABASE()")).scalar()
    port_value = db.execute(text("SELECT @@port")).scalar()

    normalized_name = str(db_name).strip() if db_name is not None else ""
    try:
        normalized_port = int(port_value)
    except (TypeError, ValueError):
        normalized_port = -1

    if normalized_name != ALLOWED_DB_NAME or normalized_port != ALLOWED_PORT:
        raise DevAccountBootstrapError(
            "Identitas database runtime tidak cocok dengan target development lokal yang diizinkan."
        )


def _get_user_by_email(db: Session, email: str) -> User | None:
    return db.execute(select(User).where(User.email == email)).scalar_one_or_none()


def _get_user_by_nip(db: Session, nip: str) -> User | None:
    return db.execute(select(User).where(User.nip == nip)).scalar_one_or_none()


def _get_student_by_nim(db: Session, nim: str) -> Student | None:
    return db.execute(select(Student).where(Student.student_number == nim)).scalar_one_or_none()


def _get_student_by_user_id(db: Session, user_id: int) -> Student | None:
    return db.execute(select(Student).where(Student.user_id == user_id)).scalar_one_or_none()


def ensure_kaprodi_account(db: Session, data: KaprodiAccountInput) -> KaprodiEnsureResult:
    """Pastikan akun kaprodi ada.

    - Jika belum ada: buat akun baru.
    - Jika sudah ada dan identitas cocok: lewati tanpa perubahan.
    - Jika sudah ada tapi identitas/role tidak cocok: tolak dengan error jelas.
    """
    name = normalize_name(data.name)
    email = normalize_email(data.email)
    nip = normalize_nip(data.nip)
    password = validate_password(data.password)
    role = validate_role("kaprodi")

    user_by_email = _get_user_by_email(db, email)
    user_by_nip = _get_user_by_nip(db, nip)

    if user_by_email is not None or user_by_nip is not None:
        if user_by_email is None or user_by_nip is None or user_by_email.id != user_by_nip.id:
            raise DevAccountBootstrapError(
                "Akun kaprodi sudah ada tetapi identitas email/NIP tidak cocok dengan data yang diminta."
            )

        existing = user_by_email
        if existing.role != role or (existing.nip or "") != nip or (existing.email or "").lower() != email:
            raise DevAccountBootstrapError(
                "Akun kaprodi sudah ada tetapi tidak sesuai dengan identitas/role yang diminta."
            )

        # Akun valid sudah ada; jangan ubah data/password.
        return KaprodiEnsureResult(user=existing, created=False)

    user = User(
        name=name,
        email=email,
        nip=nip,
        password_hash=hash_password(password),
        role=role,
        is_active=1,
        must_change_password=bool(data.must_change_password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return KaprodiEnsureResult(user=user, created=True)


def create_kaprodi_account(db: Session, data: KaprodiAccountInput) -> User:
    """Kompatibilitas lama: buat akun kaprodi, tolak jika sudah ada."""
    result = ensure_kaprodi_account(db, data)
    if not result.created:
        raise DevAccountBootstrapError("Akun kaprodi sudah ada.")
    return result.user


def ensure_mahasiswa_account(db: Session, data: MahasiswaAccountInput) -> MahasiswaEnsureResult:
    """Pastikan akun mahasiswa+student ada secara atomik.

    - Jika belum ada: buat user+student dalam satu transaksi.
    - Jika sudah ada dan identitas/linkage cocok: lewati tanpa perubahan.
    - Jika bentrok/tidak cocok: tolak dengan error jelas.
    """
    name = normalize_name(data.name)
    email = normalize_email(data.email)
    nim = normalize_nim(data.nim)
    study_program = normalize_study_program(data.study_program)
    password = validate_password(data.password)
    role = validate_role("mahasiswa")

    user_by_email = _get_user_by_email(db, email)
    student_by_nim = _get_student_by_nim(db, nim)

    if user_by_email is not None or student_by_nim is not None:
        if user_by_email is None or student_by_nim is None:
            raise DevAccountBootstrapError(
                "Data mahasiswa sudah ada tetapi tidak lengkap/konsisten (user/student tidak berpasangan)."
            )
        if user_by_email.id != student_by_nim.user_id:
            raise DevAccountBootstrapError(
                "Data mahasiswa sudah ada tetapi relasi user-student tidak cocok."
            )
        if user_by_email.role != role or (user_by_email.email or "").lower() != email:
            raise DevAccountBootstrapError(
                "Akun mahasiswa sudah ada tetapi tidak sesuai dengan identitas/role yang diminta."
            )
        if student_by_nim.student_number != nim:
            raise DevAccountBootstrapError(
                "Profil mahasiswa sudah ada tetapi NIM tidak cocok."
            )

        # Jika sudah ada dan cocok secara identitas inti, jangan ubah data.
        return MahasiswaEnsureResult(user=user_by_email, student=student_by_nim, created=False)

    try:
        user = User(
            name=name,
            email=email,
            nip=None,
            password_hash=hash_password(password),
            role=role,
            is_active=1,
            must_change_password=bool(data.must_change_password),
        )
        db.add(user)
        db.flush()  # dapatkan user.id tanpa commit; tetap satu transaksi

        student = Student(
            user_id=user.id,
            student_number=nim,
            full_name=name,
            study_program=study_program,
        )
        db.add(student)
        db.commit()
        db.refresh(user)
        db.refresh(student)
        return MahasiswaEnsureResult(user=user, student=student, created=True)
    except Exception:
        db.rollback()
        raise


def create_mahasiswa_account(db: Session, data: MahasiswaAccountInput) -> tuple[User, Student]:
    """Kompatibilitas lama: buat akun mahasiswa, tolak jika sudah ada."""
    result = ensure_mahasiswa_account(db, data)
    if not result.created:
        raise DevAccountBootstrapError("Akun mahasiswa sudah ada.")
    return result.user, result.student
