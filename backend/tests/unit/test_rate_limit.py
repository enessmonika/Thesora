from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.core.rate_limit import enforce_login_identifier_limit, normalize_login_identifier


class DummyClient:
    def __init__(self, host: str):
        self.host = host


class DummyRequest:
    def __init__(self, host: str = "127.0.0.1", path: str = "/api/auth/login"):
        self.client = DummyClient(host)
        self.state = SimpleNamespace(request_id="test-request-id")
        self.method = "POST"
        self.url = SimpleNamespace(path=path)


def test_normalize_email_trim_lowercase():
    assert normalize_login_identifier("  USER@Example.COM  ") == "user@example.com"


def test_normalize_nim_trim_only():
    assert normalize_login_identifier("  12345678  ") == "12345678"


def test_identifier_limit_blocks_on_6th_attempt_same_ip_identifier(isolated_settings):
    request = DummyRequest(host="10.0.0.1")
    for _ in range(5):
        enforce_login_identifier_limit(request, "mhs@example.com")  # should pass

    with pytest.raises(HTTPException) as exc:
        enforce_login_identifier_limit(request, "mhs@example.com")
    assert exc.value.status_code == 429
    assert exc.value.detail == "Terlalu banyak percobaan login. Silakan coba lagi nanti."
    assert exc.value.headers is not None
    assert "Retry-After" in exc.value.headers


def test_identifier_limit_isolated_by_identifier(isolated_settings):
    request = DummyRequest(host="10.0.0.2")
    for _ in range(5):
        enforce_login_identifier_limit(request, "user-a@example.com")

    # Different identifier on same IP should still be allowed (identifier counter separate)
    enforce_login_identifier_limit(request, "user-b@example.com")


def test_identifier_limit_isolated_by_ip(isolated_settings):
    req_a = DummyRequest(host="10.0.0.3")
    req_b = DummyRequest(host="10.0.0.4")
    for _ in range(5):
        enforce_login_identifier_limit(req_a, "same@example.com")

    # Same identifier but different IP should be allowed
    enforce_login_identifier_limit(req_b, "same@example.com")


def test_identifier_limit_email_normalization_shares_counter(isolated_settings):
    request = DummyRequest(host="10.0.0.5")
    for _ in range(5):
        enforce_login_identifier_limit(request, "User@Example.com")

    with pytest.raises(HTTPException) as exc:
        enforce_login_identifier_limit(request, "  user@example.com  ")
    assert exc.value.status_code == 429
