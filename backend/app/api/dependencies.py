"""Dependency autentikasi dan otorisasi berbasis role untuk API Thesora."""

from __future__ import annotations

import logging

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.core.security_logging import get_client_ip, get_security_logger, log_security_event
from app.models.user import User

ALLOWED_ROLES = {"mahasiswa", "kaprodi"}
bearer_scheme = HTTPBearer(auto_error=False)
security_logger = get_security_logger()


def _unauthorized(detail: str = "Token autentikasi tidak valid.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _log_token_invalid(request: Request, reason_code: str) -> None:
    log_security_event(
        security_logger,
        logging.WARNING,
        event_type="TOKEN_INVALID",
        outcome="failure",
        endpoint=f"{request.method} {request.url.path}",
        client_ip=get_client_ip(request),
        request_id=getattr(request.state, "request_id", None),
        reason_code=reason_code,
    )


def _log_access_denied(
    request: Request,
    reason_code: str,
    *,
    user_id: int | None = None,
    role: str | None = None,
) -> None:
    log_security_event(
        security_logger,
        logging.WARNING,
        event_type="ACCESS_DENIED",
        outcome="denied",
        endpoint=f"{request.method} {request.url.path}",
        client_ip=get_client_ip(request),
        request_id=getattr(request.state, "request_id", None),
        user_id=user_id,
        role=role,
        reason_code=reason_code,
    )


def _resolve_current_user(
    db: Session,
    credentials: HTTPAuthorizationCredentials | None,
    request: Request,
    *,
    allow_password_change: bool,
) -> User:
    """Validasi Bearer token, ambil User dari DB, dan tegakkan aturan akses dasar."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        _log_token_invalid(request, "missing_or_invalid_bearer")
        raise _unauthorized()

    try:
        payload = decode_access_token(credentials.credentials)
    except ValueError as exc:
        reason = "token_expired" if "kedaluwarsa" in str(exc).lower() else "token_invalid"
        _log_token_invalid(request, reason)
        raise _unauthorized()

    subject = payload.get("sub")
    token_role = payload.get("role")

    try:
        user_id = int(subject)
    except (TypeError, ValueError):
        _log_token_invalid(request, "token_subject_invalid")
        raise _unauthorized()

    if token_role not in ALLOWED_ROLES:
        _log_token_invalid(request, "token_role_invalid")
        raise _unauthorized()

    stmt = select(User).where(User.id == user_id)
    user = db.execute(stmt).scalar_one_or_none()
    if user is None:
        _log_token_invalid(request, "user_not_found")
        raise _unauthorized()

    if not bool(user.is_active):
        _log_access_denied(request, "account_inactive", user_id=user.id, role=user.role)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Akun tidak aktif.",
        )

    if user.role != token_role:
        _log_access_denied(request, "token_role_mismatch", user_id=user.id, role=user.role)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Role token tidak sesuai dengan data pengguna.",
        )

    if bool(user.must_change_password) and not allow_password_change:
        _log_access_denied(request, "must_change_password", user_id=user.id, role=user.role)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Pengguna wajib mengganti password terlebih dahulu.",
        )

    return user


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Dependency untuk endpoint umum: user aktif, role valid, password tidak wajib diganti."""
    return _resolve_current_user(db, credentials, request, allow_password_change=False)


def get_current_user_for_password_change(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Dependency khusus endpoint perubahan password.

    Tetap memvalidasi token, akun aktif, dan role, tetapi mengizinkan
    must_change_password=True. Jangan gunakan dependency ini untuk endpoint umum.
    """
    return _resolve_current_user(db, credentials, request, allow_password_change=True)


def _require_role(required_role: str):
    def dependency(request: Request, current_user: User = Depends(get_current_user)) -> User:
        if current_user.role != required_role:
            _log_access_denied(
                request,
                "role_forbidden",
                user_id=current_user.id,
                role=current_user.role,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Anda tidak memiliki akses untuk role ini.",
            )
        return current_user

    return dependency


require_mahasiswa = _require_role("mahasiswa")
require_kaprodi = _require_role("kaprodi")
