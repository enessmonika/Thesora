from __future__ import annotations

from unittest.mock import patch

from app.services.auth_service import AuthenticationError, GENERIC_AUTH_ERROR_MESSAGE


def _fail_auth(*args, **kwargs):
    raise AuthenticationError(GENERIC_AUTH_ERROR_MESSAGE)


def test_ip_identifier_limit_returns_429_on_6th(app_client):
    client, _app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=_fail_auth):
        statuses = []
        for i in range(6):
            resp = client.post("/api/auth/login", json={"identifier": "same@example.com", "password": "wrongpass"})
            statuses.append(resp.status_code)

    assert statuses[:5] == [401, 401, 401, 401, 401]
    assert statuses[5] == 429
    assert resp.json()["detail"] == "Terlalu banyak percobaan login. Silakan coba lagi nanti."
    assert resp.headers.get("retry-after") is not None


def test_ip_identifier_limit_isolated_per_identifier(app_client):
    client, _app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=_fail_auth):
        for _ in range(5):
            client.post("/api/auth/login", json={"identifier": "a@example.com", "password": "wrongpass"})
        blocked = client.post("/api/auth/login", json={"identifier": "a@example.com", "password": "wrongpass"})
        other = client.post("/api/auth/login", json={"identifier": "b@example.com", "password": "wrongpass"})

    assert blocked.status_code == 429
    assert other.status_code == 401


def test_ip_total_limit_returns_429_on_31st(app_client):
    client, _app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=_fail_auth):
        statuses = []
        for i in range(31):
            resp = client.post(
                "/api/auth/login",
                json={"identifier": f"user{i}@example.com", "password": "wrongpass"},
            )
            statuses.append(resp.status_code)
            if resp.status_code == 429:
                break

    assert statuses.count(401) == 30
    assert statuses[-1] == 429


def test_rate_limit_counter_resets_between_tests(app_client):
    # If isolation works, this test starts fresh even after previous 429 tests.
    client, _app, _db = app_client
    with patch("app.api.routes.auth.authenticate_user", side_effect=_fail_auth):
        resp = client.post("/api/auth/login", json={"identifier": "fresh@example.com", "password": "wrongpass"})
    assert resp.status_code == 401

