"""Routes autentikasi Thesora."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_current_user_for_password_change
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import enforce_login_identifier_limit, limiter
from app.core.security import create_access_token, hash_password, verify_password
from app.core.security_logging import (
    get_client_ip,
    get_security_logger,
    log_security_event,
    mask_identifier,
)
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    LoginRequest,
    LoginResponse,
    LoginUserResponse,
    UserProfileResponse,
)
from app.services.auth_service import (
    GENERIC_AUTH_ERROR_MESSAGE,
    AuthenticationError,
    authenticate_user,
)
from app.services.student_profile_compat import (
    StudentProfileCompatibilityError,
    load_student_profile_by_user_id,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
security_logger = get_security_logger()


@router.post("/login", response_model=LoginResponse)
@limiter.limit(settings.login_rate_limit_per_ip)
def login(request: Request, response: Response, payload: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    """Autentikasi mahasiswa (NIM) / kaprodi (NIP) dan terbitkan JWT."""
    client_ip = get_client_ip(request)
    request_id = getattr(request.state, "request_id", None)
    endpoint = f"{request.method} {request.url.path}"
    masked_identifier = mask_identifier(payload.identifier)

    # Batas per IP+identifier (setelah body tervalidasi, sebelum verifikasi password).
    enforce_login_identifier_limit(request, payload.identifier)

    try:
        user = authenticate_user(db, payload.identifier, payload.password)
    except AuthenticationError:
        log_security_event(
            security_logger,
            logging.WARNING,
            event_type="LOGIN_FAILURE",
            outcome="failure",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            masked_identifier=masked_identifier,
            reason_code="invalid_credentials",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=GENERIC_AUTH_ERROR_MESSAGE,
        )
    except Exception as exc:
        # Jangan bocorkan detail internal atau keberadaan akun.
        log_security_event(
            security_logger,
            logging.ERROR,
            event_type="INTERNAL_ERROR",
            outcome="error",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            masked_identifier=masked_identifier,
            reason_code="login_processing_error",
            exc_info=(type(exc), exc, exc.__traceback__),
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=GENERIC_AUTH_ERROR_MESSAGE,
        )

    try:
        access_token = create_access_token({"sub": user.id, "role": user.role})
    except Exception as exc:
        # Kesalahan konfigurasi/token tidak boleh membocorkan detail sensitif.
        log_security_event(
            security_logger,
            logging.ERROR,
            event_type="INTERNAL_ERROR",
            outcome="error",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            user_id=user.id,
            role=user.role,
            masked_identifier=masked_identifier,
            reason_code="token_issue_error",
            exc_info=(type(exc), exc, exc.__traceback__),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Layanan autentikasi tidak tersedia.",
        )

    log_security_event(
        security_logger,
        logging.INFO,
        event_type="LOGIN_SUCCESS",
        outcome="success",
        endpoint=endpoint,
        client_ip=client_ip,
        request_id=request_id,
        user_id=user.id,
        role=user.role,
        masked_identifier=masked_identifier,
    )

    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        user=LoginUserResponse(
            id=user.id,
            name=user.name,
            role=user.role,
        ),
        must_change_password=bool(user.must_change_password),
    )


@router.post("/change-password", response_model=ChangePasswordResponse)
def change_password(
    request: Request,
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_for_password_change),
) -> ChangePasswordResponse:
    """Ganti password pengguna yang terautentikasi dan hapus flag `must_change_password`."""
    client_ip = get_client_ip(request)
    request_id = getattr(request.state, "request_id", None)
    endpoint = f"{request.method} {request.url.path}"

    if not verify_password(payload.current_password, current_user.password_hash):
        log_security_event(
            security_logger,
            logging.WARNING,
            event_type="PASSWORD_CHANGED",
            outcome="failure",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            user_id=current_user.id,
            role=current_user.role,
            reason_code="current_password_invalid",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password saat ini tidak valid.",
        )

    if payload.new_password != payload.confirm_password:
        log_security_event(
            security_logger,
            logging.WARNING,
            event_type="PASSWORD_CHANGED",
            outcome="failure",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            user_id=current_user.id,
            role=current_user.role,
            reason_code="password_confirmation_mismatch",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Konfirmasi password baru tidak cocok.",
        )

    if len(payload.new_password) < 8:
        log_security_event(
            security_logger,
            logging.WARNING,
            event_type="PASSWORD_CHANGED",
            outcome="failure",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            user_id=current_user.id,
            role=current_user.role,
            reason_code="password_policy_violation",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password baru minimal 8 karakter.",
        )

    if verify_password(payload.new_password, current_user.password_hash):
        log_security_event(
            security_logger,
            logging.WARNING,
            event_type="PASSWORD_CHANGED",
            outcome="failure",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            user_id=current_user.id,
            role=current_user.role,
            reason_code="password_reused",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password baru harus berbeda dari password saat ini.",
        )

    try:
        current_user.password_hash = hash_password(payload.new_password)
        current_user.must_change_password = False
        db.commit()
    except Exception as exc:
        db.rollback()
        log_security_event(
            security_logger,
            logging.ERROR,
            event_type="INTERNAL_ERROR",
            outcome="error",
            endpoint=endpoint,
            client_ip=client_ip,
            request_id=request_id,
            user_id=current_user.id,
            role=current_user.role,
            reason_code="password_update_error",
            exc_info=(type(exc), exc, exc.__traceback__),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Gagal memperbarui password.",
        )

    log_security_event(
        security_logger,
        logging.INFO,
        event_type="PASSWORD_CHANGED",
        outcome="success",
        endpoint=endpoint,
        client_ip=client_ip,
        request_id=request_id,
        user_id=current_user.id,
        role=current_user.role,
    )

    return ChangePasswordResponse(
        message="Password berhasil diperbarui.",
        must_change_password=False,
    )


@router.get("/me", response_model=UserProfileResponse, response_model_exclude_unset=True)
def me(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserProfileResponse:
    """Kembalikan profil pengguna yang sedang terautentikasi.

    Mahasiswa mendapat identitas akademik melalui compatibility adapter (read-only)
    agar tetap aman terhadap perbedaan skema DB yang terbukti/terdeteksi.
    Kaprodi hanya mendapat data dasar akun.
    """
    if current_user.role == "mahasiswa":
        try:
            student = load_student_profile_by_user_id(db, current_user.id)
        except StudentProfileCompatibilityError as exc:
            log_security_event(
                get_security_logger(),
                logging.ERROR,
                event_type="INTERNAL_ERROR",
                outcome="error",
                endpoint=f"{request.method} {request.url.path}",
                client_ip=get_client_ip(request),
                request_id=getattr(request.state, "request_id", None),
                user_id=current_user.id,
                role=current_user.role,
                reason_code="student_profile_schema_incompatible",
                exc_info=(type(exc), exc, exc.__traceback__),
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Profil mahasiswa belum dapat dimuat karena skema data belum kompatibel.",
            )

        if student is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Profil mahasiswa tidak ditemukan.",
            )

        photo_url = "/api/profile/photo/me" if student.profile_photo_path else None
        return UserProfileResponse(
            id=current_user.id,
            name=current_user.name,
            role=current_user.role,
            must_change_password=bool(current_user.must_change_password),
            student_number=student.student_number,
            full_name=student.full_name,
            study_program=student.study_program,
            faculty=student.faculty,
            cohort_year=student.cohort_year,
            date_of_birth=student.date_of_birth,
            profile_photo_url=photo_url,
        )

    return UserProfileResponse(
        id=current_user.id,
        name=current_user.name,
        role=current_user.role,
        must_change_password=bool(current_user.must_change_password),
        profile_photo_url=(
            "/api/kaprodi/profile/photo/me" if current_user.profile_photo_path else None
        ),
    )
