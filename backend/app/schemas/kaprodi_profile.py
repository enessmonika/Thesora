"""Schema profil akun Kaprodi."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator


class KaprodiProfileUpdate(BaseModel):
    """Payload perubahan profil Kaprodi.

    `role`, `password_hash`, dan `id` tidak termasuk dalam payload sehingga
    tidak dapat diubah lewat endpoint ini (`extra="forbid"` menolak field asing).
    """

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=150)
    nip: str = Field(min_length=1, max_length=50)
    email: str = Field(min_length=1, max_length=191)

    # Optional Kaprodi profile password change. Blank new_password means no change.
    current_password: str = ""
    new_password: str = ""
    confirm_password: str = ""

    @field_validator("name", "nip")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Field tidak boleh kosong.")
        return normalized

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        local, sep, domain = normalized.partition("@")
        if not local or not sep or not domain or "." not in domain or any(ch.isspace() for ch in normalized):
            raise ValueError("Email harus valid.")
        return normalized


class KaprodiProfileResponse(BaseModel):
    id: int
    name: str
    email: str
    nip: str | None = None
    role: str
    profile_photo_url: str | None = None
