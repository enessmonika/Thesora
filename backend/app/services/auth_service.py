"""Service autentikasi pengguna Thesora."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.security import verify_password
from app.models.student import Student
from app.models.user import User

KAPRODI_LOGIN_ROLE = "kaprodi"
MAHASISWA_LOGIN_ROLE = "mahasiswa"
GENERIC_AUTH_ERROR_MESSAGE = "Identifier atau password tidak valid."


class AuthenticationError(ValueError):
    """Error autentikasi generik tanpa membocorkan detail sensitif."""


def _get_user_by_nim(db: Session, nim: str) -> User | None:
    """Cari User mahasiswa melalui Student.student_number (NIM)."""
    stmt = (
        select(Student)
        .where(Student.student_number == nim)
        .options(selectinload(Student.user))
    )
    student = db.execute(stmt).scalar_one_or_none()
    return student.user if student is not None else None


def _get_user_by_nip(db: Session, nip: str) -> User | None:
    """Cari User kaprodi melalui User.nip."""
    stmt = select(User).where(User.nip == nip)
    return db.execute(stmt).scalar_one_or_none()


def authenticate_user(db: Session, identifier: str, password: str) -> User:
    """Autentikasi user berdasarkan NIM (mahasiswa) atau NIP (kaprodi).

    Identifier numerik bisa sama bentuknya, jadi lookup dilakukan ke kedua sumber.
    Jika hasil resolve ambigu (lebih dari satu akun, atau satu akun tetapi cocok
    ke dua jalur identitas berbeda), autentikasi ditolak dengan pesan generik.
    """
    if not isinstance(identifier, str) or not isinstance(password, str):
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    normalized_identifier = identifier.strip()
    if normalized_identifier == "" or password == "":
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    # Jangan gunakan email sebagai identitas login kaprodi.
    student_user = _get_user_by_nim(db, normalized_identifier)
    kaprodi_user = _get_user_by_nip(db, normalized_identifier)

    candidates: list[tuple[User, str]] = []
    if student_user is not None:
        candidates.append((student_user, MAHASISWA_LOGIN_ROLE))
    if kaprodi_user is not None:
        candidates.append((kaprodi_user, KAPRODI_LOGIN_ROLE))

    # Tolak jika tidak ada kandidat, ada lebih dari satu kandidat akun berbeda,
    # atau identifier yang sama cocok ke dua jalur identitas sekaligus.
    distinct_user_ids = {user.id for user, _ in candidates}
    if len(candidates) != 1 or len(distinct_user_ids) != 1:
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    user, expected_role = candidates[0]

    if not verify_password(password, user.password_hash):
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    if not bool(user.is_active):
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    if user.role != expected_role:
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    return user
