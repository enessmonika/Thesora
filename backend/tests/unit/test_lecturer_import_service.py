"""Unit tests untuk import Excel data dosen (tanpa koneksi database nyata)."""

from __future__ import annotations

from io import BytesIO

import pytest
from openpyxl import Workbook
from sqlalchemy.exc import IntegrityError

from app.services import lecturer_import_service as service
from app.services.lecturer_import_service import (
    MAX_IMPORT_BYTES,
    LecturerImportError,
    check_database_conflicts,
    import_lecturers,
    parse_import_workbook,
)

HEADERS = ["NIP", "Nama Dosen", "Email", "Fakultas", "Program Studi", "Kuota Maksimal", "Status Aktif"]


def _workbook_bytes(rows: list[list[object]], headers: list[str] | None = HEADERS) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    if headers is not None:
        worksheet.append(headers)
    for row in rows:
        worksheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()


def _valid_row(nip: str = "198001012005011001", email: str = "dosen1@example.com") -> list[object]:
    return [nip, "Dosen Satu", email, "Fakultas Teknik", "Teknik Informatika", 4, "Ya"]


class _Result:
    def __init__(self, values: list[object]) -> None:
        self.values = values

    def scalars(self):
        return self

    def all(self) -> list[object]:
        return self.values


class _DB:
    def __init__(self, results: list[list[object]] | None = None) -> None:
        self.results = list(results or [])
        self.added: list[object] = []
        self.committed = False
        self.rolled_back = False

    def execute(self, *_args, **_kwargs):
        return _Result(self.results.pop(0) if self.results else [])

    def add(self, value) -> None:
        self.added.append(value)

    def flush(self) -> None:
        return None

    def commit(self) -> None:
        self.committed = True

    def rollback(self) -> None:
        self.rolled_back = True


def test_parse_valid_rows_normalizes_values():
    parsed = parse_import_workbook(
        "dosen.xlsx",
        _workbook_bytes([_valid_row(), ["198001012005011002", "Dosen Dua", None, "Fakultas Ekonomi", "Manajemen", "3", None]]),
    )

    assert parsed.total_rows == 2
    assert len(parsed.valid_rows) == 2
    assert parsed.rows[0].lecturer_number == "198001012005011001"
    assert parsed.rows[0].max_quota == 4
    assert parsed.rows[0].is_active is True
    assert parsed.rows[1].email is None
    assert parsed.rows[1].is_active is True
    assert parsed.rows[1].max_quota == 3


def test_parse_skips_fully_blank_rows():
    parsed = parse_import_workbook(
        "dosen.xlsx",
        _workbook_bytes([_valid_row(), [None, None, None, None, None, None, None]]),
    )

    assert parsed.total_rows == 1


def test_parse_rejects_missing_required_header():
    headers = ["NIP", "Nama Dosen", "Email", "Program Studi", "Kuota Maksimal", "Status Aktif"]

    with pytest.raises(LecturerImportError) as exc_info:
        parse_import_workbook("dosen.xlsx", _workbook_bytes([_valid_row()], headers=headers))

    assert exc_info.value.status_code == 400
    assert "Fakultas" in str(exc_info.value.detail)


def test_parse_marks_duplicate_nip_and_email_within_file():
    parsed = parse_import_workbook(
        "dosen.xlsx",
        _workbook_bytes(
            [
                _valid_row("198001012005011001", "Dosen1@Example.com"),
                _valid_row("198001012005011001", "dosen1@example.com"),
            ]
        ),
    )

    assert parsed.total_rows == 2
    assert not parsed.valid_rows
    assert all(any("duplikat" in error.casefold() for error in row.errors) for row in parsed.rows)


def test_parse_marks_invalid_values():
    parsed = parse_import_workbook(
        "dosen.xlsx",
        _workbook_bytes([["", "", "bukan-email", "", "", -1, "mungkin"]]),
    )

    errors = " ".join(parsed.rows[0].errors)
    assert "NIP wajib diisi" in errors
    assert "Nama dosen wajib diisi" in errors
    assert "Format email tidak valid" in errors
    assert "Fakultas wajib diisi" in errors
    assert "Program studi wajib diisi" in errors
    assert "Kuota maksimal tidak boleh negatif" in errors
    assert "Status aktif harus Ya atau Tidak" in errors


def test_parse_rejects_long_numeric_nip():
    parsed = parse_import_workbook(
        "dosen.xlsx",
        _workbook_bytes([[200301152011071005, "Dosen", None, "Fakultas", "Prodi", 2, "Ya"]]),
    )

    assert any("harus diformat sebagai teks" in error for error in parsed.rows[0].errors)


def test_parse_rejects_wrong_extension_and_corrupt_file():
    with pytest.raises(LecturerImportError) as extension_error:
        parse_import_workbook("dosen.xls", b"PK\x03\x04")
    assert extension_error.value.status_code == 400

    with pytest.raises(LecturerImportError) as content_error:
        parse_import_workbook("dosen.xlsx", b"PK-not-a-real-zip")
    assert "tidak dapat dibaca" in str(content_error.value.detail)


def test_parse_rejects_oversized_file():
    content = b"PK" + b"0" * MAX_IMPORT_BYTES

    with pytest.raises(LecturerImportError) as exc_info:
        parse_import_workbook("dosen.xlsx", content)

    assert exc_info.value.status_code == 413


def test_parse_rejects_empty_workbook_without_data():
    with pytest.raises(LecturerImportError) as exc_info:
        parse_import_workbook("dosen.xlsx", _workbook_bytes([]))

    assert "tidak memiliki baris data" in str(exc_info.value.detail)


def test_check_database_conflicts_marks_existing_nip_and_email():
    parsed = parse_import_workbook(
        "dosen.xlsx",
        _workbook_bytes([_valid_row("198001012005011001", "dosen1@example.com")]),
    )
    db = _DB([["198001012005011001"], ["DOSEN1@example.com"]])

    check_database_conflicts(db, parsed)

    assert "NIP sudah terdaftar di database." in parsed.rows[0].errors
    assert "Email sudah digunakan dosen lain." in parsed.rows[0].errors


def test_import_rolls_back_on_unexpected_save_failure(monkeypatch):
    monkeypatch.setattr(service, "check_database_conflicts", lambda *_args, **_kwargs: None)
    db = _DB()

    def failing_flush():
        raise RuntimeError("simulasi kegagalan database")

    db.flush = failing_flush

    with pytest.raises(RuntimeError):
        import_lecturers(db, "dosen.xlsx", _workbook_bytes([_valid_row()]))

    assert db.rolled_back is True
    assert db.committed is False


def test_import_rolls_back_and_returns_409_on_integrity_error(monkeypatch):
    monkeypatch.setattr(service, "check_database_conflicts", lambda *_args, **_kwargs: None)
    db = _DB()

    def failing_flush():
        raise IntegrityError("INSERT", {}, Exception("duplicate"))

    db.flush = failing_flush

    with pytest.raises(LecturerImportError) as exc_info:
        import_lecturers(db, "dosen.xlsx", _workbook_bytes([_valid_row()]))

    assert exc_info.value.status_code == 409
    assert db.rolled_back is True
    assert db.committed is False
