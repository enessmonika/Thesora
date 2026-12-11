"""Routes profil akun Kaprodi (nama tampilan dan foto profil).

Endpoint di modul ini hanya dapat diakses oleh akun Kaprodi yang sedang login
dan selalu memakai identitas dari token, bukan ID dari request. Foto disimpan
terpisah dari `students.profile_photo_path`; referensinya ada di
`users.profile_photo_path` milik akun Kaprodi sendiri.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import require_kaprodi
from app.core.database import get_db
from app.core.security import hash_password, verify_password
from app.models.user import User
from app.schemas.kaprodi_profile import KaprodiProfileResponse, KaprodiProfileUpdate
from app.services.profile_photo_service import (
    delete_storage_file,
    read_and_validate_upload,
    resolve_storage_file,
    save_profile_photo,
)

router = APIRouter(prefix="/api/kaprodi/profile", tags=["kaprodi-profile"])
logger = logging.getLogger(__name__)

PROFILE_PHOTO_URL = "/api/kaprodi/profile/photo/me"


def _profile_response(user: User) -> KaprodiProfileResponse:
    return KaprodiProfileResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        nip=user.nip,
        role=user.role,
        profile_photo_url=PROFILE_PHOTO_URL if user.profile_photo_path else None,
    )


@router.get("", response_model=KaprodiProfileResponse)
def get_kaprodi_profile(
    current_user: User = Depends(require_kaprodi),
) -> KaprodiProfileResponse:
    """Ambil profil akun Kaprodi yang sedang login."""
    return _profile_response(current_user)


@router.put("", response_model=KaprodiProfileResponse)
def update_kaprodi_profile(
    payload: KaprodiProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> KaprodiProfileResponse:
    """Perbarui profil + optional password Kaprodi yang sedang login, atomik.

    Identitas akun dari token, bukan request. Bila `new_password` kosong,
    current/confirm password diabaikan dan password_hash tidak diubah.
    Hanya name/nip/email/password_hash yang dapat berubah; role + flag lain tidak.
    """
    if current_user.role != "kaprodi":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Endpoint ini hanya untuk akun Kaprodi.")

    name = " ".join(payload.name.split())
    nip = payload.nip.strip()
    email = payload.email.strip().lower()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Nama tampilan tidak boleh kosong.")

    # Validasi semua sebelum mutasi. Password baru kosong = tidak mengubah password.
    password_change_requested = payload.new_password != ""
    new_password_hash: str | None = None
    if password_change_requested:
        if not verify_password(payload.current_password, current_user.password_hash):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password saat ini tidak valid.")
        if payload.new_password != payload.confirm_password:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Konfirmasi password baru tidak cocok.")
        if len(payload.new_password) < 8:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password baru minimal 8 karakter.")
        if verify_password(payload.new_password, current_user.password_hash):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password baru harus berbeda dari password saat ini.")
        new_password_hash = hash_password(payload.new_password)

    duplicate_nip = db.execute(select(User.id).where(User.nip == nip, User.id != current_user.id)).scalar_one_or_none()
    if duplicate_nip is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="NIP sudah digunakan oleh akun lain.")

    duplicate_email = db.execute(select(User.id).where(User.email == email, User.id != current_user.id)).scalar_one_or_none()
    if duplicate_email is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email sudah digunakan oleh akun lain.")

    current_user.name = name
    current_user.nip = nip
    current_user.email = email
    if new_password_hash is not None:
        current_user.password_hash = new_password_hash
    try:
        db.add(current_user)
        db.commit()
        db.refresh(current_user)
    except IntegrityError as exc:
        db.rollback()
        logger.warning("NIP/email bentrok saat menyimpan profil kaprodi user_id=%s", current_user.id)
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="NIP atau email sudah digunakan oleh akun lain.") from exc
    except Exception:
        db.rollback()
        logger.exception("Gagal menyimpan profil kaprodi user_id=%s", current_user.id)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Gagal menyimpan profil. Silakan coba lagi.") from None

    return _profile_response(current_user)

@router.post("/photo")
async def upload_kaprodi_profile_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
):
    """Upload/ganti foto profil Kaprodi yang sedang login (permanen)."""
    data, _mime, ext, _original = await read_and_validate_upload(file)

    old_path = current_user.profile_photo_path
    new_path = save_profile_photo(current_user.id, data, ext)

    try:
        current_user.profile_photo_path = new_path
        db.add(current_user)
        db.commit()
        db.refresh(current_user)
    except Exception:
        db.rollback()
        # Hapus file baru agar tidak menjadi orphan jika DB gagal.
        delete_storage_file(new_path)
        logger.exception("Gagal menyimpan foto profil kaprodi user_id=%s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Gagal menyimpan foto profil.",
        ) from None

    # Hapus foto lama hanya setelah DB berhasil commit.
    if old_path and old_path != new_path:
        delete_storage_file(old_path)

    return {
        "message": "Foto profil berhasil disimpan.",
        "profile_photo_url": PROFILE_PHOTO_URL,
    }


@router.get("/photo/me")
def get_my_kaprodi_profile_photo(
    current_user: User = Depends(require_kaprodi),
):
    """Ambil file foto profil Kaprodi yang sedang login."""
    if not current_user.profile_photo_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Foto profil belum tersedia.")
    path = resolve_storage_file(current_user.profile_photo_path)
    return FileResponse(path, headers={"Cache-Control": "no-store"})
