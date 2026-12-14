"""Konfigurasi aplikasi backend Thesora.

Membaca konfigurasi dari environment variables (.env didukung untuk pengembangan lokal).
Jangan menuliskan kredensial/secret sungguhan di kode sumber.
"""

from __future__ import annotations

import os
from urllib.parse import quote_plus

from dotenv import load_dotenv

# Memuat file .env jika tersedia (untuk pengembangan lokal).
# Di production/deployment, environment variables dapat disediakan langsung oleh sistem.
load_dotenv()


def _get_env(name: str, default: str | None = None) -> str | None:
    """Ambil environment variable dengan dukungan nilai default."""
    value = os.getenv(name, default)
    if value is None:
        return None
    # Biarkan string kosong apa adanya (mis. DB_PASSWORD kosong pada XAMPP default),
    # tetapi trim spasi untuk nilai non-kosong.
    return value if value == "" else value.strip()


class Settings:
    """Konfigurasi terpusat backend Thesora."""

    def __init__(self) -> None:
        self.app_env: str = _get_env("APP_ENV", "development") or "development"
        self.app_secret: str = _get_env("APP_SECRET", "") or ""

        # Konfigurasi database MariaDB (XAMPP lokal)
        self.db_host: str = _get_env("DB_HOST", "localhost") or "localhost"
        self.db_port: int = int(_get_env("DB_PORT", "3306") or "3306")
        self.db_name: str = _get_env("DB_NAME", "thesora_db") or "thesora_db"
        self.db_user: str = _get_env("DB_USER", "root") or "root"
        self.db_password: str = _get_env("DB_PASSWORD", "") or ""

        # Konfigurasi rate limiting login (SlowAPI + limits, in-memory, single worker)
        self.login_rate_limit_per_ip: str = _get_env("LOGIN_RATE_LIMIT_PER_IP", "30/15minutes") or "30/15minutes"
        self.login_rate_limit_per_ip_identifier: str = (
            _get_env("LOGIN_RATE_LIMIT_PER_IP_IDENTIFIER", "5/15minutes") or "5/15minutes"
        )
        self.login_rate_limit_window_seconds: int = int(
            _get_env("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "900") or "900"
        )

        # Delegasi pengujian integrasi (test-only, default MATI).
        # Hanya aktif bila THESORA_TEST_DELEGATION=true pada server LOKAL;
        # endpoint tetap mewajibkan JWT Kaprodi sah dan koneksi loopback.
        self.test_delegation_enabled: bool = (
            _get_env("THESORA_TEST_DELEGATION", "false") or "false"
        ).lower() in {"1", "true", "yes", "on"}

        # Konfigurasi reset password Kaprodi + SMTP (opsional; tidak aktif jika kosong)
        self.smtp_host: str = _get_env("SMTP_HOST", "") or ""
        self.smtp_port: int = int(_get_env("SMTP_PORT", "587") or "587")
        self.smtp_username: str = _get_env("SMTP_USERNAME", "") or ""
        self.smtp_password: str = _get_env("SMTP_PASSWORD", "") or ""
        self.smtp_from_email: str = _get_env("SMTP_FROM_EMAIL", "") or ""
        self.smtp_from_name: str = _get_env("SMTP_FROM_NAME", "Thesora") or "Thesora"
        self.smtp_use_tls: bool = (_get_env("SMTP_USE_TLS", "true") or "true").lower() in {"1", "true", "yes", "on"}
        self.smtp_use_ssl: bool = (_get_env("SMTP_USE_SSL", "false") or "false").lower() in {"1", "true", "yes", "on"}
        self.smtp_timeout_seconds: int = int(_get_env("SMTP_TIMEOUT_SECONDS", "15") or "15")
        self.public_app_url: str = _get_env("PUBLIC_APP_URL", "http://localhost:3000") or "http://localhost:3000"

        # Konfigurasi security logging (JSON Lines, console + rotating file)
        self.log_level: str = _get_env("LOG_LEVEL", "INFO") or "INFO"
        self.log_file_path: str = _get_env("LOG_FILE_PATH", "logs/security.log") or "logs/security.log"
        self.log_max_bytes: int = int(_get_env("LOG_MAX_BYTES", "5242880") or "5242880")
        self.log_backup_count: int = int(_get_env("LOG_BACKUP_COUNT", "5") or "5")

    @property
    def database_url(self) -> str:
        """Bangun URL koneksi SQLAlchemy untuk MariaDB + PyMySQL (synchronous)."""
        user = quote_plus(self.db_user)
        password = quote_plus(self.db_password)
        # Format: mysql+pymysql://user:password@host:port/dbname?charset=utf8mb4
        return (
            f"mysql+pymysql://{user}:{password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}"
            f"?charset=utf8mb4"
        )


# Instance tunggal yang dapat diimpor modul lain.
settings = Settings()