"""Kaprodi-only password reset using pre-verified one-time reset tokens."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi
from app.core.database import get_db
from app.core.security_logging import get_client_ip
from app.models.user import User
from app.services.kaprodi_password_reset_service import (
    KaprodiPasswordResetError,
    KaprodiPasswordResetRateLimited,
    check_ip_rate_limit,
    check_request_rate_limit,
    issue_reset_token_for_verified_kaprodi,
    reset_kaprodi_password_development_direct,
    reset_kaprodi_password_with_verified_token,
)

router = APIRouter(prefix="/api/kaprodi/password-reset", tags=["kaprodi-password-reset"])


class KaprodiResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1, max_length=512)
    new_password: str = Field(min_length=1, max_length=256)
    confirm_password: str = Field(min_length=1, max_length=256)


class KaprodiDirectResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=1, max_length=256)
    confirm_password: str = Field(min_length=1, max_length=256)


def _raise_reset_error(exc: KaprodiPasswordResetError) -> None:
    if isinstance(exc, KaprodiPasswordResetRateLimited):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=exc.detail,
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc
    raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.post("/issue-verified-token")
def kaprodi_issue_verified_password_reset_token(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> dict:
    """Issue reset token for currently authenticated active Kaprodi only."""
    client_ip = get_client_ip(request)
    try:
        check_ip_rate_limit(client_ip=client_ip, scope="kaprodi_password_reset_issue_ip")
        check_request_rate_limit(client_ip=client_ip, identifier=str(current_user.id), scope="kaprodi_password_reset_issue")
        return issue_reset_token_for_verified_kaprodi(db, current_user.id)
    except KaprodiPasswordResetError as exc:
        _raise_reset_error(exc)
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal membuat token reset password.") from None


@router.post("/direct-reset")
def kaprodi_direct_reset_password_development(
    request: Request,
    payload: KaprodiDirectResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict:
    """Reset server-selected verified Kaprodi only in explicitly enabled localhost development."""
    try:
        return reset_kaprodi_password_development_direct(
            db,
            new_password=payload.new_password,
            confirm_password=payload.confirm_password,
            client_ip=get_client_ip(request),
        )
    except KaprodiPasswordResetError as exc:
        _raise_reset_error(exc)
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memperbarui password Kaprodi.") from None


@router.post("/reset")
def kaprodi_reset_password(
    request: Request,
    payload: KaprodiResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict:
    """Consume a verified one-time Kaprodi reset token; only users.password_hash changes."""
    try:
        return reset_kaprodi_password_with_verified_token(
            db,
            raw_token=payload.token,
            new_password=payload.new_password,
            confirm_password=payload.confirm_password,
            client_ip=get_client_ip(request),
        )
    except KaprodiPasswordResetError as exc:
        _raise_reset_error(exc)
    except Exception:
        raise HTTPException(status_code=500, detail="Gagal memperbarui password Kaprodi.") from None
