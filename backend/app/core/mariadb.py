"""Pengelola startup MariaDB kandidat Thesora untuk development lokal.

Modul ini hanya mengelola instance MariaDB kandidat yang sudah diverifikasi:
- host: 127.0.0.1
- port: 3314
- database: thesora_db

Tidak menyentuh MySQL/XAMPP standar (3306), tidak mengubah config/data/.env,
dan tidak menghentikan MariaDB saat FastAPI shutdown/reload.
"""

from __future__ import annotations

import ctypes
import logging
import socket
import subprocess
import time
from pathlib import Path

from sqlalchemy import text

from app.core.config import settings
from app.core.database import engine

logger = logging.getLogger("thesora.app")

MANAGED_HOST = "127.0.0.1"
MANAGED_PORT = 3314
MANAGED_DB_NAME = "thesora_db"
MYSQLD_EXE = Path(r"C:\xampp\mysql\bin\mysqld.exe")
MARIADB_DEFAULTS_FILE = Path(r"C:\xampp\mysql\thesora_production_candidate_20261206\my.ini")
MARIADB_WORKDIR = Path(r"C:\xampp\mysql\bin")
STARTUP_TIMEOUT_SECONDS = 30
POLL_INTERVAL_SECONDS = 0.5
MUTEX_NAME = "Local\\ThesoraMariaDB_127.0.0.1_3314"

_ERROR_ALREADY_EXISTS = 183


def _is_managed_target() -> bool:
    host = (settings.db_host or "").strip().lower()
    return host in {MANAGED_HOST, "localhost"} and int(settings.db_port) == MANAGED_PORT


def _tcp_port_open(host: str, port: int, timeout: float = 1.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _probe_database() -> dict[str, str | None]:
    """Cek koneksi DB kandidat dan verifikasi identitas minimum."""
    with engine.connect() as conn:
        db_name = conn.execute(text("SELECT DATABASE()")).scalar()
        version = conn.execute(text("SELECT VERSION()")).scalar()
    return {
        "database": str(db_name) if db_name is not None else None,
        "version": str(version) if version is not None else None,
    }


def _database_ready() -> tuple[bool, dict[str, str | None] | None, str | None]:
    if not _tcp_port_open(MANAGED_HOST, MANAGED_PORT, timeout=0.8):
        return False, None, "port tidak menerima koneksi"
    try:
        info = _probe_database()
    except Exception as exc:
        return False, None, f"koneksi SQL belum siap: {type(exc).__name__}"

    if info.get("database") != MANAGED_DB_NAME:
        return False, info, f"nama database tidak sesuai: {info.get('database')!r}"

    version = (info.get("version") or "").lower()
    if "mariadb" not in version or "10.4.32" not in version:
        return False, info, f"versi MariaDB tidak sesuai: {info.get('version')!r}"

    return True, info, None


def _acquire_windows_mutex() -> object | None:
    """Acquire named mutex Windows; return handle atau None jika gagal."""
    if os_name() != "nt":
        return None
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    handle = kernel32.CreateMutexW(None, False, MUTEX_NAME)
    if not handle:
        err = ctypes.get_last_error()
        raise RuntimeError(f"Gagal membuat mutex startup MariaDB (winerr={err}).")
    # Jika mutex sudah ada, handle tetap valid dan tetap harus di-close nanti.
    _ = ctypes.get_last_error()
    return handle


def _release_windows_mutex(handle: object | None) -> None:
    if not handle:
        return
    if os_name() != "nt":
        return
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    try:
        kernel32.ReleaseMutex(handle)
    except Exception:
        pass
    try:
        kernel32.CloseHandle(handle)
    except Exception:
        pass


def os_name() -> str:
    import os

    return os.name


def _build_startup_error(reason: str) -> RuntimeError:
    return RuntimeError(
        "Startup MariaDB Thesora gagal: "
        f"{reason}. "
        f"Target={MANAGED_HOST}:{MANAGED_PORT}/{MANAGED_DB_NAME}, "
        f"mysqld={MYSQLD_EXE}, defaults_file={MARIADB_DEFAULTS_FILE}. "
        "Periksa file log MariaDB di direktori data kandidat. "
        "Tidak ada perubahan yang dilakukan pada port 3306/config/data."
    )


def _spawn_mariadb() -> None:
    if not MYSQLD_EXE.exists():
        raise _build_startup_error(f"mysqld.exe tidak ditemukan: {MYSQLD_EXE}")
    if not MARIADB_DEFAULTS_FILE.exists():
        raise _build_startup_error(f"my.ini kandidat tidak ditemukan: {MARIADB_DEFAULTS_FILE}")
    if not MARIADB_WORKDIR.exists():
        raise _build_startup_error(f"Direktori kerja MariaDB tidak ditemukan: {MARIADB_WORKDIR}")

    cmd = [str(MYSQLD_EXE), f"--defaults-file={MARIADB_DEFAULTS_FILE}"]
    creationflags = 0
    if os_name() == "nt":
        creationflags = 0x00000008 | 0x00000200  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP

    log_path = Path(__file__).resolve().parents[2] / "logs" / "mariadb-startup.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)

    # stdout/stderr diarahkan ke file log agar tidak ada pipe blocking.
    # Proses tidak dihentikan saat FastAPI shutdown/reload.
    log_file = log_path.open("a", encoding="utf-8")
    try:
        log_file.write(f"\n[{time.strftime('%Y-%m-%d %H:%M:%S')}] Starting MariaDB candidate (3314)\n")
        log_file.flush()
        subprocess.Popen(
            cmd,
            cwd=str(MARIADB_WORKDIR),
            stdout=log_file,
            stderr=log_file,
            stdin=subprocess.DEVNULL,
            creationflags=creationflags,
            close_fds=False,
        )
    finally:
        # Child process sudah mewarisi handle saat spawn; parent boleh menutup handle Python.
        log_file.close()


def ensure_mariadb_ready() -> dict[str, str | None]:
    """Pastikan MariaDB kandidat aktif dan siap dipakai sebelum app dinyatakan siap.

    Hanya mengelola target 127.0.0.1:3314/thesora_db. Tidak stop MariaDB saat shutdown.
    """
    if not _is_managed_target():
        logger.info(
            "Startup MariaDB dilewati: konfigurasi DB bukan target kandidat terkelola (host=%s port=%s).",
            settings.db_host,
            settings.db_port,
        )
        return {}

    ready, info, reason = _database_ready()
    if ready:
        logger.info(
            "MariaDB kandidat sudah aktif; menggunakan proses yang ada (host=%s port=%s db=%s version=%s).",
            MANAGED_HOST,
            MANAGED_PORT,
            info.get("database") if info else None,
            info.get("version") if info else None,
        )
        return info or {}

    mutex = _acquire_windows_mutex()
    try:
        # Double-check setelah mutex untuk mencegah proses ganda saat reload/race.
        ready, info, reason = _database_ready()
        if ready:
            logger.info(
                "MariaDB kandidat sudah aktif setelah lock; menggunakan proses yang ada (db=%s version=%s).",
                info.get("database") if info else None,
                info.get("version") if info else None,
            )
            return info or {}

        logger.warning(
            "MariaDB kandidat belum siap (%s). Mencoba menyalakan mysqld kandidat 3314.",
            reason,
        )
        _spawn_mariadb()

        deadline = time.time() + STARTUP_TIMEOUT_SECONDS
        last_reason = reason
        while time.time() < deadline:
            ready, info, last_reason = _database_ready()
            if ready:
                logger.info(
                    "MariaDB kandidat siap (host=%s port=%s db=%s version=%s).",
                    MANAGED_HOST,
                    MANAGED_PORT,
                    info.get("database") if info else None,
                    info.get("version") if info else None,
                )
                return info or {}
            time.sleep(POLL_INTERVAL_SECONDS)

        raise _build_startup_error(
            f"database tidak siap dalam {STARTUP_TIMEOUT_SECONDS} detik ({last_reason})"
        )
    finally:
        _release_windows_mutex(mutex)
