"""Routes profil mahasiswa (foto profil)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.dependencies import require_mahasiswa
from app.core.database import get_db
from app.models.student import Student
from app.models.user import User
from app.services.profile_photo_service import (
    delete_storage_file,
    read_and_validate_upload,
    resolve_storage_file,
    save_profile_photo,
)

router = APIRouter(prefix="/api/profile", tags=["profile"])
logger = logging.getLogger(__name__)


def _get_student_or_404(db: Session, user: User) -> Student:
    student = db.query(Student).filter(Student.user_id == user.id).first()
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profil mahasiswa tidak ditemukan.")
    return student


@router.post("/photo")
async def upload_profile_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
):
    """Upload/ganti foto profil mahasiswa yang sedang login (permanen)."""
    student = _get_student_or_404(db, current_user)
    data, _mime, ext, _original = await read_and_validate_upload(file)

    old_path = student.profile_photo_path
    new_path = save_profile_photo(current_user.id, data, ext)

    try:
        student.profile_photo_path = new_path
        db.add(student)
        db.commit()
        db.refresh(student)
    except Exception:
        db.rollback()
        # Hapus file baru agar tidak jadi orphan jika DB gagal.
        delete_storage_file(new_path)
        logger.exception("Gagal menyimpan referensi foto profil user_id=%s", current_user.id)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Gagal menyimpan foto profil.")

    # Hapus foto lama hanya setelah DB berhasil commit.
    if old_path and old_path != new_path:
        delete_storage_file(old_path)

    return {
        "message": "Foto profil berhasil disimpan.",
        "profile_photo_url": "/api/profile/photo/me",
    }


@router.get("/photo/me")
def get_my_profile_photo(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_mahasiswa),
):
    """Ambil file foto profil mahasiswa yang sedang login."""
    student = _get_student_or_404(db, current_user)
    if not student.profile_photo_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Foto profil belum tersedia.")
    path = resolve_storage_file(student.profile_photo_path)
    # FileResponse akan set content-type berdasarkan ekstensi.
    # no-store mencegah browser menyajikan foto profil lama setelah upload.
    return FileResponse(path, headers={"Cache-Control": "no-store"})
