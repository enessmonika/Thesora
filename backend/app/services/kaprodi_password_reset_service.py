"""Kaprodi-only password reset with pre-verified, expiring, one-time reset tokens.

No OTP is required. The page itself accepts only a reset token (from an already
verified reset link) plus new-password confirmation. No public identity-only reset.
Only ``users.password_hash`` is changed. No database schema changes.
"""

from __future__ import annotations

import hashlib
import os
import secrets
import threading
import time
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.user import User

KAPRODI_ROLE = "kaprodi"
RESET_TOKEN_TTL_SECONDS = 10 * 60
REQUEST_WINDOW_SECONDS = 15 * 60
REQUEST_MAX_PER_WINDOW = 5
REQUEST_IP_MAX_PER_WINDOW = 30

# Development-only direct reset target is selected entirely server-side.
DEVELOPMENT_RESET_KAPRODI_ID = 4
DEVELOPMENT_RESET_KAPRODI_NIP = "198501012026011001"
DIRECT_RESET_DISABLED_MESSAGE = (
    "Reset password langsung hanya tersedia untuk development lokal dengan konfigurasi eksplisit yang aktif."
)

RESET_SUCCESS_MESSAGE = "Password berhasil diperbarui"
GENERIC_RESET_ERROR = "Token reset tidak valid, sudah digunakan, atau sudah kedaluwarsa."
PASSWORD_VALIDATION_MESSAGE = "Password baru minimal 8 karakter dan mengandung huruf besar, huruf kecil, serta angka."


class KaprodiPasswordResetError(Exception):
    def __init__(self, detail: str, *, status_code: int = 400) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


class KaprodiPasswordResetRateLimited(KaprodiPasswordResetError):
    def __init__(self, retry_after: int) -> None:
        super().__init__("Terlalu banyak permintaan reset password. Silakan coba lagi nanti.", status_code=429)
        self.retry_after = retry_after


@dataclass
class _ResetToken:
    token_hash: str
    user_id: int
    nip: str
    email: str
    created_at: float
    expires_at: float


@dataclass
class _RateWindow:
    count: int
    reset_at: float


_lock = threading.Lock()
_reset_tokens_by_hash: dict[str, _ResetToken] = {}
_reset_token_hash_by_user: dict[int, str] = {}
_rate_windows: dict[str, _RateWindow] = {}


def normalize_nip(value: str | None) -> str:
    return (value or "").strip()


def normalize_email(value: str | None) -> str:
    return (value or "").strip().lower()


def _token_digest(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _drop_token_locked(token_hash: str) -> _ResetToken | None:
    record = _reset_tokens_by_hash.pop(token_hash, None)
    if record is not None and _reset_token_hash_by_user.get(record.user_id) == token_hash:
        _reset_token_hash_by_user.pop(record.user_id, None)
    return record


def _prune_expired_locked(now: float) -> None:
    expired = [key for key, value in _reset_tokens_by_hash.items() if value.expires_at <= now]
    for key in expired:
        _drop_token_locked(key)


def invalidate_user_tokens(user_id: int) -> None:
    with _lock:
        token_hash = _reset_token_hash_by_user.get(int(user_id))
        if token_hash:
            _drop_token_locked(token_hash)


def check_request_rate_limit(*, client_ip: str | None, identifier: str, scope: str = "kaprodi_password_reset") -> None:
    ip = (client_ip or "unknown").strip() or "unknown"
    key = f"{scope}:ip_identifier:{ip}:{normalize_nip(identifier).lower()}"
    now = time.time()
    with _lock:
        expired = [k for k, value in _rate_windows.items() if value.reset_at <= now]
        for expired_key in expired:
            _rate_windows.pop(expired_key, None)
        window = _rate_windows.get(key)
        if window is None or window.reset_at <= now:
            _rate_windows[key] = _RateWindow(count=1, reset_at=now + REQUEST_WINDOW_SECONDS)
            return
        if window.count >= REQUEST_MAX_PER_WINDOW:
            raise KaprodiPasswordResetRateLimited(max(1, int(window.reset_at - now)))
        window.count += 1


def check_ip_rate_limit(*, client_ip: str | None, scope: str = "kaprodi_password_reset_ip") -> None:
    ip = (client_ip or "unknown").strip() or "unknown"
    key = f"{scope}:ip:{ip}"
    now = time.time()
    with _lock:
        window = _rate_windows.get(key)
        if window is None or window.reset_at <= now:
            _rate_windows[key] = _RateWindow(count=1, reset_at=now + REQUEST_WINDOW_SECONDS)
            return
        if window.count >= REQUEST_IP_MAX_PER_WINDOW:
            raise KaprodiPasswordResetRateLimited(max(1, int(window.reset_at - now)))
        window.count += 1


def _load_verified_kaprodi(db: Session, user_id: int) -> User | None:
    user = db.execute(select(User).where(User.id == int(user_id))).scalar_one_or_none()
    if user is None or not bool(user.is_active):
        return None
    if user.role != KAPRODI_ROLE:
        return None
    return user


def issue_reset_token_for_verified_kaprodi(db: Session, user_id: int) -> dict:
    """Issue reset token only after caller has already enforced Kaprodi authorization."""
    user = _load_verified_kaprodi(db, int(user_id))
    if user is None:
        raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=403)

    raw_token = secrets.token_urlsafe(32)
    token_hash = _token_digest(raw_token)
    now = time.time()
    record = _ResetToken(
        token_hash=token_hash,
        user_id=int(user.id),
        nip=normalize_nip(user.nip or ""),
        email=normalize_email(user.email),
        created_at=now,
        expires_at=now + RESET_TOKEN_TTL_SECONDS,
    )
    with _lock:
        _prune_expired_locked(now)
        existing = _reset_token_hash_by_user.get(int(user.id))
        if existing:
            _drop_token_locked(existing)
        _reset_tokens_by_hash[token_hash] = record
        _reset_token_hash_by_user[int(user.id)] = token_hash
    return {"reset_token": raw_token, "expires_in": RESET_TOKEN_TTL_SECONDS}


def _is_localhost(client_ip: str | None) -> bool:
    ip = (client_ip or "").strip().lower()
    return ip in {"127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"}


def direct_reset_allowed(client_ip: str | None) -> bool:
    app_env = ""
    try:
        from app.core.config import settings
        app_env = settings.app_env.strip().lower()
    except Exception:
        app_env = os.getenv("APP_ENV", "").strip().lower()
    if app_env != "development":  # rejects production/prod and all non-development environments
        return False
    if app_env in {"production", "prod"}:
        return False
    explicitly_enabled = os.getenv("THESORA_DEV_DIRECT_PASSWORD_RESET", "").strip().lower() == "true"
    return explicitly_enabled and _is_localhost(client_ip)


def reset_kaprodi_password_development_direct(
    db: Session,
    *,
    new_password: str,
    confirm_password: str,
    client_ip: str | None = None,
) -> dict:
    """Directly reset server-selected verified Kaprodi in explicitly enabled localhost development."""
    if not direct_reset_allowed(client_ip):
        raise KaprodiPasswordResetError(DIRECT_RESET_DISABLED_MESSAGE, status_code=403)

    check_ip_rate_limit(client_ip=client_ip, scope="kaprodi_password_reset_direct_ip")
    check_request_rate_limit(client_ip=client_ip, identifier="kaprodi_dummy_id_4", scope="kaprodi_password_reset_direct")

    try:
        user = db.execute(
            select(User).where(User.id == DEVELOPMENT_RESET_KAPRODI_ID).with_for_update()
        ).scalar_one_or_none()
        if user is None or not bool(user.is_active):
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if user.role != KAPRODI_ROLE:
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if int(user.id) != DEVELOPMENT_RESET_KAPRODI_ID:
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if normalize_nip(user.nip or "") != DEVELOPMENT_RESET_KAPRODI_NIP:
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if not normalize_email(user.email):
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)

        # Only after identity/role/active checks pass, validate + hash. Nothing mutates before validation.
        validate_new_password(new_password, confirm_password)
        user.password_hash = hash_password(new_password)
        db.commit()
    except KaprodiPasswordResetError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    return {"message": RESET_SUCCESS_MESSAGE}


def _claim_token(raw_token: str | None) -> _ResetToken:
    if not raw_token or not isinstance(raw_token, str):
        raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
    token_hash = _token_digest(raw_token.strip())
    now = time.time()
    with _lock:
        _prune_expired_locked(now)
        record = _reset_tokens_by_hash.get(token_hash)
        if record is None or record.expires_at <= now:
            if record is not None:
                _drop_token_locked(token_hash)
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        claimed = _drop_token_locked(token_hash)
    if claimed is None:
        raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
    return claimed


def validate_new_password(new_password: str, confirm_password: str) -> None:
    if not isinstance(new_password, str) or not isinstance(confirm_password, str):
        raise KaprodiPasswordResetError("Password baru dan konfirmasi wajib diisi.", status_code=400)
    if new_password == "" or confirm_password == "":
        raise KaprodiPasswordResetError("Password baru dan konfirmasi wajib diisi.", status_code=400)
    if new_password != confirm_password:
        raise KaprodiPasswordResetError("Konfirmasi password tidak sama.", status_code=400)
    if len(new_password) < 8:
        raise KaprodiPasswordResetError("Password baru minimal 8 karakter.", status_code=400)
    if not any(ch.islower() for ch in new_password) or not any(ch.isupper() for ch in new_password) or not any(ch.isdigit() for ch in new_password):
        raise KaprodiPasswordResetError(PASSWORD_VALIDATION_MESSAGE, status_code=400)


def reset_kaprodi_password_with_verified_token(
    db: Session,
    *,
    raw_token: str,
    new_password: str,
    confirm_password: str,
    client_ip: str | None = None,
) -> dict:
    check_ip_rate_limit(client_ip=client_ip, scope="kaprodi_password_reset_ip")
    check_request_rate_limit(client_ip=client_ip, identifier=(raw_token or "")[:32], scope="kaprodi_password_reset")

    # Validate password shape before claiming token; malformed attempts do not consume it.
    validate_new_password(new_password, confirm_password)
    claimed = _claim_token(raw_token)

    try:
        user = db.execute(select(User).where(User.id == claimed.user_id).with_for_update()).scalar_one_or_none()
        if user is None or not bool(user.is_active):
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if user.role != KAPRODI_ROLE:
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if normalize_nip(user.nip or "") != claimed.nip:
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)
        if normalize_email(user.email) != claimed.email:
            raise KaprodiPasswordResetError(GENERIC_RESET_ERROR, status_code=400)

        user.password_hash = hash_password(new_password)
        db.commit()
    except KaprodiPasswordResetError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    return {"message": RESET_SUCCESS_MESSAGE}


def reset_token_count() -> int:
    with _lock:
        _prune_expired_locked(time.time())
        return len(_reset_tokens_by_hash)


def clear_reset_state_for_tests() -> None:
    with _lock:
        _reset_tokens_by_hash.clear()
        _reset_token_hash_by_user.clear()
        _rate_windows.clear()
