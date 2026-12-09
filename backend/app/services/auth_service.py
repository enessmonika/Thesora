"""Service autentikasi pengguna Thesora."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.security import verify_password
from app.models.student import Student
from app.models.user import User

EMAIL_LOGIN_ROLE = "kaprodi"
NIM_LOGIN_ROLE = "mahasiswa"
GENERIC_AUTH_ERROR_MESSAGE = "Identifier atau password tidak valid."


class AuthenticationError(ValueError):
    """Error autentikasi generik tanpa membocorkan detail sensitif."""


def _is_email(identifier: str) -> bool:
    """Deteksi sederhana apakah identifier berupa email."""
    return "@" in identifier


def _get_user_by_email(db: Session, email: str) -> User | None:
    stmt = select(User).where(User.email == email)
    return db.execute(stmt).scalar_one_or_none()


def _get_user_by_nim(db: Session, nim: str) -> User | None:
    """Cari User melalui Student.student_number (NIM) dan relasi Student.user."""
    stmt = (
        select(Student)
        .where(Student.student_number == nim)
        .options(selectinload(Student.user))
    )
    student = db.execute(stmt).scalar_one_or_none()
    return student.user if student is not None else None


def authenticate_user(db: Session, identifier: str, password: str) -> User:
    """Autentikasi user berdasarkan identifier (NIM mahasiswa / email kaprodi) dan password.

    Mahasiswa: identifier harus cocok dengan students.student_number dan role user `mahasiswa`.
    Kaprodi: identifier harus berupa email dan role user `kaprodi`.
    Service tidak membuat JWT; hanya mengembalikan objek User yang valid.
    """
    if not isinstance(identifier, str) or not isinstance(password, str):
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    normalized_identifier = identifier.strip()
    if normalized_identifier == "" or password == "":
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    email_login = _is_email(normalized_identifier)
    lookup_email = normalized_identifier.lower() if email_login else normalized_identifier

    user = (
        _get_user_by_email(db, lookup_email)
        if email_login
        else _get_user_by_nim(db, lookup_email)
    )

    # Pesan gagal generik agar tidak membocorkan keberadaan akun/identifier.
    if user is None:
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    if not verify_password(password, user.password_hash):
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    if not bool(user.is_active):
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    expected_role = EMAIL_LOGIN_ROLE if email_login else NIM_LOGIN_ROLE
    if user.role != expected_role:
        raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)

    return user
