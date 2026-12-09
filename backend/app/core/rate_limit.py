"""Rate limiting untuk endpoint autentikasi Thesora.

Menggunakan SlowAPI (limiter per-IP) dan limits (limiter per-IP+identifier)
dengan storage in-memory untuk mode single-worker lokal.
"""

from __future__ import annotations

import logging
import math
import time

from fastapi import HTTPException, Request, status
from limits import parse
from limits.storage import MemoryStorage
from limits.strategies import FixedWindowRateLimiter
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings
from app.core.security_logging import get_security_logger, log_security_event, mask_identifier

LOGIN_RATE_LIMIT_MESSAGE = "Terlalu banyak percobaan login. Silakan coba lagi nanti."

security_logger = get_security_logger()

# Limiter per-IP (SlowAPI) - digunakan sebagai decorator pada endpoint login.
limiter = Limiter(
    key_func=get_remote_address,
    storage_uri="memory://",
    headers_enabled=True,
)

# Limiter per-IP+identifier (limits) - dipakai manual setelah body tervalidasi,
# karena key function SlowAPI tidak bisa membaca JSON body FastAPI secara aman.
_identifier_storage = MemoryStorage()
_identifier_limiter = FixedWindowRateLimiter(_identifier_storage)


def get_client_ip(request: Request) -> str:
    """Ambil IP client dari koneksi langsung (jangan percaya X-Forwarded-For)."""
    return get_remote_address(request)


def normalize_login_identifier(identifier: str) -> str:
    """Normalisasi identifier untuk key limiter.

    - Email (kaprodi): trim + lowercase.
    - NIM (mahasiswa): trim.
    """
    normalized = identifier.strip()
    if "@" in normalized:
        return normalized.lower()
    return normalized


def _retry_after_seconds(reset_time: float) -> int:
    return max(1, int(math.ceil(reset_time - time.time())))


def enforce_login_identifier_limit(request: Request, identifier: str) -> None:
    """Terapkan batas percobaan login per kombinasi IP + identifier.

    Dipanggil setelah body tervalidasi dan sebelum verifikasi password.
    """
    ip = get_client_ip(request)
    normalized_identifier = normalize_login_identifier(identifier)
    # Jangan masukkan password/token; key hanya berisi IP + identifier ternormalisasi.
    key = f"login:ip_identifier:{ip}:{normalized_identifier}"
    limit_item = parse(settings.login_rate_limit_per_ip_identifier)

    allowed = _identifier_limiter.hit(limit_item, key)
    if not allowed:
        window = _identifier_limiter.get_window_stats(limit_item, key)
        retry_after = _retry_after_seconds(window.reset_time)
        log_security_event(
            security_logger,
            logging.WARNING,
            event_type="LOGIN_RATE_LIMITED",
            outcome="blocked",
            endpoint=f"{request.method} {request.url.path}",
            client_ip=ip,
            request_id=getattr(request.state, "request_id", None),
            masked_identifier=mask_identifier(normalized_identifier),
            reason_code="rate_limit_ip_identifier",
            limit_scope="ip_identifier",
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=LOGIN_RATE_LIMIT_MESSAGE,
            headers={"Retry-After": str(retry_after)},
        )
