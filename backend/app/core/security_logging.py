"""Security logging terpusat untuk backend Thesora.

Menggunakan Python standard library (logging) dengan format JSON Lines.
Jangan mencatat password/token/secret/authorization header/data sensitif.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

from app.core.config import settings

SECURITY_LOGGER_NAME = "thesora.security"
APP_LOGGER_NAME = "thesora.app"

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
_SENSITIVE_KEY_FRAGMENTS = (
    "password",
    "token",
    "authorization",
    "secret",
    "db_password",
    "database_url",
    "cookie",
)

_CONFIGURED_FLAG = "_thesora_logging_configured"


class JsonLineFormatter(logging.Formatter):
    """Formatter JSON Lines (satu objek JSON per baris)."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "severity": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        event = getattr(record, "event", None)
        if isinstance(event, dict):
            payload.update(event)

        # Jangan sertakan argumen mentah; event dict harus sudah disanitasi.
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)

        return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def _contains_sensitive_key(name: str) -> bool:
    lowered = name.lower()
    return any(fragment in lowered for fragment in _SENSITIVE_KEY_FRAGMENTS)


def _sanitize_value(value: Any) -> Any:
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, dict):
        sanitized: dict[str, Any] = {}
        for key, item in value.items():
            key_str = str(key)
            if _contains_sensitive_key(key_str):
                sanitized[key_str] = "[REDACTED]"
            else:
                sanitized[key_str] = _sanitize_value(item)
        return sanitized
    if isinstance(value, (list, tuple, set)):
        return [_sanitize_value(item) for item in value]
    return str(type(value).__name__)


def mask_identifier(identifier: str | None) -> str:
    """Samarkan identifier pengguna (email/NIM) untuk logging.

    - Email: trim + lowercase lalu mask local-part dan tampilkan domain.
    - NIM: trim lalu tampilkan sebagian awal/akhir.
    - Kosong/invalid: nilai anonim aman.
    """
    if not isinstance(identifier, str):
        return "unknown"

    normalized = identifier.strip()
    if normalized == "":
        return "unknown"

    if "@" in normalized:
        email = normalized.lower()
        local, _, domain = email.partition("@")
        if not local or not domain:
            return "***@invalid"
        if len(local) <= 1:
            masked_local = "*"
        elif len(local) == 2:
            masked_local = local[0] + "*"
        else:
            masked_local = local[0] + ("*" * min(3, len(local) - 2)) + local[-1]
        return f"{masked_local}@{domain}"

    # NIM / identifier non-email
    if len(normalized) <= 2:
        return "*" * len(normalized)
    if len(normalized) <= 4:
        return normalized[0] + ("*" * (len(normalized) - 2)) + normalized[-1]
    return normalized[:2] + ("*" * (len(normalized) - 4)) + normalized[-2:]


def get_client_ip(request: Any) -> str | None:
    """Ambil IP client dari koneksi langsung request (tanpa X-Forwarded-For)."""
    client = getattr(request, "client", None)
    host = getattr(client, "host", None)
    if isinstance(host, str) and host.strip():
        return host.strip()
    return None


def get_request_id(request: Any) -> str:
    """Ambil request ID yang sudah divalidasi dari request.state, atau buat baru."""
    state = getattr(request, "state", None)
    existing = getattr(state, "request_id", None)
    if isinstance(existing, str) and _REQUEST_ID_RE.fullmatch(existing):
        return existing
    return generate_request_id()


def generate_request_id() -> str:
    return str(uuid.uuid4())


def ensure_request_id(request: Any, header_value: str | None = None) -> str:
    """Pastikan request.state.request_id terisi dengan ID aman.

    Header client hanya dipakai bila lolos validasi format/panjang.
    """
    candidate = header_value.strip() if isinstance(header_value, str) else ""
    request_id = candidate if _REQUEST_ID_RE.fullmatch(candidate) else generate_request_id()
    try:
        request.state.request_id = request_id
    except Exception:
        # Jika state tidak bisa diset, tetap kembalikan request_id yang aman.
        pass
    return request_id


def _build_event(
    *,
    event_type: str,
    severity: str,
    outcome: str,
    endpoint: str | None = None,
    client_ip: str | None = None,
    request_id: str | None = None,
    user_id: int | str | None = None,
    role: str | None = None,
    masked_identifier: str | None = None,
    reason_code: str | None = None,
    **extra: Any,
) -> dict[str, Any]:
    event: dict[str, Any] = {
        "event_type": event_type,
        "severity": severity,
        "outcome": outcome,
    }
    if endpoint is not None:
        event["endpoint"] = endpoint
    if client_ip is not None:
        event["client_ip"] = client_ip
    if request_id is not None:
        event["request_id"] = request_id
    if user_id is not None:
        event["user_id"] = user_id
    if role is not None:
        event["role"] = role
    if masked_identifier is not None:
        event["masked_identifier"] = masked_identifier
    if reason_code is not None:
        event["reason_code"] = reason_code

    for key, value in extra.items():
        if _contains_sensitive_key(key):
            continue
        event[key] = _sanitize_value(value)
    return event


def log_security_event(
    logger: logging.Logger,
    level: int,
    *,
    event_type: str,
    outcome: str,
    endpoint: str | None = None,
    client_ip: str | None = None,
    request_id: str | None = None,
    user_id: int | str | None = None,
    role: str | None = None,
    masked_identifier: str | None = None,
    reason_code: str | None = None,
    message: str | None = None,
    exc_info: Any = None,
    **extra: Any,
) -> None:
    """Catat event keamanan terstruktur (JSON Lines)."""
    severity = logging.getLevelName(level)
    if isinstance(severity, int):
        severity = str(level)
    event = _build_event(
        event_type=event_type,
        severity=severity,
        outcome=outcome,
        endpoint=endpoint,
        client_ip=client_ip,
        request_id=request_id,
        user_id=user_id,
        role=role,
        masked_identifier=masked_identifier,
        reason_code=reason_code,
        **extra,
    )
    logger.log(level, message or event_type, extra={"event": event}, exc_info=exc_info)


def _has_rotating_file_handler(logger: logging.Logger, log_path: Path) -> bool:
    resolved = str(log_path.resolve())
    for handler in logger.handlers:
        if isinstance(handler, RotatingFileHandler):
            base = getattr(handler, "baseFilename", None)
            if base and str(Path(base).resolve()) == resolved:
                return True
    return False


def _has_console_handler(logger: logging.Logger) -> bool:
    for handler in logger.handlers:
        if isinstance(handler, logging.StreamHandler) and not isinstance(handler, RotatingFileHandler):
            return True
    return False


def setup_security_logging() -> None:
    """Konfigurasi logger terpusat Thesora (idempotent, anti-duplikasi handler)."""
    root = logging.getLogger("thesora")
    security_logger = logging.getLogger(SECURITY_LOGGER_NAME)
    app_logger = logging.getLogger(APP_LOGGER_NAME)

    if getattr(root, _CONFIGURED_FLAG, False):
        return

    log_path = Path(settings.log_file_path)
    if not log_path.is_absolute():
        # Relatif terhadap root backend (backend/).
        log_path = Path(__file__).resolve().parents[2] / log_path
    log_path.parent.mkdir(parents=True, exist_ok=True)

    formatter = JsonLineFormatter()
    level_name = (settings.log_level or "INFO").upper()
    level = getattr(logging, level_name, logging.INFO)

    for logger in (root, security_logger, app_logger):
        logger.setLevel(level)
        logger.propagate = False

    if not _has_console_handler(root):
        console = logging.StreamHandler()
        console.setLevel(level)
        console.setFormatter(formatter)
        root.addHandler(console)

    if not _has_rotating_file_handler(root, log_path):
        file_handler = RotatingFileHandler(
            filename=str(log_path),
            maxBytes=settings.log_max_bytes,
            backupCount=settings.log_backup_count,
            encoding="utf-8",
        )
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        root.addHandler(file_handler)

    # Pastikan logger turunan memakai handler root tanpa duplikasi.
    for logger in (security_logger, app_logger):
        logger.handlers.clear()
        logger.propagate = True

    setattr(root, _CONFIGURED_FLAG, True)


def get_security_logger() -> logging.Logger:
    setup_security_logging()
    return logging.getLogger(SECURITY_LOGGER_NAME)


def get_app_logger() -> logging.Logger:
    setup_security_logging()
    return logging.getLogger(APP_LOGGER_NAME)
