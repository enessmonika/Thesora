"""Service penyimpanan gambar kartu Ringkasan Akademik."""

from __future__ import annotations

import os
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

ALLOWED_CARD_KEYS = {"submission", "thesis", "supervisor", "progress"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_FILE_SIZE = 2 * 1024 * 1024  # 2 MB

# backend/app/services/ -> backend/
BACKEND_DIR = Path(__file__).resolve().parents[2]
STORAGE_DIR = BACKEND_DIR / "storage" / "academic_cards"


def validate_card_key(card_key: str) -> str:
    key = (card_key or "").strip().lower()
    if key not in ALLOWED_CARD_KEYS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Jenis kartu tidak valid.")
    return key


def _detect_image_type(data: bytes) -> tuple[str, str] | None:
    """Deteksi tipe gambar dari magic bytes. Return (mime, ext) atau None."""
    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return ("image/jpeg", ".jpg")
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return ("image/png", ".png")
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ("image/webp", ".webp")
    return None


async def read_and_validate_upload(file: UploadFile) -> tuple[bytes, str, str, str]:
    """Baca dan validasi file upload. Return (bytes, mime, ext, safe_original_name)."""
    if file is None or not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File gambar wajib diunggah.")

    content_type = (file.content_type or "").lower().strip()
    if content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tipe file tidak diizinkan. Gunakan JPEG, PNG, atau WebP.")

    data = await file.read(MAX_FILE_SIZE + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File gambar kosong.")
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ukuran file melebihi batas 2 MB.")

    detected = _detect_image_type(data)
    if detected is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Isi file bukan gambar JPEG/PNG/WebP yang valid.")
    mime, ext = detected
    if mime != content_type:
        # Tolak mismatch MIME vs isi file.
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Tipe file tidak sesuai dengan isi gambar.")

    # Sanitasi nama asli (hanya untuk metadata; tidak dipakai sebagai path).
    original = os.path.basename(file.filename).replace("\x00", "").strip() or f"image{ext}"
    original = original[:255]
    return data, mime, ext, original


def save_card_image(card_key: str, data: bytes, ext: str) -> str:
    """Simpan file ke storage dan return path relatif aman (posix)."""
    key = validate_card_key(card_key)
    target_dir = STORAGE_DIR / key
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{key}-{uuid.uuid4().hex}{ext}"
    target_path = (target_dir / filename).resolve()
    # Pastikan path tetap dalam direktori storage.
    if STORAGE_DIR.resolve() not in target_path.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Path file tidak valid.")
    target_path.write_bytes(data)
    rel = target_path.relative_to(BACKEND_DIR.resolve()).as_posix()
    return rel


def delete_storage_file(relative_path: str | None) -> None:
    """Hapus file storage secara aman (best-effort, hanya dalam STORAGE_DIR)."""
    if not relative_path:
        return
    try:
        candidate = (BACKEND_DIR / relative_path).resolve()
        storage_root = STORAGE_DIR.resolve()
        if storage_root == candidate or storage_root not in candidate.parents:
            return
        if candidate.is_file():
            candidate.unlink()
    except Exception:
        # Jangan gagalkan request utama karena cleanup.
        return


def resolve_storage_file(relative_path: str) -> Path:
    """Resolve path relatif storage dan pastikan aman."""
    candidate = (BACKEND_DIR / (relative_path or "")).resolve()
    storage_root = STORAGE_DIR.resolve()
    if storage_root != candidate and storage_root not in candidate.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Path file tidak valid.")
    if not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File gambar tidak ditemukan.")
    return candidate
