"""Import data dosen dari file Excel (XLSX) secara atomik.

Alur: unggah file -> baca dengan openpyxl -> validasi baris dan konflik
database -> simpan seluruh baris valid dalam satu transaksi MariaDB.
Tidak ada data yang disimpan jika satu baris saja gagal divalidasi.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime
from io import BytesIO
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.lecturer import Lecturer
from app.models.lecturer_quota import LecturerQuota

MAX_IMPORT_BYTES = 5 * 1024 * 1024
MAX_IMPORT_ROWS = 1000

TEMPLATE_HEADERS = [
    "NIP",
    "Nama Dosen",
    "Email",
    "Fakultas",
    "Program Studi",
    "Kuota Maksimal",
    "Status Aktif",
]

_REQUIRED_FIELDS = {
    "lecturer_number": "NIP",
    "full_name": "Nama Dosen",
    "faculty": "Fakultas",
    "study_program": "Program Studi",
    "max_quota": "Kuota Maksimal",
}

_HEADER_ALIASES = {
    "nip": "lecturer_number",
    "nidn": "lecturer_number",
    "nip/nidn": "lecturer_number",
    "nomor induk pegawai": "lecturer_number",
    "nama dosen": "full_name",
    "nama": "full_name",
    "nama lengkap": "full_name",
    "email": "email",
    "e-mail": "email",
    "fakultas": "faculty",
    "program studi": "study_program",
    "prodi": "study_program",
    "kuota maksimal": "max_quota",
    "kuota": "max_quota",
    "max quota": "max_quota",
    "kuota maks": "max_quota",
    "status aktif": "is_active",
    "status": "is_active",
    "aktif": "is_active",
}

_TRUE_VALUES = {"ya", "y", "aktif", "active", "1", "true", "yes"}
_FALSE_VALUES = {"tidak", "tidak aktif", "nonaktif", "non aktif", "inactive", "0", "false", "no"}
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class LecturerImportError(Exception):
    """Kesalahan import dengan pesan aman untuk ditampilkan ke pengguna."""

    def __init__(self, detail: str | dict[str, Any], *, status_code: int = 400) -> None:
        super().__init__(str(detail))
        self.detail = detail
        self.status_code = status_code


@dataclass
class ImportRow:
    row_number: int
    lecturer_number: str = ""
    full_name: str = ""
    email: str | None = None
    faculty: str = ""
    study_program: str = ""
    max_quota: int | None = None
    is_active: bool = True
    errors: list[str] = field(default_factory=list)


@dataclass
class ParsedImport:
    rows: list[ImportRow]

    @property
    def total_rows(self) -> int:
        return len(self.rows)

    @property
    def valid_rows(self) -> list[ImportRow]:
        return [row for row in self.rows if not row.errors]

    @property
    def invalid_rows(self) -> list[ImportRow]:
        return [row for row in self.rows if row.errors]


def _cell_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, float):
        return str(int(value)) if value.is_integer() else str(value).strip()
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value).strip()


def _normalize_header(value: Any) -> str:
    text = _cell_text(value).casefold().rstrip(":")
    return re.sub(r"[\s_\-]+", " ", text).strip()


def _parse_quota(value: Any) -> int | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value) if value.is_integer() else None
    text = str(value).strip()
    try:
        return int(text)
    except ValueError:
        try:
            number = float(text)
        except ValueError:
            return None
        return int(number) if number.is_integer() else None


def _parse_status(value: Any) -> bool | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return True
    if isinstance(value, bool):
        return value
    text = _cell_text(value).casefold()
    if text in _TRUE_VALUES:
        return True
    if text in _FALSE_VALUES:
        return False
    return None


def _read_file_content(filename: str | None, content: bytes) -> str:
    name = (filename or "").strip()
    if not name:
        raise LecturerImportError("Nama file tidak valid.")
    if not name.casefold().endswith(".xlsx"):
        raise LecturerImportError("Format file harus .xlsx. File .xls atau format lain tidak didukung.")
    if not content:
        raise LecturerImportError("File Excel kosong.")
    if len(content) > MAX_IMPORT_BYTES:
        raise LecturerImportError("Ukuran file melebihi batas 5 MB.", status_code=413)
    if not content.startswith(b"PK"):
        raise LecturerImportError("Isi file bukan berkas XLSX yang valid.")
    return name


def _load_worksheet(filename: str | None, content: bytes):
    _read_file_content(filename, content)
    try:
        workbook = load_workbook(BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl raises berbagai tipe untuk file rusak
        raise LecturerImportError("File Excel tidak dapat dibaca. Pastikan file .xlsx tidak rusak.") from exc
    worksheet = workbook.active
    if worksheet is None:
        workbook.close()
        raise LecturerImportError("File Excel tidak memiliki worksheet.")
    return workbook, worksheet


def _map_headers(header_values: tuple[Any, ...]) -> dict[str, int]:
    columns: dict[str, int] = {}
    for index, value in enumerate(header_values):
        key = _normalize_header(value)
        if not key:
            continue
        field_name = _HEADER_ALIASES.get(key)
        if field_name is None:
            continue
        if field_name in columns:
            label = _REQUIRED_FIELDS.get(field_name, field_name)
            raise LecturerImportError(f"Kolom {label} muncul lebih dari sekali pada header.")
        columns[field_name] = index

    missing = [label for key, label in _REQUIRED_FIELDS.items() if key not in columns]
    if missing:
        raise LecturerImportError(
            "Kolom wajib tidak ditemukan: " + ", ".join(missing) + ". Gunakan template import yang tersedia."
        )
    return columns


def _error_item(row: ImportRow) -> dict[str, Any]:
    return {"row": row.row_number, "message": "; ".join(row.errors)}


def parse_import_workbook(filename: str | None, content: bytes) -> ParsedImport:
    """Baca dan validasi isi XLSX tanpa menyentuh database."""

    workbook, worksheet = _load_worksheet(filename, content)
    try:
        row_iterator = worksheet.iter_rows(values_only=True)
        header_values = next(row_iterator, None)
        if header_values is None:
            raise LecturerImportError("File Excel tidak memiliki header.")
        columns = _map_headers(tuple(header_values))

        rows: list[ImportRow] = []
        seen_nip: dict[str, ImportRow] = {}
        seen_email: dict[str, ImportRow] = {}

        for row_number, values in enumerate(row_iterator, start=2):
            mapped: dict[str, Any] = {}
            for field_name, index in columns.items():
                mapped[field_name] = values[index] if index < len(values) else None

            mapped_values = [mapped.get(field_name) for field_name in columns]
            if all(value is None or (isinstance(value, str) and not value.strip()) for value in mapped_values):
                continue

            if len(rows) >= MAX_IMPORT_ROWS:
                raise LecturerImportError(
                    f"Jumlah baris data melebihi batas {MAX_IMPORT_ROWS} baris per import."
                )

            row = ImportRow(row_number=row_number)
            raw_nip = mapped.get("lecturer_number")
            row.lecturer_number = _cell_text(raw_nip)
            row.full_name = _cell_text(mapped.get("full_name"))
            email = _cell_text(mapped.get("email"))
            row.email = email or None
            row.faculty = _cell_text(mapped.get("faculty"))
            row.study_program = _cell_text(mapped.get("study_program"))
            row.max_quota = _parse_quota(mapped.get("max_quota"))
            status = _parse_status(mapped.get("is_active"))
            row.is_active = True if status is None else status

            if not row.lecturer_number:
                row.errors.append("NIP wajib diisi.")
            elif len(row.lecturer_number) > 50:
                row.errors.append("NIP maksimal 50 karakter.")
            elif (
                isinstance(raw_nip, (int, float))
                and not isinstance(raw_nip, bool)
                and len(_cell_text(raw_nip)) > 15
            ):
                row.errors.append("NIP harus diformat sebagai teks agar digit tidak berubah.")

            if not row.full_name:
                row.errors.append("Nama dosen wajib diisi.")
            elif len(row.full_name) > 150:
                row.errors.append("Nama dosen maksimal 150 karakter.")

            if row.email is not None:
                if len(row.email) > 191:
                    row.errors.append("Email maksimal 191 karakter.")
                elif not _EMAIL_RE.fullmatch(row.email):
                    row.errors.append("Format email tidak valid.")

            if not row.faculty:
                row.errors.append("Fakultas wajib diisi.")
            elif len(row.faculty) > 150:
                row.errors.append("Fakultas maksimal 150 karakter.")

            if not row.study_program:
                row.errors.append("Program studi wajib diisi.")
            elif len(row.study_program) > 150:
                row.errors.append("Program studi maksimal 150 karakter.")

            if row.max_quota is None:
                row.errors.append("Kuota maksimal wajib berupa bilangan bulat minimal 0.")
            elif row.max_quota < 0:
                row.errors.append("Kuota maksimal tidak boleh negatif.")
            elif row.max_quota > 5:
                row.errors.append("Kuota maksimal dosen tidak boleh lebih dari 5.")

            if status is None:
                row.errors.append("Status aktif harus Ya atau Tidak.")

            if row.lecturer_number:
                key = row.lecturer_number.casefold()
                first = seen_nip.get(key)
                if first is not None:
                    if "NIP duplikat dalam file." not in first.errors:
                        first.errors.append(f"NIP duplikat dalam file (baris {row_number}).")
                    row.errors.append(f"NIP duplikat dalam file (baris {first.row_number}).")
                else:
                    seen_nip[key] = row

            if row.email:
                key = row.email.casefold()
                first = seen_email.get(key)
                if first is not None:
                    if "Email duplikat dalam file." not in first.errors:
                        first.errors.append(f"Email duplikat dalam file (baris {row_number}).")
                    row.errors.append(f"Email duplikat dalam file (baris {first.row_number}).")
                else:
                    seen_email[key] = row

            rows.append(row)

        if not rows:
            raise LecturerImportError("File Excel tidak memiliki baris data dosen.")
        return ParsedImport(rows=rows)
    finally:
        workbook.close()


def check_database_conflicts(db: Session, parsed: ParsedImport) -> None:
    """Tambahkan kesalahan pada baris yang NIP/email-nya sudah ada di database."""

    candidates = [row for row in parsed.rows if not row.errors]
    if not candidates:
        return

    nips = [row.lecturer_number for row in candidates if row.lecturer_number]
    if nips:
        existing_nips = {
            str(value).casefold()
            for value in db.execute(
                select(Lecturer.lecturer_number).where(Lecturer.lecturer_number.in_(nips))
            )
            .scalars()
            .all()
            if value is not None
        }
        for row in candidates:
            if row.lecturer_number.casefold() in existing_nips:
                row.errors.append("NIP sudah terdaftar di database.")

    emails = [row.email.lower() for row in candidates if row.email]
    if emails:
        existing_emails = {
            str(value).lower()
            for value in db.execute(
                select(Lecturer.email).where(func.lower(Lecturer.email).in_(emails))
            )
            .scalars()
            .all()
            if value is not None
        }
        for row in candidates:
            if row.email and row.email.lower() in existing_emails:
                row.errors.append("Email sudah digunakan dosen lain.")


def preview_lecturer_import(db: Session, filename: str | None, content: bytes) -> ParsedImport:
    parsed = parse_import_workbook(filename, content)
    check_database_conflicts(db, parsed)
    return parsed


def _details(parsed: ParsedImport, message: str) -> dict[str, Any]:
    return {"message": message, "errors": [_error_item(row) for row in parsed.invalid_rows]}


def import_lecturers(db: Session, filename: str | None, content: bytes) -> ParsedImport:
    """Simpan seluruh baris valid dalam satu transaksi; gagal berarti rollback."""

    parsed = preview_lecturer_import(db, filename, content)

    if parsed.invalid_rows:
        raise LecturerImportError(
            _details(
                parsed,
                f"Import dibatalkan: {len(parsed.invalid_rows)} baris tidak valid. Tidak ada data yang disimpan.",
            ),
            status_code=422,
        )

    if not parsed.valid_rows:
        raise LecturerImportError("Tidak ada data dosen yang dapat disimpan.")

    try:
        for row in parsed.valid_rows:
            lecturer = Lecturer(
                lecturer_number=row.lecturer_number,
                full_name=row.full_name,
                email=row.email,
                faculty=row.faculty,
                study_program=row.study_program,
                is_active=1 if row.is_active else 0,
            )
            lecturer.quota = LecturerQuota(max_quota=row.max_quota or 0, used_quota=0)
            db.add(lecturer)
        db.flush()
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise LecturerImportError(
            {
                "message": "Import dibatalkan: NIP atau email dosen sudah digunakan. Tidak ada data yang disimpan.",
                "errors": [],
            },
            status_code=409,
        ) from exc
    except Exception:
        db.rollback()
        raise

    return parsed


def build_import_template() -> bytes:
    """Bangun template XLSX dengan header dan sheet petunjuk."""

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Data Dosen"
    worksheet.append(TEMPLATE_HEADERS)

    header_fill = PatternFill("solid", fgColor="6F4A2D")
    header_font = Font(bold=True, color="FFFFFF")
    for cell in worksheet[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    widths = {"A": 24, "B": 32, "C": 30, "D": 24, "E": 26, "F": 16, "G": 14}
    for column, width in widths.items():
        worksheet.column_dimensions[column].width = width
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = "A1:G1"

    # Format kolom NIP sebagai teks agar digit panjang tidak berubah.
    for row_number in range(2, MAX_IMPORT_ROWS + 2):
        worksheet.cell(row=row_number, column=1).number_format = "@"

    status_validation = DataValidation(type="list", formula1='"Ya,Tidak"', allow_blank=True)
    status_validation.error = "Gunakan Ya atau Tidak."
    status_validation.errorTitle = "Status aktif tidak valid"
    worksheet.add_data_validation(status_validation)
    status_validation.add(f"G{2}:G{MAX_IMPORT_ROWS + 1}")

    quota_validation = DataValidation(type="whole", operator="greaterThanOrEqual", formula1="0", allow_blank=False)
    quota_validation.error = "Kuota maksimal harus bilangan bulat minimal 0."
    quota_validation.errorTitle = "Kuota tidak valid"
    worksheet.add_data_validation(quota_validation)
    quota_validation.add(f"F{2}:F{MAX_IMPORT_ROWS + 1}")

    guide = workbook.create_sheet("Petunjuk")
    guide.append(["Petunjuk Import Data Dosen"])
    guide["A1"].font = Font(bold=True, size=14)
    guide.append([])
    instructions = [
        "1. Isi data pada sheet 'Data Dosen' mulai baris 2. Jangan mengubah nama header.",
        "2. Kolom wajib: NIP, Nama Dosen, Fakultas, Program Studi, Kuota Maksimal.",
        "3. Email dan Status Aktif opsional. Status kosong dianggap aktif (Ya).",
        "4. NIP wajib unik, baik di dalam file maupun terhadap data yang sudah terdaftar.",
        "5. Format kolom NIP sebagai teks agar digit panjang tidak berubah.",
        "6. Kuota Maksimal berupa bilangan bulat minimal 0. Kuota terpakai selalu dimulai dari 0.",
        "7. Import bersifat atomik: jika ada satu baris tidak valid, seluruh import dibatalkan.",
        "8. Maksimal 1000 baris data dan ukuran file 5 MB.",
    ]
    for line in instructions:
        guide.append([line])
    guide.column_dimensions["A"].width = 100

    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()
