from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import patch

from app.services.auth_service import AuthenticationError, GENERIC_AUTH_ERROR_MESSAGE
from tests.conftest import FakeScalarResult, make_user


def _read_events(log_file_path):
    if not log_file_path.exists():
        return []
    events = []
    for line in log_file_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        events.append(json.loads(line))
    return events


def _has_event(events, event_type, **fields):
    for e in events:
        if e.get("event_type") != event_type:
            continue
        if all(e.get(k) == v for k, v in fields.items()):
            return e
    return None


def test_login_failure_emits_event(app_client, log_file_path):
    client, _app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)):
        resp = client.post("/api/auth/login", json={"identifier": "User@Example.com", "password": "wrongpass"})

    assert resp.status_code == 401
    events = _read_events(log_file_path)
    ev = _has_event(events, "LOGIN_FAILURE", outcome="failure")
    assert ev is not None
    assert ev["endpoint"] == "POST /api/auth/login"
    assert ev["masked_identifier"] == "u**r@example.com"
    assert ev["request_id"]
    assert "wrongpass" not in json.dumps(events)


def test_login_success_emits_event(app_client, log_file_path):
    client, _app, _db = app_client
    user = SimpleNamespace(id=10, name="Mhs", role="mahasiswa", must_change_password=False)
    with patch("app.api.routes.auth.authenticate_user", return_value=user), patch(
        "app.api.routes.auth.create_access_token", return_value="jwt.test.token"
    ):
        resp = client.post("/api/auth/login", json={"identifier": "12345678", "password": "PasswordKuat123!"})

    assert resp.status_code == 200
    events = _read_events(log_file_path)
    ev = _has_event(events, "LOGIN_SUCCESS", outcome="success", user_id=10, role="mahasiswa")
    assert ev is not None
    assert ev["masked_identifier"] == "12****78"
    joined = json.dumps(events)
    assert "jwt.test.token" not in joined
    assert "PasswordKuat123!" not in joined


def test_login_rate_limited_emits_event(app_client, log_file_path):
    client, _app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)):
        for _ in range(5):
            client.post("/api/auth/login", json={"identifier": "limit@example.com", "password": "wrongpass"})
        resp = client.post("/api/auth/login", json={"identifier": "limit@example.com", "password": "wrongpass"})

    assert resp.status_code == 429
    events = _read_events(log_file_path)
    ev = _has_event(events, "LOGIN_RATE_LIMITED", reason_code="rate_limit_ip_identifier")
    assert ev is not None
    assert ev["limit_scope"] == "ip_identifier"
    assert ev["masked_identifier"] == "l***t@example.com"


def test_token_invalid_emits_event(app_client, log_file_path):
    client, _app, _db = app_client
    with patch("app.api.dependencies.decode_access_token", side_effect=ValueError("invalid")):
        resp = client.get("/api/auth/me", headers={"Authorization": "Bearer badtoken"})

    assert resp.status_code == 401
    events = _read_events(log_file_path)
    ev = _has_event(events, "TOKEN_INVALID")
    assert ev is not None
    joined = json.dumps(events)
    assert "badtoken" not in joined
    assert "Bearer badtoken" not in joined


def test_access_denied_role_mismatch_emits_event(app_client, log_file_path):
    client, _app, fake_db = app_client
    user = make_user(user_id=2, role="mahasiswa", is_active=True, must_change_password=False)
    fake_db.execute_result = FakeScalarResult(user)
    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "2", "role": "mahasiswa"}):
        resp = client.get("/api/kaprodi/thesis-submissions", headers={"Authorization": "Bearer valid"})

    assert resp.status_code == 403
    events = _read_events(log_file_path)
    ev = _has_event(events, "ACCESS_DENIED", reason_code="role_forbidden")
    assert ev is not None
    assert ev["user_id"] == 2


def test_password_changed_emits_event(app_client, log_file_path):
    client, _app, fake_db = app_client
    user = make_user(user_id=5, role="kaprodi", is_active=True, must_change_password=True)
    fake_db.execute_result = FakeScalarResult(user)

    with patch("app.api.dependencies.decode_access_token", return_value={"sub": "5", "role": "kaprodi"}), \
         patch("app.api.routes.auth.verify_password", side_effect=[True, False]), \
         patch("app.api.routes.auth.hash_password", return_value="new-hash"):
        resp = client.post(
            "/api/auth/change-password",
            headers={"Authorization": "Bearer valid"},
            json={
                "current_password": "OldPassword123!",
                "new_password": "NewPassword123!",
                "confirm_password": "NewPassword123!",
            },
        )

    assert resp.status_code == 200
    events = _read_events(log_file_path)
    ev = _has_event(events, "PASSWORD_CHANGED", outcome="success", user_id=5)
    assert ev is not None
    joined = json.dumps(events)
    assert "OldPassword123!" not in joined
    assert "NewPassword123!" not in joined
    assert "new-hash" not in joined
