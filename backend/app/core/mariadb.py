"""Pemeriksaan kesiapan MariaDB (XAMPP) untuk Thesora.

Modul ini HANYA melakukan pemeriksaan (readiness check) ke server MariaDB XAMPP
yang sudah berjalan. Tidak menjalankan/menghentikan proses MariaDB, tidak
menjalankan executable lain, tidak membuat instance kedua, dan tidak mengubah
konfigurasi/data XAMPP.

Target yang dikelola (diverifikasi): 127.0.0.1:3314 / database thesora_db.
"""

from __future__ import annotations

import logging
import socket

import pymysql
from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine

logger = logging.getLogger("thesora.app")

MANAGED_HOST = "127.0.0.1"
MANAGED_PORT = 3314
MANAGED_DB_NAME = "thesora_db"

# Lokasi instalasi XAMPP yang disetujui (hanya untuk pesan diagnostik, tidak dieksekusi).
XAMPP_MYSQLD = r"D:\XAMPP_NEW\mysql\bin\mysqld.exe"
XAMPP_MY_INI = r"D:\XAMPP_NEW\mysql\bin\my.ini"


def _is_managed_target() -> bool:
    host = (settings.db_host or "").strip().lower()
    return host in {MANAGED_HOST, "localhost"} and int(settings.db_port) == MANAGED_PORT


def _tcp_port_open(host: str, port: int, timeout: float = 1.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _server_probe() -> dict[str, str | int | None]:
    """Koneksi ke server MariaDB (tanpa memilih database wajib) untuk verifikasi identitas."""
    conn = pymysql.connect(
        host=MANAGED_HOST,
        port=MANAGED_PORT,
        user=settings.db_user,
        password=settings.db_password,
        connect_timeout=3,
        read_timeout=3,
        write_timeout=3,
        charset="utf8mb4",
    )
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT VERSION(), @@port, @@datadir")
            version, port, datadir = cur.fetchone()
            cur.execute("SHOW DATABASES LIKE %s", (MANAGED_DB_NAME,))
            db_row = cur.fetchone()
        return {
            "version": str(version) if version is not None else None,
            "port": int(port) if port is not None else None,
            "datadir": str(datadir) if datadir is not None else None,
            "db_exists": db_row is not None,
        }
    finally:
        conn.close()


def _build_error(reason: str) -> RuntimeError:
    return RuntimeError(
        "Kesiapan MariaDB Thesora gagal: "
        f"{reason}. "
        f"Target={MANAGED_HOST}:{MANAGED_PORT}/{MANAGED_DB_NAME} (XAMPP). "
        f"Pastikan layanan MariaDB XAMPP aktif pada port {MANAGED_PORT} "
        f"(eksekusi terverifikasi: {XAMPP_MYSQLD}, config: {XAMPP_MY_INI}). "
        "Aplikasi tidak menjalankan/menghentikan MariaDB secara otomatis."
    )


def ensure_mariadb_ready() -> dict[str, str | None]:
    """Pastikan server MariaDB XAMPP siap dipakai sebelum aplikasi menerima request.

    Hanya memeriksa target 127.0.0.1:3314. Tidak menyalakan/menghentikan proses MariaDB.
    Jika database target belum ada, error eksplisit meminta pemulihan database.
    """
    if not _is_managed_target():
        logger.info(
            "Pemeriksaan MariaDB dilewati: konfigurasi DB bukan target XAMPP terkelola (host=%s port=%s).",
            settings.db_host,
            settings.db_port,
        )
        return {}

    if not _tcp_port_open(MANAGED_HOST, MANAGED_PORT, timeout=1.0):
        raise _build_error(
            f"port {MANAGED_PORT} tidak menerima koneksi; server MariaDB XAMPP belum aktif"
        )

    try:
        info = _server_probe()
    except Exception as exc:
        # Kegagalan koneksi server/db dilaporkan apa adanya (bukan error auth pengguna aplikasi).
        raise _build_error(
            f"server MariaDB aktif di port {MANAGED_PORT} tetapi koneksi verifikasi gagal ({type(exc).__name__})"
        ) from exc

    version = str(info.get("version") or "")
    if "mariadb" not in version.lower():
        raise _build_error(f"layanan pada port {MANAGED_PORT} bukan MariaDB (version={version!r})")

    if not info.get("db_exists"):
        raise _build_error(
            f"server MariaDB XAMPP aktif (version={version}), tetapi database '{MANAGED_DB_NAME}' belum ada; "
            "database perlu dipulihkan (import backup yang disetujui) sebelum backend dapat digunakan"
        )

    # Verifikasi akhir: koneksi lewat engine SQLAlchemy ke database target.
    try:
        with engine.connect() as conn:
            db_name = conn.execute(text("SELECT DATABASE()")).scalar()
            db_version = conn.execute(text("SELECT VERSION()")).scalar()
    except Exception as exc:
        raise _build_error(
            f"database '{MANAGED_DB_NAME}' terdeteksi tetapi koneksi aplikasi ke database gagal ({type(exc).__name__})"
        ) from exc

    result = {
        "database": str(db_name) if db_name is not None else None,
        "version": str(db_version) if db_version is not None else None,
    }
    logger.info(
        "MariaDB XAMPP siap (host=%s port=%s db=%s version=%s).",
        MANAGED_HOST,
        MANAGED_PORT,
        result.get("database"),
        result.get("version"),
    )
    return result
