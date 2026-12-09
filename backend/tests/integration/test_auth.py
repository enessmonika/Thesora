from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from app.services.auth_service import AuthenticationError, GENERIC_AUTH_ERROR_MESSAGE


def test_login_mahasiswa_success(app_client):
    client, app, _db = app_client
    user = SimpleNamespace(id=10, name="Mhs", role="mahasiswa", must_change_password=False)

    with patch("app.api.routes.auth.authenticate_user", return_value=user), patch(
        "app.api.routes.auth.create_access_token", return_value="test.jwt.token"
    ):
        resp = client.post("/api/auth/login", json={"identifier": "12345678", "password": "PasswordKuat123!"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["access_token"] == "test.jwt.token"
    assert body["token_type"] == "bearer"
    assert body["user"]["id"] == 10
    assert body["user"]["role"] == "mahasiswa"
    assert body["must_change_password"] is False


def test_login_kaprodi_success(app_client):
    client, app, _db = app_client
    user = SimpleNamespace(id=20, name="Kaprodi", role="kaprodi", must_change_password=True)

    with patch("app.api.routes.auth.authenticate_user", return_value=user), patch(
        "app.api.routes.auth.create_access_token", return_value="test.jwt.token"
    ):
        resp = client.post("/api/auth/login", json={"identifier": "kaprodi@example.com", "password": "PasswordKuat123!"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["user"]["role"] == "kaprodi"
    assert body["must_change_password"] is True


def test_login_wrong_password_generic_error(app_client):
    client, app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)):
        resp = client.post("/api/auth/login", json={"identifier": "12345678", "password": "salah"})

    assert resp.status_code == 401
    assert resp.json() == {"detail": GENERIC_AUTH_ERROR_MESSAGE}


def test_login_identifier_not_found_generic_error(app_client):
    client, app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)):
        resp = client.post("/api/auth/login", json={"identifier": "tidakada@example.com", "password": "salah"})

    assert resp.status_code == 401
    assert resp.json() == {"detail": GENERIC_AUTH_ERROR_MESSAGE}


def test_login_inactive_account_generic_error(app_client):
    client, app, _db = app_client
    # service treats inactive as auth error (generic)
    with patch("app.api.routes.auth.authenticate_user", side_effect=AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)):
        resp = client.post("/api/auth/login", json={"identifier": "12345678", "password": "PasswordKuat123!"})

    assert resp.status_code == 401
    assert resp.json() == {"detail": GENERIC_AUTH_ERROR_MESSAGE}


def test_login_empty_identifier_validation_error(app_client):
    client, app, _db = app_client
    resp = client.post("/api/auth/login", json={"identifier": "", "password": "PasswordKuat123!"})
    assert resp.status_code == 422
