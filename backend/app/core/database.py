"""Konfigurasi koneksi database Thesora (SQLAlchemy 2.x, synchronous, PyMySQL)."""

from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

# Engine SQLAlchemy untuk MariaDB (PyMySQL, synchronous).
# pool_pre_ping=True memastikan koneksi diperiksa sebelum digunakan,
# membantu menghindari error akibat koneksi stale/terputus.
engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    future=True,
)

# Session factory untuk transaksi/operasi database synchronous.
SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    class_=Session,
    future=True,
)


def get_db() -> Generator[Session, None, None]:
    """Dependency helper untuk menyediakan session database per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()