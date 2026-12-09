from __future__ import annotations

import json
import logging

from app.core.security_logging import (
    JsonLineFormatter,
    _sanitize_value,
    ensure_request_id,
    mask_identifier,
)


def test_mask_email():
    assert mask_identifier("a@domain.com") == "*@domain.com"
    assert mask_identifier("alice@example.com") == "a***e@example.com"
    assert mask_identifier("  ALICE@EXAMPLE.COM  ") == "a***e@example.com"


def test_mask_nim():
    assert mask_identifier("1234567890") == "12******90"
    assert mask_identifier("1234") == "1**4"
    assert mask_identifier("12") == "**"
    assert mask_identifier("  12345  ") == "12*45"


def test_mask_invalid_or_empty():
    assert mask_identifier("") == "unknown"
    assert mask_identifier("   ") == "unknown"
    assert mask_identifier(None) == "unknown"


def test_json_formatter_outputs_valid_json():
    logger = logging.getLogger("test.json")
    record = logger.makeRecord("thesora.security", logging.INFO, __file__, 1, "LOGIN_SUCCESS", (), None)
    record.event = {
        "event_type": "LOGIN_SUCCESS",
        "severity": "INFO",
        "outcome": "success",
        "user_id": 1,
        "role": "mahasiswa",
        "masked_identifier": mask_identifier("mhs@example.com"),
        "client_ip": "127.0.0.1",
        "endpoint": "POST /api/auth/login",
        "request_id": "req-1",
    }
    line = JsonLineFormatter().format(record)
    obj = json.loads(line)
    assert obj["event_type"] == "LOGIN_SUCCESS"
    assert obj["user_id"] == 1
    assert obj["request_id"] == "req-1"
    assert "timestamp" in obj


def test_sanitize_redacts_sensitive_keys():
    sample = {
        "password": "secret",
        "password_hash": "hash",
        "authorization": "Bearer abc",
        "token": "jwt",
        "nested": {"db_password": "x", "ok": "y", "APP_SECRET": "z"},
    }
    sanitized = _sanitize_value(sample)
    assert sanitized["password"] == "[REDACTED]"
    assert sanitized["password_hash"] == "[REDACTED]"
    assert sanitized["authorization"] == "[REDACTED]"
    assert sanitized["token"] == "[REDACTED]"
    assert sanitized["nested"]["db_password"] == "[REDACTED]"
    assert sanitized["nested"]["APP_SECRET"] == "[REDACTED]"
    assert sanitized["nested"]["ok"] == "y"


class DummyState:
    pass


class DummyRequest:
    def __init__(self):
        self.state = DummyState()


def test_ensure_request_id_uses_safe_header():
    req = DummyRequest()
    rid = ensure_request_id(req, "req-123_ABC.test:1")
    assert rid == "req-123_ABC.test:1"
    assert req.state.request_id == rid


def test_ensure_request_id_rejects_invalid_header():
    req = DummyRequest()
    rid = ensure_request_id(req, "bad header with spaces\nand newline")
    assert rid != "bad header with spaces\nand newline"
    assert len(rid) >= 32
    assert req.state.request_id == rid
