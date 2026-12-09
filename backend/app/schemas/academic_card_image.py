"""Schema respons gambar kartu Ringkasan Akademik."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class AcademicCardImageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    card_key: str
    image_url: str
    original_filename: str
    mime_type: str
    file_size: int
    updated_at: datetime
