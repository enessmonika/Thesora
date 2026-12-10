"""Read-only compatibility adapter for student profile data.

Maps student profile columns from the actual DB schema into Thesora's
canonical internal contract. Supports schema drift by selecting only columns
that exist. Never performs DDL/DML and never fabricates missing values.
"""

from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass
from typing import Any, Mapping

from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# Canonical internal field names used by Thesora API.
CANONICAL_FIELDS = ("full_name", "student_number", "faculty", "study_program", "cohort_year", "date_of_birth")

# Explicit whitelist of allowed table/column identifiers for dynamic SQL.
# Only proven/standard columns are listed. Add legacy aliases only with evidence.
_ALLOWED_TABLE = "students"
_DEFAULT_ALLOWED_COLUMNS = {
    "id",
    "user_id",
    "student_number",
    "full_name",
    "study_program",
    "date_of_birth",
    "profile_photo_path",
    "faculty",
    "cohort_year",
    "created_at",
    "updated_at",
}
_IDENTIFIER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

# Proven standard mapping. No unproven legacy aliases are assumed.
FIELD_SOURCE_CANDIDATES: dict[str, tuple[str, ...]] = {
    "full_name": ("full_name",),
    "student_number": ("student_number",),
    "faculty": ("faculty",),
    "study_program": ("study_program",),
    "cohort_year": ("cohort_year",),
    "date_of_birth": ("date_of_birth",),
}

# Required source fields for a valid student profile record.
REQUIRED_FIELDS = ("full_name", "student_number")

_SCHEMA_CACHE_TTL_SECONDS = 60
_schema_cache: dict[str, tuple[float, set[str]]] = {}


@dataclass(frozen=True)
class StudentProfileData:
    """Canonical student profile payload for API responses."""

    full_name: str | None
    student_number: str | None
    faculty: str | None
    study_program: str | None
    cohort_year: str | int | None
    date_of_birth: str | None
    profile_photo_path: str | None


class StudentProfileCompatibilityError(RuntimeError):
    """Raised when the schema is incompatible with the minimal profile contract."""


def _safe_identifier(name: str, allowed_columns: set[str]) -> str:
    if name not in allowed_columns or not _IDENTIFIER_RE.fullmatch(name):
        raise StudentProfileCompatibilityError("Konfigurasi pemetaan kolom profil tidak valid.")
    return name


def clear_student_profile_schema_cache() -> None:
    _schema_cache.clear()


def get_students_columns(
    db: Session,
    *,
    use_cache: bool = True,
    allowed_columns: set[str] | None = None,
) -> set[str]:
    """Return existing column names for `students` (read-only metadata inspection)."""
    allowed = allowed_columns or _DEFAULT_ALLOWED_COLUMNS
    now = time.monotonic()
    cache_key = f"{_ALLOWED_TABLE}:{'|'.join(sorted(allowed))}"
    cached = _schema_cache.get(cache_key)
    if use_cache and cached and (now - cached[0]) < _SCHEMA_CACHE_TTL_SECONDS:
        return set(cached[1])

    # Use SQLAlchemy inspector (read-only reflection). Works across MySQL/SQLite test fixtures.
    bind = db.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table(_ALLOWED_TABLE):
        _schema_cache[cache_key] = (now, set())
        return set()

    cols = {str(col.get("name", "")) for col in inspector.get_columns(_ALLOWED_TABLE)}
    # Keep only known safe identifiers.
    cols = {c for c in cols if c in allowed and _IDENTIFIER_RE.fullmatch(c)}
    _schema_cache[cache_key] = (now, set(cols))
    return cols


def _resolve_source_column(available: set[str], candidates: tuple[str, ...], allowed_columns: set[str]) -> str | None:
    for candidate in candidates:
        safe = _safe_identifier(candidate, allowed_columns)
        if safe in available:
            return safe
    return None


def _normalize_text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        trimmed = value.strip()
        return trimmed or None
    text_value = str(value).strip()
    return text_value or None


def _normalize_cohort_year(value: Any) -> str | int | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str):
        trimmed = value.strip()
        if not trimmed:
            return None
        if trimmed.isdigit():
            try:
                return int(trimmed)
            except ValueError:
                return trimmed
        return trimmed
    # Support Decimal/numeric types without importing Decimal.
    try:
        as_int = int(value)
    except Exception:
        return _normalize_text(value)
    return as_int


def _normalize_date(value: Any) -> str | None:
    if value is None:
        return None
    # date/datetime objects -> ISO date string (YYYY-MM-DD)
    if hasattr(value, 'isoformat'):
        try:
            iso = value.isoformat()
            return iso[:10] if iso else None
        except Exception:
            return _normalize_text(value)
    return _normalize_text(value)


def load_student_profile_by_user_id(
    db: Session,
    user_id: int,
    *,
    field_sources: Mapping[str, tuple[str, ...]] | None = None,
    allowed_columns: set[str] | None = None,
) -> StudentProfileData | None:
    """Load a student profile by user_id using schema-aware column selection.

    Returns None when no matching student row exists.
    Raises StudentProfileCompatibilityError for incompatible schema.

    `field_sources`/`allowed_columns` are for explicitly-proven schema variants
    (e.g. tests/fixtures). Production callers should use defaults.
    """
    allowed = set(allowed_columns) if allowed_columns is not None else set(_DEFAULT_ALLOWED_COLUMNS)
    mapping = dict(field_sources) if field_sources is not None else dict(FIELD_SOURCE_CANDIDATES)

    # Validate mapping keys/values are explicit and safe.
    for field, candidates in mapping.items():
        if field not in set(CANONICAL_FIELDS):
            raise StudentProfileCompatibilityError("Konfigurasi pemetaan kolom profil tidak valid.")
        if not candidates:
            raise StudentProfileCompatibilityError("Konfigurasi pemetaan kolom profil tidak valid.")
        for c in candidates:
            _safe_identifier(c, allowed)

    available = get_students_columns(db, allowed_columns=allowed)

    if "user_id" not in available:
        logger.error("student_profile_compat incompatible_schema missing=user_id")
        raise StudentProfileCompatibilityError("Skema profil mahasiswa tidak kompatibel (kolom user_id tidak ditemukan).")

    selected: dict[str, str] = {}
    missing_optional: list[str] = []
    for field in CANONICAL_FIELDS:
        candidates = tuple(mapping.get(field, ()))
        if not candidates:
            if field in REQUIRED_FIELDS:
                raise StudentProfileCompatibilityError(f"Skema profil mahasiswa tidak kompatibel (kolom {field} tidak ditemukan).")
            missing_optional.append(field)
            continue
        source = _resolve_source_column(available, candidates, allowed)
        if source is None:
            if field in REQUIRED_FIELDS:
                logger.error("student_profile_compat incompatible_schema missing=%s", field)
                raise StudentProfileCompatibilityError(
                    f"Skema profil mahasiswa tidak kompatibel (kolom {field} tidak ditemukan)."
                )
            missing_optional.append(field)
        else:
            selected[field] = source

    # profile_photo_path is optional and may be absent on older schemas.
    photo_source = "profile_photo_path" if "profile_photo_path" in available else None
    if photo_source:
        selected["profile_photo_path"] = photo_source
    else:
        missing_optional.append("profile_photo_path")

    if missing_optional:
        logger.info("student_profile_compat missing_optional_fields=%s", ",".join(sorted(set(missing_optional))))

    # Build SELECT with whitelisted identifiers only; values are parameterized.
    alias_parts = []
    for alias, source in selected.items():
        if not _IDENTIFIER_RE.fullmatch(alias) or alias not in set(CANONICAL_FIELDS) | {"profile_photo_path"}:
            raise StudentProfileCompatibilityError("Konfigurasi pemetaan kolom profil tidak valid.")
        alias_parts.append(f"{_safe_identifier(source, allowed)} AS {alias}")

    sql = f"SELECT {', '.join(alias_parts)} FROM {_ALLOWED_TABLE} WHERE user_id = :user_id LIMIT 1"
    row = db.execute(text(sql), {"user_id": user_id}).mappings().first()
    if row is None:
        return None

    return StudentProfileData(
        full_name=_normalize_text(row.get("full_name")),
        student_number=_normalize_text(row.get("student_number")),
        faculty=_normalize_text(row.get("faculty")),
        study_program=_normalize_text(row.get("study_program")),
        cohort_year=_normalize_cohort_year(row.get("cohort_year")),
        date_of_birth=_normalize_date(row.get("date_of_birth")),
        profile_photo_path=_normalize_text(row.get("profile_photo_path")),
    )
