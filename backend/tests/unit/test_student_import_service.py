"""Unit tests untuk import Excel data mahasiswa (tanpa koneksi database nyata)."""

from __future__ import annotations

from io import BytesIO

import pytest
from openpyxl import Workbook
from sqlalchemy.exc import IntegrityError

from app.models.student import Student
from app.models.user import User
from app.services import student_import_service as service
from app.services.student_import_service import (
    MAX_IMPORT_BYTES,
    TEMPLATE_HEADERS,
    StudentImportError,
    check_database_conflicts,
    import_students,
    parse_import_workbook,
)

HEADERS = TEMPLATE_HEADERS


def _workbook_bytes(rows: list[list[object]], headers: list[str] | None = HEADERS) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Data Mahasiswa"
    if headers is not None:
        worksheet.append(headers)
    for row in rows:
        worksheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()


def _valid_row(
    nim: str = "2405637899",
    email: str = "mahasiswa.import@example.com",
) -> list[object]:
    return [
        "Mahasiswa Import",  # Nama Lengkap
        nim,  # NIM
        "Fakultas Teknik",  # Fakultas
        "Teknik Informatika",  # Program Studi
        2024,  # Angkatan
        "2001-01-01",  # Tanggal Lahir
        email,  # Email
    ]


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
        "mahasiswa.xlsx",
        _workbook_bytes(
            [
                _valid_row(),
                ["Mahasiswa Dua", " 2405637900 ", "Fakultas Ekonomi", "Manajemen", "2023", "2002-02-02", "Dosen.Dua@Example.com"],
            ]
        ),
    )

    assert parsed.total_rows == 2
    assert len(parsed.valid_rows) == 2
    first, second = parsed.rows
    assert first.full_name == "Mahasiswa Import"
    assert first.student_number == "2405637899"
    assert first.cohort_year == 2024
    assert first.date_of_birth.isoformat() == "2001-01-01"
    assert first.email == "mahasiswa.import@example.com"
    assert first.initial_password == "20010101"
    assert second.student_number == "2405637900"
    assert second.date_of_birth.isoformat() == "2002-02-02"
    assert second.initial_password == "20020202"
    assert second.email == "dosen.dua@example.com"


def test_template_has_required_headers_and_nim_text_format():
    content = service.build_import_template()
    workbook = Workbook()  # placeholder
    workbook.close()

    from openpyxl import load_workbook

    loaded = load_workbook(BytesIO(content))
    ws = loaded["Data Mahasiswa"]
    headers = [cell.value for cell in ws[1]]
    assert headers == TEMPLATE_HEADERS
    assert ws["B1"].value == "NIM"
    assert ws["B2"].number_format == "@"
    assert loaded["Petunjuk"].max_row > 1
    loaded.close()


def test_parse_skips_fully_blank_rows():
    parsed = parse_import_workbook(
        "mahasiswa.xlsx",
        _workbook_bytes([_valid_row(), [None, None, None, None, None, None, None]]),
    )

    assert parsed.total_rows == 1


def test_parse_rejects_missing_required_header():
    headers = [h for h in HEADERS if h != "NIM"]

    with pytest.raises(StudentImportError) as exc_info:
        parse_import_workbook("mahasiswa.xlsx", _workbook_bytes([_valid_row()], headers=headers))

    assert exc_info.value.status_code == 400
    assert "NIM" in str(exc_info.value.detail)


def test_parse_marks_duplicate_nim_and_email_within_file():
    parsed = parse_import_workbook(
        "mahasiswa.xlsx",
        _workbook_bytes(
            [
                _valid_row("2405637899", "Dosen1@Example.com"),
                _valid_row("2405637899", "dosen1@example.com"),
            ]
        ),
    )

    assert parsed.total_rows == 2
    assert not parsed.valid_rows
    assert all(any("duplikat" in error.casefold() for error in row.errors) for row in parsed.rows)


def test_parse_marks_invalid_values():
    parsed = parse_import_workbook(
        "mahasiswa.xlsx",
        _workbook_bytes([["", "", "", "", "", "bukan-tanggal", "bukan-email"]]),
    )

    errors = " ".join(parsed.rows[0].errors)
    assert "Nama Lengkap wajib diisi" in errors
    assert "NIM wajib diisi" in errors
    assert "Fakultas wajib diisi" in errors
    assert "Program Studi wajib diisi" in errors
    assert "Angkatan wajib diisi" in errors
    assert "Format email tidak valid" in errors
    assert "Tanggal Lahir harus berformat tanggal valid" in errors

    parsed_invalid_date = parse_import_workbook(
        "mahasiswa.xlsx",
        _workbook_bytes([_valid_row()[:5] + ["2024-13-99", _valid_row()[6]]]),
    )
    assert any("Tanggal Lahir" in error for error in parsed_invalid_date.rows[0].errors)


def test_parse_rejects_missing_required_date():
    row = _valid_row()
    row[5] = None
    parsed = parse_import_workbook("mahasiswa.xlsx", _workbook_bytes([row]))

    assert any("Tanggal Lahir wajib diisi" in error for error in parsed.rows[0].errors)


def test_parse_marks_invalid_angkatan_and_invalid_date():
    row = _valid_row()
    row[4] = "bukan-tahun"
    row[5] = "bukan-tanggal"
    parsed = parse_import_workbook("mahasiswa.xlsx", _workbook_bytes([row]))

    errors = " ".join(parsed.rows[0].errors)
    assert "Angkatan harus berupa tahun yang valid" in errors
    assert "Tanggal Lahir harus berformat tanggal valid" in errors


def test_parse_rejects_wrong_extension_and_corrupt_file():
    with pytest.raises(StudentImportError) as extension_error:
        parse_import_workbook("mahasiswa.xls", b"PK\x03\x04")
    assert extension_error.value.status_code == 400

    with pytest.raises(StudentImportError) as content_error:
        parse_import_workbook("mahasiswa.xlsx", b"PK-not-a-real-zip")
    assert "XLSX" in str(content_error.value.detail)

    # ZIP valid tetapi bukan XLSX (tidak ada xl/workbook.xml)
    import zipfile

    buf = BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("hello.txt", "hi")
    with pytest.raises(StudentImportError):
        parse_import_workbook("mahasiswa.xlsx", buf.getvalue())


def test_parse_rejects_oversized_file():
    content = b"PK" + b"0" * MAX_IMPORT_BYTES

    with pytest.raises(StudentImportError) as exc_info:
        parse_import_workbook("mahasiswa.xlsx", content)

    assert exc_info.value.status_code == 413


def test_parse_rejects_empty_workbook_without_data():
    with pytest.raises(StudentImportError) as exc_info:
        parse_import_workbook("mahasiswa.xlsx", _workbook_bytes([]))

    assert "tidak memiliki baris data" in str(exc_info.value.detail)


def test_check_database_conflicts_marks_existing_nim_and_email():
    parsed = parse_import_workbook("mahasiswa.xlsx", _workbook_bytes([_valid_row("2405637899", "mahasiswa@example.com")]))
    db = _DB([["2405637899"], ["MAHASISWA@example.com"]])

    check_database_conflicts(db, parsed)

    assert "NIM sudah terdaftar di database." in parsed.rows[0].errors
    assert "Email sudah digunakan." in parsed.rows[0].errors


def test_import_creates_user_and_student_atomic_and_hashed(monkeypatch):
    """Simulasi sukses: users + students, Argon2id, role, relasi, flag."""

    monkeypatch.setattr(service, "check_database_conflicts", lambda *_args, **_kwargs: None)
    hashed_inputs: list[str] = []

    def fake_hash(plain: str) -> str:
        hashed_inputs.append(plain)  # verifikasi password auto-generated tanpa mengeksposnya di response
        return f"ARGON2-HASH::{len(plain)}"

    monkeypatch.setattr(service, "hash_password", fake_hash)

    db = _DB()
    db.flush = lambda: None  # type: ignore[attr-defined]

    # Biarkan flush asli; user.id None tapi tidak relevan untuk unit.
    import_students(db, "mahasiswa.xlsx", _workbook_bytes([_valid_row()]))

    assert db.committed is True
    assert db.rolled_back is False

    users = [obj for obj in db.added if isinstance(obj, User)]
    students = [obj for obj in db.added if isinstance(obj, Student)]
    assert len(users) == 1
    assert len(students) == 1

    user = users[0]
    student = students[0]
    assert user.role == "mahasiswa"
    assert user.is_active == 1
    assert user.must_change_password is True
    assert user.nip is None
    assert user.email == "mahasiswa.import@example.com"
    assert user.name == "Mahasiswa Import"
    assert hashed_inputs == ["20010101"]  # YYYYMMDD dari Tanggal Lahir 2001-01-01
    assert user.password_hash != "20010101"
    assert "20010101" not in user.password_hash

    assert student.student_number == "2405637899"
    assert student.full_name == "Mahasiswa Import"
    assert student.faculty == "Fakultas Teknik"
    assert student.study_program == "Teknik Informatika"
    assert student.cohort_year == 2024
    assert student.date_of_birth.isoformat() == "2001-01-01"
    assert student.user_id == user.id  # relasi


def test_import_rolls_back_if_any_row_invalid(monkeypatch):
    monkeypatch.setattr(service, "check_database_conflicts", lambda *_args, **_kwargs: None)

    good = _valid_row("2405637901", "ok@example.com")
    bad = _valid_row("2405637902", "email-tidak-valid")
    db = _DB()

    with pytest.raises(StudentImportError) as exc_info:
        import_students(db, "mahasiswa.xlsx", _workbook_bytes([good, bad]))

    assert exc_info.value.status_code == 422
    detail = exc_info.value.detail
    assert isinstance(detail, dict)
    errors = detail["errors"]
    assert errors and any(item["row"] == 3 for item in errors)
    assert not db.added  # tidak ada baris yang ditambahkan
    assert db.committed is False


def test_import_rechecks_database_and_rejects_conflicts(monkeypatch):
    # Tidak mengandalkan preview: check_database_conflicts berjalan ulang di import.
    parsed_ok_but_db_conflict = _valid_row("2405637899", "mahasiswa@example.com")
    db = _DB([[], ["mahasiswa@example.com"], [], ["mahasiswa@example.com"]])  # tergantung panggilan; aman karena candidates filter

    with pytest.raises(StudentImportError):
        import_students(db, "mahasiswa.xlsx", _workbook_bytes([parsed_ok_but_db_conflict]))


def test_import_rolls_back_on_unexpected_save_failure(monkeypatch):
    monkeypatch.setattr(service, "check_database_conflicts", lambda *_args, **_kwargs: None)
    db = _DB()

    def failing_flush():
        raise RuntimeError("simulasi kegagalan database")

    db.flush = failing_flush  # type: ignore[attr-defined]

    with pytest.raises(RuntimeError):
        import_students(db, "mahasiswa.xlsx", _workbook_bytes([_valid_row()]))

    assert db.rolled_back is True
    assert db.committed is False


def test_import_rolls_back_and_returns_409_on_integrity_error(monkeypatch):
    monkeypatch.setattr(service, "check_database_conflicts", lambda *_args, **_kwargs: None)
    db = _DB()

    def failing_flush():
        raise IntegrityError("INSERT", {}, Exception("duplicate"))

    db.flush = failing_flush  # type: ignore[attr-defined]

    with pytest.raises(StudentImportError) as exc_info:
        import_students(db, "mahasiswa.xlsx", _workbook_bytes([_valid_row()]))

    assert exc_info.value.status_code == 409
    assert db.rolled_back is True
    assert db.committed is False


def test_initial_password_generated_yyyymmdd_not_exposed_in_preview():
    parsed = parse_import_workbook("mahasiswa.xlsx", _workbook_bytes([_valid_row()]))
    # service-level sanity; route filters fields. Password retained only internal.
    assert parsed.rows[0].initial_password == "20010101"
    assert not hasattr(parsed.rows[0], "password_hash")
