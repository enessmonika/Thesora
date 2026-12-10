"""Schema autentikasi untuk request dan response API."""

from __future__ import annotations

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    """Request login.

    `identifier` adalah NIM untuk mahasiswa atau NIP untuk kaprodi.
    """

    identifier: str = Field(min_length=1)
    password: str = Field(min_length=1)


class LoginUserResponse(BaseModel):
    """Informasi dasar user yang boleh dikembalikan ke frontend."""

    id: int
    name: str
    role: str


class LoginResponse(BaseModel):
    """Response login sukses."""

    access_token: str
    token_type: str = "bearer"
    user: LoginUserResponse
    must_change_password: bool


class ChangePasswordRequest(BaseModel):
    """Request perubahan password."""

    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=1)
    confirm_password: str = Field(min_length=1)


class ChangePasswordResponse(BaseModel):
    """Response perubahan password tanpa informasi sensitif."""

    message: str
    must_change_password: bool


class UserProfileResponse(BaseModel):
    """Profil pengguna yang sedang login.

    Field mahasiswa hanya diisi untuk role `mahasiswa`; untuk `kaprodi`
    field tersebut tidak disertakan dalam response.
    """

    id: int
    name: str
    role: str
    must_change_password: bool
    student_number: str | None = None
    full_name: str | None = None
    study_program: str | None = None
    faculty: str | None = None
    cohort_year: int | str | None = None
    date_of_birth: str | None = None
    profile_photo_url: str | None = None
