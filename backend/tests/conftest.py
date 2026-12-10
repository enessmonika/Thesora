"""Pytest fixtures untuk security testing Thesora (isolated)."""

from __future__ import annotations

import logging
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

# ---------------------------------------------------------------------------
# Isolasi environment SEBELUM import modul aplikasi.
# Jangan gunakan secret/.env utama atau DB produksi (3306/3308).
# ---------------------------------------------------------------------------
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("APP_SECRET", "test-secret-0123456789abcdef0123456789abcdef")
os.environ.setdefault("DB_HOST", "127.0.0.1")
os.environ.setdefault("DB_PORT", "65432")  # dummy port; bukan 3306/3308
os.environ.setdefault("DB_NAME", "thesora_test_dummy")
os.environ.setdefault("DB_USER", "test_user")
os.environ.setdefault("DB_PASSWORD", "test_password")
os.environ.setdefault("LOGIN_RATE_LIMIT_PER_IP", "30/15minutes")
os.environ.setdefault("LOGIN_RATE_LIMIT_PER_IP_IDENTIFIER", "5/15minutes")
os.environ.setdefault("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "900")

# Temp log path default; akan dioverride per-test oleh fixture.
_DEFAULT_TEST_LOG = Path(os.environ.get('TEMP', str(Path(__file__).resolve().parent))) / 'thesora_test_security_default.log'
os.environ.setdefault("LOG_FILE_PATH", str(_DEFAULT_TEST_LOG))
os.environ.setdefault("LOG_LEVEL", "INFO")
os.environ.setdefault("LOG_MAX_BYTES", "1048576")
os.environ.setdefault("LOG_BACKUP_COUNT", "2")

from fastapi.testclient import TestClient  # noqa: E402

from app.core import config as config_module  # noqa: E402
from app.core import rate_limit as rate_limit_module  # noqa: E402
from app.core import security_logging as security_logging_module  # noqa: E402
from app.core.database import get_db  # noqa: E402


def _apply_test_settings(tmp_path: Path) -> None:
    settings = config_module.settings
    settings.app_env = "test"
    settings.app_secret = "test-secret-0123456789abcdef0123456789abcdef"
    settings.db_host = "127.0.0.1"
    settings.db_port = 65432
    settings.db_name = "thesora_test_dummy"
    settings.db_user = "test_user"
    settings.db_password = "test_password"
    settings.login_rate_limit_per_ip = "30/15minutes"
    settings.login_rate_limit_per_ip_identifier = "5/15minutes"
    settings.login_rate_limit_window_seconds = 900
    settings.log_level = "INFO"
    settings.log_file_path = str(tmp_path / "security.log")
    settings.log_max_bytes = 1048576
    settings.log_backup_count = 2

    # Safety guard: test tidak boleh menunjuk DB produksi/restore test.
    assert settings.db_port not in {3306, 3308}


def _reset_security_logging() -> None:
    root = logging.getLogger("thesora")
    for handler in list(root.handlers):
        root.removeHandler(handler)
        try:
            handler.close()
        except Exception:
            pass
    if hasattr(root, security_logging_module._CONFIGURED_FLAG):
        delattr(root, security_logging_module._CONFIGURED_FLAG)
    for name in (security_logging_module.SECURITY_LOGGER_NAME, security_logging_module.APP_LOGGER_NAME):
        logger = logging.getLogger(name)
        logger.handlers.clear()
        logger.propagate = True


def _reset_rate_limiters() -> None:
    # SlowAPI limiter (per-IP)
    try:
        rate_limit_module.limiter.reset()
    except Exception:
        pass
    # limits storage (per-IP+identifier)
    try:
        rate_limit_module._identifier_storage.reset()
    except Exception:
        try:
            rate_limit_module._identifier_storage.clear()
        except Exception:
            pass


@pytest.fixture()
def isolated_settings(tmp_path: Path):
    _apply_test_settings(tmp_path)
    _reset_security_logging()
    security_logging_module.setup_security_logging()
    _reset_rate_limiters()
    yield config_module.settings
    _reset_rate_limiters()


@pytest.fixture()
def log_file_path(isolated_settings) -> Path:
    return Path(isolated_settings.log_file_path)


def make_user(
    *,
    user_id: int = 1,
    name: str = "Test User",
    role: str = "mahasiswa",
    is_active: bool = True,
    must_change_password: bool = False,
    password_hash: str = "hashed",
    email: str | None = "user@example.com",
    student: object | None = None,
):
    return SimpleNamespace(
        id=user_id,
        name=name,
        role=role,
        is_active=is_active,
        must_change_password=must_change_password,
        password_hash=password_hash,
        email=email,
        student=student,
        profile_photo_path=None,
    )


class FakeDB:
    """Fake DB session untuk dependency override; tidak konek DB nyata."""

    def __init__(self, execute_result=None):
        self.execute_result = execute_result
        self.execute_queue = []
        self.committed = False
        self.rolled_back = False
        self.closed = False

    def execute(self, *args, **kwargs):
        if self.execute_queue:
            return self.execute_queue.pop(0)
        return self.execute_result

    def add(self, *args, **kwargs):
        return None

    def refresh(self, *args, **kwargs):
        return None

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


class FakeScalarResult:
    def __init__(self, value):
        self._value = value

    def scalar_one_or_none(self):
        return self._value

    def scalar(self):
        return self._value


@pytest.fixture()
def fake_db():
    return FakeDB()


@pytest.fixture()
def app_client(isolated_settings, fake_db):
    # Import app setelah env/settings/logging disiapkan.
    from main import app

    def override_get_db():
        yield fake_db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client, app, fake_db
    app.dependency_overrides.clear()
    _reset_rate_limiters()

