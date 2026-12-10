from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.services.dev_account_bootstrap_service import (
    ALLOWED_DB_NAME,
    ALLOWED_PORT,
    DevAccountBootstrapError,
    KaprodiAccountInput,
    MahasiswaAccountInput,
    create_kaprodi_account,
    create_mahasiswa_account,
    ensure_kaprodi_account,
    ensure_mahasiswa_account,
    normalize_email,
    normalize_nim,
    normalize_nip,
    validate_password,
    validate_target_settings,
    verify_runtime_target,
)


class FakeScalarResult:
    def __init__(self, value):
        self._value = value

    def scalar_one_or_none(self):
        return self._value

    def scalar(self):
        return self._value


class FakeDB:
    def __init__(self, execute_results=None):
        self.execute_results = list(execute_results or [])
        self.execute_calls = []
        self.added = []
        self.flushed = False
        self.committed = False
        self.rolled_back = False
        self.refreshed = []
        self.closed = False

    def execute(self, stmt, *args, **kwargs):
        self.execute_calls.append(stmt)
        if not self.execute_results:
            raise AssertionError("FakeDB.execute dipanggil tanpa hasil yang disiapkan")
        return self.execute_results.pop(0)

    def add(self, obj):
        self.added.append(obj)

    def flush(self):
        self.flushed = True
        # Simulasikan assignment PK oleh DB untuk user baru.
        for obj in self.added:
            if getattr(obj, "id", None) is None and obj.__class__.__name__ == "User":
                obj.id = 101

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def refresh(self, obj):
        self.refreshed.append(obj)
        if getattr(obj, "id", None) is None:
            if obj.__class__.__name__ == "User":
                obj.id = 101
            elif obj.__class__.__name__ == "Student":
                obj.id = 202

    def close(self):
        self.closed = True


def make_settings(*, host="127.0.0.1", port=3314, db_name="thesora_db"):
    return SimpleNamespace(db_host=host, db_port=port, db_name=db_name)


def test_validate_target_settings_accepts_expected_local_target():
    validate_target_settings(make_settings(), "127.0.0.1:3314/thesora_db")


@pytest.mark.parametrize(
    "settings_kwargs,confirm",
    [
        ({"host": "127.0.0.1", "port": 3306, "db_name": "thesora_db"}, "127.0.0.1:3314/thesora_db"),
        ({"host": "192.168.1.10", "port": 3314, "db_name": "thesora_db"}, "127.0.0.1:3314/thesora_db"),
        ({"host": "127.0.0.1", "port": 3314, "db_name": "thesora_prod"}, "127.0.0.1:3314/thesora_db"),
        ({"host": "127.0.0.1", "port": 3314, "db_name": "thesora_db"}, "127.0.0.1:3314/other"),
        ({"host": "127.0.0.1", "port": 3314, "db_name": "thesora_db"}, ""),
    ],
)
def test_validate_target_settings_rejects_non_local_or_unconfirmed_target(settings_kwargs, confirm):
    with pytest.raises(DevAccountBootstrapError):
        validate_target_settings(make_settings(**settings_kwargs), confirm)


def test_verify_runtime_target_accepts_matching_runtime_identity():
    db = FakeDB(execute_results=[FakeScalarResult(ALLOWED_DB_NAME), FakeScalarResult(ALLOWED_PORT)])
    verify_runtime_target(db)
    assert len(db.execute_calls) == 2


def test_verify_runtime_target_rejects_mismatch():
    db = FakeDB(execute_results=[FakeScalarResult("other_db"), FakeScalarResult(ALLOWED_PORT)])
    with pytest.raises(DevAccountBootstrapError):
        verify_runtime_target(db)


def test_normalization_and_password_validation():
    assert normalize_email("  Kaprodi@Example.COM ") == "kaprodi@example.com"
    assert normalize_nim(" 221011001 ") == "221011001"
    assert normalize_nip(" 1987654321 ") == "1987654321"
    assert validate_password("password123") == "password123"
    with pytest.raises(DevAccountBootstrapError):
        normalize_email("not-an-email")
    with pytest.raises(DevAccountBootstrapError):
        normalize_nim("")
    with pytest.raises(DevAccountBootstrapError):
        normalize_nip("")
    with pytest.raises(DevAccountBootstrapError):
        validate_password("short")


def test_create_kaprodi_account_uses_hash_password_and_creates_user(monkeypatch):
    captured = {}

    def fake_hash_password(password: str) -> str:
        captured["password"] = password
        return "argon2id$hashed"

    monkeypatch.setattr("app.services.dev_account_bootstrap_service.hash_password", fake_hash_password)

    # execute: find by email -> None, find by nip -> None
    db = FakeDB(execute_results=[FakeScalarResult(None), FakeScalarResult(None)])
    user = create_kaprodi_account(
        db,
        KaprodiAccountInput(
            name="  Kaprodi   Satu ",
            email="KAPRODI@EXAMPLE.COM",
            nip="1987654321",
            password="PasswordKuat123!",
            must_change_password=False,
        ),
    )

    assert captured["password"] == "PasswordKuat123!"
    assert db.committed is True
    assert db.rolled_back is False
    assert len(db.added) == 1
    assert user.name == "Kaprodi Satu"
    assert user.email == "kaprodi@example.com"
    assert user.nip == "1987654321"
    assert user.role == "kaprodi"
    assert user.password_hash == "argon2id$hashed"
    assert user.is_active == 1
    assert user.must_change_password is False


def test_ensure_kaprodi_account_skips_existing_valid_account_without_changes(monkeypatch):
    def fail_hash(_password: str) -> str:
        raise AssertionError("hash_password tidak boleh dipanggil saat akun sudah ada dan valid")

    monkeypatch.setattr("app.services.dev_account_bootstrap_service.hash_password", fail_hash)
    existing = SimpleNamespace(id=7, name="Kaprodi Dev", email="kaprodi@example.com", nip="1987654321", role="kaprodi")
    # find by email -> existing, find by nip -> existing
    db = FakeDB(execute_results=[FakeScalarResult(existing), FakeScalarResult(existing)])

    result = ensure_kaprodi_account(
        db,
        KaprodiAccountInput(
            name="Kaprodi Dev",
            email="kaprodi@example.com",
            nip="1987654321",
            password="unused-but-valid-length",
            must_change_password=False,
        ),
    )

    assert result.created is False
    assert result.user.id == 7
    assert db.committed is False
    assert db.added == []


def test_ensure_kaprodi_account_rejects_identity_mismatch():
    existing = SimpleNamespace(id=7, name="Kaprodi Dev", email="kaprodi@example.com", nip="111", role="kaprodi")
    # find by email -> existing, find by nip -> None
    db = FakeDB(execute_results=[FakeScalarResult(existing), FakeScalarResult(None)])

    with pytest.raises(DevAccountBootstrapError) as exc:
        ensure_kaprodi_account(
            db,
            KaprodiAccountInput(
                name="Kaprodi Dev",
                email="kaprodi@example.com",
                nip="1987654321",
                password="PasswordKuat123!",
            ),
        )

    assert "tidak cocok" in str(exc.value)
    assert db.committed is False
    assert db.added == []


def test_create_mahasiswa_account_is_atomic_and_links_student(monkeypatch):
    monkeypatch.setattr(
        "app.services.dev_account_bootstrap_service.hash_password",
        lambda password: f"hashed::{password}",
    )

    # execute: user by email -> None, student by nim -> None
    db = FakeDB(execute_results=[FakeScalarResult(None), FakeScalarResult(None)])
    user, student = create_mahasiswa_account(
        db,
        MahasiswaAccountInput(
            name="Mahasiswa Satu",
            email="mhs1@example.com",
            nim="2402155764",
            password="PasswordKuat123!",
            study_program="Teknik Informatika",
            must_change_password=False,
        ),
    )

    assert db.flushed is True
    assert db.committed is True
    assert db.rolled_back is False
    assert len(db.added) == 2
    assert user.role == "mahasiswa"
    assert user.email == "mhs1@example.com"
    assert user.nip is None
    assert student.user_id == user.id
    assert student.student_number == "2402155764"
    assert student.full_name == "Mahasiswa Satu"
    assert student.study_program == "Teknik Informatika"


def test_ensure_mahasiswa_account_skips_existing_valid_pair(monkeypatch):
    def fail_hash(_password: str) -> str:
        raise AssertionError("hash_password tidak boleh dipanggil saat akun mahasiswa valid sudah ada")

    monkeypatch.setattr("app.services.dev_account_bootstrap_service.hash_password", fail_hash)
    existing_user = SimpleNamespace(id=11, email="mahasiswa@example.com", role="mahasiswa")
    existing_student = SimpleNamespace(id=22, user_id=11, student_number="2402155764")
    # user by email -> existing, student by nim -> existing
    db = FakeDB(execute_results=[FakeScalarResult(existing_user), FakeScalarResult(existing_student)])

    result = ensure_mahasiswa_account(
        db,
        MahasiswaAccountInput(
            name="Mahasiswa Dev",
            email="mahasiswa@example.com",
            nim="2402155764",
            password="unused-but-valid-length",
        ),
    )

    assert result.created is False
    assert result.user.id == 11
    assert result.student.id == 22
    assert db.committed is False
    assert db.added == []


def test_ensure_mahasiswa_account_rejects_partial_existing_data():
    existing_user = SimpleNamespace(id=11, email="mahasiswa@example.com", role="mahasiswa")
    # user exists but student missing
    db = FakeDB(execute_results=[FakeScalarResult(existing_user), FakeScalarResult(None)])

    with pytest.raises(DevAccountBootstrapError) as exc:
        ensure_mahasiswa_account(
            db,
            MahasiswaAccountInput(
                name="Mahasiswa Dev",
                email="mahasiswa@example.com",
                nim="2402155764",
                password="PasswordKuat123!",
            ),
        )

    assert "tidak lengkap" in str(exc.value).lower() or "tidak berpasangan" in str(exc.value).lower()
    assert db.added == []
    assert db.committed is False


def test_create_mahasiswa_account_rolls_back_on_commit_failure(monkeypatch):
    monkeypatch.setattr(
        "app.services.dev_account_bootstrap_service.hash_password",
        lambda password: "hashed",
    )

    db = FakeDB(execute_results=[FakeScalarResult(None), FakeScalarResult(None)])

    def boom():
        raise RuntimeError("commit failed")

    db.commit = boom  # type: ignore[assignment]

    with pytest.raises(RuntimeError):
        create_mahasiswa_account(
            db,
            MahasiswaAccountInput(
                name="Mahasiswa Satu",
                email="mhs2@example.com",
                nim="221011002",
                password="PasswordKuat123!",
            ),
        )

    assert db.rolled_back is True
    assert db.flushed is True  # user+student were staged before commit attempt


def test_create_kaprodi_rejects_duplicate_conflict(monkeypatch):
    monkeypatch.setattr(
        "app.services.dev_account_bootstrap_service.hash_password",
        lambda password: "hashed",
    )
    existing = SimpleNamespace(id=99, email="kaprodi@example.com", nip="999", role="kaprodi")
    db = FakeDB(execute_results=[FakeScalarResult(existing), FakeScalarResult(None)])
    with pytest.raises(DevAccountBootstrapError):
        create_kaprodi_account(
            db,
            KaprodiAccountInput(
                name="Kaprodi",
                email="kaprodi@example.com",
                nip="1987654321",
                password="PasswordKuat123!",
            ),
        )
    assert db.committed is False
    assert db.added == []


def test_create_mahasiswa_rejects_duplicate_nim_conflict(monkeypatch):
    monkeypatch.setattr(
        "app.services.dev_account_bootstrap_service.hash_password",
        lambda password: "hashed",
    )
    existing_user = SimpleNamespace(id=1, email="other@example.com", role="mahasiswa")
    existing_student = SimpleNamespace(id=2, user_id=1, student_number="2402155764")
    db = FakeDB(execute_results=[FakeScalarResult(None), FakeScalarResult(existing_student)])
    with pytest.raises(DevAccountBootstrapError):
        create_mahasiswa_account(
            db,
            MahasiswaAccountInput(
                name="Mahasiswa",
                email="mhs@example.com",
                nim="2402155764",
                password="PasswordKuat123!",
            ),
        )
    assert db.committed is False
    assert db.added == []
