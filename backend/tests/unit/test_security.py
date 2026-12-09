from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.core import config as config_module
from app.core.security import (
    ALGORITHM,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_hash_and_verify_password_success(isolated_settings):
    hashed = hash_password("PasswordKuat123!")
    assert isinstance(hashed, str)
    assert hashed != "PasswordKuat123!"
    assert verify_password("PasswordKuat123!", hashed) is True


def test_verify_password_wrong_password(isolated_settings):
    hashed = hash_password("PasswordKuat123!")
    assert verify_password("PasswordSalah123!", hashed) is False


def test_verify_password_empty_or_invalid_input(isolated_settings):
    hashed = hash_password("PasswordKuat123!")
    assert verify_password("", hashed) is False
    assert verify_password("PasswordKuat123!", "") is False
    assert verify_password(None, hashed) is False  # type: ignore[arg-type]


def test_hash_password_empty_raises(isolated_settings):
    with pytest.raises(ValueError):
        hash_password("")


def test_jwt_valid_roundtrip(isolated_settings):
    token = create_access_token({"sub": 123, "role": "mahasiswa"})
    payload = decode_access_token(token)
    assert payload["sub"] == "123"
    assert payload["role"] == "mahasiswa"
    assert "iat" in payload
    assert "exp" in payload


def test_jwt_invalid_signature(isolated_settings):
    token = create_access_token({"sub": 1, "role": "kaprodi"})
    with pytest.raises(ValueError):
        decode_access_token(token + "tampered")


def test_jwt_expired(isolated_settings):
    now = datetime.now(timezone.utc)
    payload = {
        "sub": "1",
        "role": "mahasiswa",
        "iat": now - timedelta(minutes=60),
        "exp": now - timedelta(minutes=1),
    }
    token = jwt.encode(payload, config_module.settings.app_secret, algorithm=ALGORITHM)
    with pytest.raises(ValueError):
        decode_access_token(token)


def test_jwt_missing_claims(isolated_settings):
    now = datetime.now(timezone.utc)
    payload = {"sub": "1", "iat": now, "exp": now + timedelta(minutes=5)}  # missing role
    token = jwt.encode(payload, config_module.settings.app_secret, algorithm=ALGORITHM)
    with pytest.raises(ValueError):
        decode_access_token(token)


def test_jwt_invalid_role_rejected(isolated_settings):
    with pytest.raises(ValueError):
        create_access_token({"sub": 1, "role": "admin"})
