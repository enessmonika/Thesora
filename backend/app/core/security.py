"""Utilitas keamanan autentikasi Thesora.

Menyediakan hashing password Argon2id dan JWT Bearer Token (HS256).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import settings

# Argon2id hasher sesuai keputusan teknis proyek.
password_hash = PasswordHash((Argon2Hasher(),))

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30
_PLACEHOLDER_SECRETS = {"", "<ISI_SECRET_ANDA>", "changeme", "secret", "your-secret-key"}
MIN_SECRET_BYTES = 32


def _get_validated_secret() -> str:
    """Ambil APP_SECRET dari konfigurasi dan validasi persyaratan keamanan HS256."""
    secret = settings.app_secret
    if secret is None:
        raise ValueError("Konfigurasi APP_SECRET tidak valid.")

    normalized = secret.strip()
    if normalized == "" or normalized in _PLACEHOLDER_SECRETS:
        raise ValueError("Konfigurasi APP_SECRET belum diatur dengan benar.")

    if len(secret.encode("utf-8")) < MIN_SECRET_BYTES:
        raise ValueError("Konfigurasi APP_SECRET tidak memenuhi persyaratan keamanan.")

    return secret


def hash_password(password: str) -> str:
    """Hash password plaintext menggunakan Argon2id."""
    if not isinstance(password, str) or password == "":
        raise ValueError("Password tidak boleh kosong.")
    return password_hash.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifikasi password plaintext terhadap hash Argon2id."""
    if not isinstance(plain_password, str) or not isinstance(hashed_password, str):
        return False
    if plain_password == "" or hashed_password == "":
        return False
    try:
        return password_hash.verify(plain_password, hashed_password)
    except Exception:
        # Hash tidak valid/format tidak dikenali -> anggap gagal verifikasi.
        return False


def create_access_token(data: dict[str, Any]) -> str:
    """Buat JWT access token dengan klaim sub, role, iat, exp."""
    if not isinstance(data, dict):
        raise ValueError("Data token harus berupa dictionary.")

    subject = data.get("sub")
    role = data.get("role")
    if subject is None or role is None:
        raise ValueError("Klaim 'sub' dan 'role' wajib ada.")
    if role not in {"mahasiswa", "kaprodi"}:
        raise ValueError("Role token tidak valid.")

    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)

    payload: dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "iat": now,
        "exp": expire,
    }

    secret = _get_validated_secret()
    return jwt.encode(payload, secret, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode dan verifikasi JWT access token.

    Menolak token kedaluwarsa, signature tidak valid, atau klaim wajib tidak lengkap.
    """
    if not isinstance(token, str) or token.strip() == "":
        raise ValueError("Token tidak boleh kosong.")

    secret = _get_validated_secret()
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "role", "iat", "exp"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise ValueError("Token kedaluwarsa.") from exc
    except jwt.InvalidTokenError as exc:
        raise ValueError("Token tidak valid.") from exc

    role = payload.get("role")
    if role not in {"mahasiswa", "kaprodi"}:
        raise ValueError("Role token tidak valid.")

    # Normalisasi sub sebagai string.
    payload["sub"] = str(payload["sub"])
    return payload
