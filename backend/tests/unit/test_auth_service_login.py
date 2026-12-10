from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.core.security import hash_password
from app.services.auth_service import (
    GENERIC_AUTH_ERROR_MESSAGE,
    AuthenticationError,
    authenticate_user,
)


class FakeScalarResult:
    def __init__(self, value):
        self._value = value

    def scalar_one_or_none(self):
        return self._value


class FakeDB:
    def __init__(self, results):
        self._results = list(results)

    def execute(self, *args, **kwargs):
        if not self._results:
            raise AssertionError("No fake DB result prepared")
        return FakeScalarResult(self._results.pop(0))


def make_user(*, user_id: int, role: str, password: str, is_active: bool = True):
    return SimpleNamespace(
        id=user_id,
        role=role,
        password_hash=hash_password(password),
        is_active=is_active,
    )


def test_authenticate_user_mahasiswa_by_nim_success(monkeypatch):
    user = make_user(user_id=1, role="mahasiswa", password="PasswordKuat123!")
    student = SimpleNamespace(user=user)
    # order: student lookup, nip lookup
    db = FakeDB([student, None])

    result = authenticate_user(db, "2402155764", "PasswordKuat123!")
    assert result.id == 1
    assert result.role == "mahasiswa"


def test_authenticate_user_kaprodi_by_nip_success():
    user = make_user(user_id=2, role="kaprodi", password="PasswordKuat123!")
    # order: student lookup, nip lookup
    db = FakeDB([None, user])

    result = authenticate_user(db, "1987654321", "PasswordKuat123!")
    assert result.id == 2
    assert result.role == "kaprodi"


def test_authenticate_user_rejects_wrong_password_generic():
    user = make_user(user_id=2, role="kaprodi", password="PasswordKuat123!")
    db = FakeDB([None, user])

    with pytest.raises(AuthenticationError) as exc:
        authenticate_user(db, "1987654321", "salah")
    assert str(exc.value) == GENERIC_AUTH_ERROR_MESSAGE


def test_authenticate_user_rejects_ambiguous_nim_nip_collision_generic():
    mhs = make_user(user_id=10, role="mahasiswa", password="PasswordKuat123!")
    kap = make_user(user_id=20, role="kaprodi", password="PasswordKuat123!")
    student = SimpleNamespace(user=mhs)
    # same identifier resolves to different accounts -> ambiguous
    db = FakeDB([student, kap])

    with pytest.raises(AuthenticationError) as exc:
        authenticate_user(db, "9999999999", "PasswordKuat123!")
    assert str(exc.value) == GENERIC_AUTH_ERROR_MESSAGE


def test_authenticate_user_rejects_unknown_identifier_generic():
    db = FakeDB([None, None])
    with pytest.raises(AuthenticationError) as exc:
        authenticate_user(db, "0000000000", "PasswordKuat123!")
    assert str(exc.value) == GENERIC_AUTH_ERROR_MESSAGE


def test_authenticate_user_rejects_inactive_generic():
    user = make_user(user_id=2, role="kaprodi", password="PasswordKuat123!", is_active=False)
    db = FakeDB([None, user])
    with pytest.raises(AuthenticationError) as exc:
        authenticate_user(db, "1987654321", "PasswordKuat123!")
    assert str(exc.value) == GENERIC_AUTH_ERROR_MESSAGE
