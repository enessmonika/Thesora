"""Routes pengelolaan gambar kartu Ringkasan Akademik."""

from __future__ import annotations

import os

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, require_kaprodi
from app.core.database import get_db
from app.models.academic_card_image import AcademicCardImage, ALLOWED_CARD_KEYS
from app.models.user import User
from app.schemas.academic_card_image import AcademicCardImageResponse
from app.services.academic_card_image_service import (
    delete_storage_file,
    read_and_validate_upload,
    resolve_storage_file,
    save_card_image,
    validate_card_key,
)

router = APIRouter(prefix="/api/academic-card-images", tags=["academic-card-images"])


def _to_response(row: AcademicCardImage) -> AcademicCardImageResponse:
    return AcademicCardImageResponse(
        card_key=row.card_key,
        image_url=f"/api/academic-card-images/{row.card_key}/file?v={int(row.updated_at.timestamp())}",
        original_filename=row.original_filename,
        mime_type=row.mime_type,
        file_size=row.file_size,
        updated_at=row.updated_at,
    )


@router.get("", response_model=list[AcademicCardImageResponse])
def list_academic_card_images(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[AcademicCardImageResponse]:
    """Ambil metadata gambar aktif untuk 4 kartu (mahasiswa/kaprodi terautentikasi)."""
    stmt = select(AcademicCardImage).where(AcademicCardImage.card_key.in_(ALLOWED_CARD_KEYS))
    rows = db.execute(stmt).scalars().all()
    by_key = {row.card_key: row for row in rows}
    # Urutan stabil sesuai spec.
    ordered = ["submission", "thesis", "supervisor", "progress"]
    return [_to_response(by_key[k]) for k in ordered if k in by_key]


@router.get("/{card_key}/file")
def get_academic_card_image_file(
    card_key: str,
    db: Session = Depends(get_db),
):
    """Sajikan file gambar kartu berdasarkan card_key.

    Endpoint ini publik (hanya untuk 4 key kartu yang dikenal) agar bisa dipakai
    langsung sebagai src <img>. Path file tidak pernah diambil dari input user.
    """
    key = validate_card_key(card_key)
    stmt = select(AcademicCardImage).where(AcademicCardImage.card_key == key)
    row = db.execute(stmt).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gambar kartu belum diunggah.")
    path = resolve_storage_file(row.image_path)
    return FileResponse(path=path, media_type=row.mime_type, filename=path.name)


@router.post("/{card_key}", response_model=AcademicCardImageResponse)
async def upload_academic_card_image(
    card_key: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> AcademicCardImageResponse:
    """Unggah/ganti gambar kartu. Hanya Kaprodi (divalidasi backend)."""
    key = validate_card_key(card_key)
    data, mime, ext, original_name = await read_and_validate_upload(file)

    stmt = select(AcademicCardImage).where(AcademicCardImage.card_key == key)
    existing = db.execute(stmt).scalar_one_or_none()
    old_path = existing.image_path if existing else None

    # Simpan file baru dulu; DB diupdate setelahnya. File lama dihapus setelah commit.
    new_path = save_card_image(key, data, ext)

    try:
        if existing is None:
            row = AcademicCardImage(
                card_key=key,
                image_path=new_path,
                original_filename=original_name,
                mime_type=mime,
                file_size=len(data),
                uploaded_by=current_user.id,
            )
            db.add(row)
            db.flush()
            db.refresh(row)
        else:
            existing.image_path = new_path
            existing.original_filename = original_name
            existing.mime_type = mime
            existing.file_size = len(data)
            existing.uploaded_by = current_user.id
            db.flush()
            db.refresh(existing)
            row = existing

        db.commit()
        db.refresh(row)
    except Exception:
        db.rollback()
        # Upload baru gagal disimpan ke DB -> hapus file baru, pertahankan file lama.
        delete_storage_file(new_path)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Gagal menyimpan metadata gambar.")

    # Commit sukses: hapus file lama (best-effort). Jika gagal, file lama hanya yatim (aman).
    if old_path and old_path != new_path:
        delete_storage_file(old_path)

    return _to_response(row)


@router.delete("/{card_key}")
def delete_academic_card_image(
    card_key: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_kaprodi),
) -> dict:
    """Hapus gambar kartu (hanya Kaprodi)."""
    key = validate_card_key(card_key)
    stmt = select(AcademicCardImage).where(AcademicCardImage.card_key == key)
    row = db.execute(stmt).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gambar kartu belum diunggah.")
    old_path = row.image_path
    try:
        db.delete(row)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Gagal menghapus gambar kartu.")
    delete_storage_file(old_path)
    return {"status": "ok", "card_key": key}

