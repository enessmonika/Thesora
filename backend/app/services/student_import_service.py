"""Import data mahasiswa dari file Excel (XLSX) secara atomik.

Alur: unggah file -> baca dengan openpyxl -> validasi baris dan konflik
database -> buat akun `users` + profil `students` + relasi untuk SEMUA baris
dalam satu transaksi MariaDB. Jika satu baris saja gagal, seluruh import
dibatalkan (rollback). Tidak ada sebagian data yang disimpan.

Reuse mekanisme yang sudah ada: hashing password `app.core.security.hash_password`
(Argon2id), model `User`, `Student`, role `mahasiswa`, `must_change_password`.
Kata sandi tidak pernah disimpan plaintext, tidak dikembalikan di response,
tidak di-log.
"""

from __future__ import annotations

import re
import zipfile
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

from app.core.security import hash_password
from app.models.student import Student
from app.models.user import User

MAX_IMPORT_BYTES = 5 * 1024 * 1024
MAX_IMPORT_ROWS = 1000

TEMPLATE_HEADERS = [
    "Nama Lengkap",
    "NIM",
    "Fakultas",
    "Program Studi",
    "Angkatan",
    "Tanggal Lahir",
    "Email",
]

_FIELD_BY_HEADER_ALIAS = {
    "nama lengkap": "full_name",
    "nama": "full_name",
    "nim": "student_number",
    "nomor induk mahasiswa": "student_number",
    "nomor induk mahasiswa (nim)": "student_number",
    "fakultas": "faculty",
    "program studi": "study_program",
    "prodi": "study_program",
    "angkatan": "cohort_year",
    "angkatan (tahun masuk)": "cohort_year",
    "tahun angkatan": "cohort_year",
    "tanggal lahir": "date_of_birth",
    "email": "email",
    "e-mail": "email",
}

# Kolom header wajib.
_REQUIRED_FIELDS = {
    "full_name": "Nama Lengkap",
    "student_number": "NIM",
    "faculty": "Fakultas",
    "study_program": "Program Studi",
    "cohort_year": "Angkatan",
    "date_of_birth": "Tanggal Lahir",
    "email": "Email",
}

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class StudentImportError(Exception):
    """Kesalahan import dengan pesan aman untuk ditampilkan ke pengguna."""

    def __init__(self, detail: str | dict[str, Any], *, status_code: int = 400) -> None:
        super().__init__(str(detail))
        self.detail = detail
        self.status_code = status_code


@dataclass
class ImportRow:
    row_number: int
    full_name: str = ""
    student_number: str = ""
    faculty: str = ""
    study_program: str = ""
    cohort_year: int | None = None
    date_of_birth: date | None = None
    email: str = ""
    initial_password: str = ""  # hanya dipakai internal; tidak pernah dikembalikan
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
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return str(int(value)) if value.is_integer() else str(value).strip()
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def _normalize_header(value: Any) -> str:
    text = _cell_text(value).casefold().rstrip(":")
    return re.sub(r"[\s_\-]+", " ", text).strip()


def _parse_cohort_year(value: Any) -> int | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value) if value.is_integer() else None
    text = str(value).strip()
    if re.fullmatch(r"[+-]?\d+", text):
        try:
            return int(text)
        except ValueError:
            return None
    try:
        number = float(text)
    except ValueError:
        return None
    return int(number) if number.is_integer() else None


def _parse_date_value(value: Any) -> date | None:
    """Parse tanggal ISO (YYYY-MM-DD); return None kalau kosong; raise ValueError kalau invalid."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (int, float)) or isinstance(value, bool):
        raise ValueError("Tanggal Lahir harus berformat tanggal valid (YYYY-MM-DD).")
    text = str(value).strip()
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise ValueError("Tanggal Lahir harus berformat tanggal valid (YYYY-MM-DD).") from exc


def _check_xlsx_content(filename: str | None, content: bytes) -> None:
    name = (filename or "").strip()
    if not name:
        raise StudentImportError("Nama file tidak valid.")
    if not name.casefold().endswith(".xlsx"):
        raise StudentImportError("Format file harus .xlsx. File .xls atau format lain tidak didukung.")
    if not content:
        raise StudentImportError("File Excel kosong.")
    if len(content) > MAX_IMPORT_BYTES:
        raise StudentImportError("Ukuran file melebihi batas 5 MB.", status_code=413)
    if not content.startswith(b"PK"):
        raise StudentImportError("Isi file bukan berkas XLSX yang valid.")
    # Verifikasi isi file, bukan hanya ekstensi: harus berkas XLSX (ZIP) yang berisi workbook.
    try:
        with zipfile.ZipFile(BytesIO(content)) as archive:
            names = set(archive.namelist())
    except zipfile.BadZipFile as exc:
        raise StudentImportError("Isi file bukan berkas XLSX yang valid.") from exc
    if "xl/workbook.xml" not in names or "[Content_Types].xml" not in names:
        raise StudentImportError("Isi file bukan berkas XLSX yang valid.")


def _load_worksheet(filename: str | None, content: bytes):
    _check_xlsx_content(filename, content)
    try:
        workbook = load_workbook(BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl raises berbagai tipe untuk file rusak
        raise StudentImportError("File Excel tidak dapat dibaca. Pastikan file .xlsx tidak rusak.") from exc

    worksheet = None
    sheet_names = list(getattr(workbook, "sheetnames", []) or [])
    if "Data Mahasiswa" in sheet_names:
        worksheet = workbook["Data Mahasiswa"]
    elif workbook.active is not None:
        worksheet = workbook.active
    if worksheet is None:
        workbook.close()
        raise StudentImportError("File Excel tidak memiliki worksheet.")
    return workbook, worksheet


def _map_headers(header_values: tuple[Any, ...]) -> dict[str, int]:
    columns: dict[str, int] = {}
    for index, value in enumerate(header_values):
        key = _normalize_header(value)
        if not key:
            continue
        field_name = _FIELD_BY_HEADER_ALIAS.get(key)
        if field_name is None:
            continue  # kolom tambahan diabaikan
        if field_name in columns:
            label = _REQUIRED_FIELDS.get(field_name, field_name)
            raise StudentImportError(f"Kolom {label} muncul lebih dari sekali pada header.")
        columns[field_name] = index

    missing = [label for key, label in _REQUIRED_FIELDS.items() if key not in columns]
    if missing:
        raise StudentImportError(
            "Kolom wajib tidak ditemukan: " + ", ".join(missing) + ". Gunakan template import yang tersedia."
        )
    return columns


def parse_import_workbook(filename: str | None, content: bytes) -> ParsedImport:
    """Baca dan validasi isi XLSX tanpa menyentuh database."""

    workbook, worksheet = _load_worksheet(filename, content)
    try:
        row_iterator = worksheet.iter_rows(values_only=True)
        header_values = next(row_iterator, None)
        if header_values is None:
            raise StudentImportError("File Excel tidak memiliki header.")
        columns = _map_headers(tuple(header_values))

        rows: list[ImportRow] = []
        seen_nim: dict[str, ImportRow] = {}
        seen_email: dict[str, ImportRow] = {}

        for row_number, values in enumerate(row_iterator, start=2):
            mapped: dict[str, Any] = {}
            for field_name, index in columns.items():
                mapped[field_name] = values[index] if index < len(values) else None

            # Baris kosong dilewati (hanya kolom yang dipetakan yang diperiksa).
            mapped_values = [mapped.get(field_name) for field_name in columns]
            if all(value is None or (isinstance(value, str) and not value.strip()) for value in mapped_values):
                continue

            if len(rows) >= MAX_IMPORT_ROWS:
                raise StudentImportError(
                    f"Jumlah baris data melebihi batas {MAX_IMPORT_ROWS} baris per import."
                )

            row = ImportRow(row_number=row_number)

            # --- Nama lengkap
            full_name = _cell_text(mapped.get("full_name"))
            row.full_name = full_name
            if not full_name:
                row.errors.append("Nama Lengkap wajib diisi.")
            elif len(full_name) > 150:
                row.errors.append("Nama Lengkap maksimal 150 karakter.")

            # --- NIM
            raw_nim = mapped.get("student_number")
            student_number = _cell_text(raw_nim)
            row.student_number = student_number
            if not student_number:
                row.errors.append("NIM wajib diisi.")
            elif len(student_number) > 50:
                row.errors.append("NIM maksimal 50 karakter.")

            # --- Fakultas
            faculty = _cell_text(mapped.get("faculty"))
            row.faculty = faculty
            if not faculty:
                row.errors.append("Fakultas wajib diisi.")
            elif len(faculty) > 150:
                row.errors.append("Fakultas maksimal 150 karakter.")

            # --- Program Studi
            study_program = _cell_text(mapped.get("study_program"))
            row.study_program = study_program
            if not study_program:
                row.errors.append("Program Studi wajib diisi.")
            elif len(study_program) > 150:
                row.errors.append("Program Studi maksimal 150 karakter.")

            # --- Angkatan (tahun valid; mengikuti SMALLINT UNSIGNED sistem 1-32767)
            raw_cohort = mapped.get("cohort_year")
            if raw_cohort is None or (isinstance(raw_cohort, str) and not raw_cohort.strip()):
                row.errors.append("Angkatan wajib diisi.")
            else:
                cohort_year = _parse_cohort_year(raw_cohort)
                if cohort_year is None:
                    row.errors.append("Angkatan harus berupa tahun yang valid.")
                elif cohort_year < 1 or cohort_year > 32767:
                    row.errors.append("Angkatan harus berupa tahun yang valid (1-32767).")
                else:
                    row.cohort_year = cohort_year

            # --- Tanggal Lahir (wajib; digunakan membuat kata sandi awal otomatis YYYYMMDD)
            raw_dob = mapped.get("date_of_birth")
            if raw_dob is None or (isinstance(raw_dob, str) and not raw_dob.strip()):
                row.errors.append("Tanggal Lahir wajib diisi.")
            else:
                try:
                    row.date_of_birth = _parse_date_value(raw_dob)
                except ValueError:
                    row.errors.append("Tanggal Lahir harus berformat tanggal valid (YYYY-MM-DD).")

            if row.date_of_birth is not None:
                # Kata sandi awal dibuat di backend dari tanggal lahir; tidak pernah dibaca dari Excel.
                row.initial_password = row.date_of_birth.strftime("%Y%m%d")

            # --- Email
            email = _cell_text(mapped.get("email"))
            row.email = email.lower()
            if not email:
                row.errors.append("Email wajib diisi.")
            elif len(email) > 191:
                row.errors.append("Email maksimal 191 karakter.")
            elif not _EMAIL_RE.fullmatch(email):
                row.errors.append("Format email tidak valid.")

            # --- Duplikat di dalam file
            if student_number:
                key = student_number.casefold()
                first = seen_nim.get(key)
                if first is not None:
                    first.errors.append(f"NIM duplikat dalam file (baris {row_number}).")
                    row.errors.append(f"NIM duplikat dalam file (baris {first.row_number}).")
                else:
                    seen_nim[key] = row

            if row.email:
                key = row.email.casefold()
                first = seen_email.get(key)
                if first is not None:
                    first.errors.append(f"Email duplikat dalam file (baris {row_number}).")
                    row.errors.append(f"Email duplikat dalam file (baris {first.row_number}).")
                else:
                    seen_email[key] = row

            rows.append(row)

        if not rows:
            raise StudentImportError("File Excel tidak memiliki baris data mahasiswa.")
        return ParsedImport(rows=rows)
    finally:
        workbook.close()


def check_database_conflicts(db: Session, parsed: ParsedImport) -> None:
    """Tambahkan kesalahan pada baris yang NIM/email-nya sudah ada di database."""

    candidates = [row for row in parsed.rows if not row.errors]
    if not candidates:
        return

    nims = [row.student_number for row in candidates if row.student_number]
    if nims:
        existing_nims = {
            str(value).casefold()
            for value in db.execute(
                select(Student.student_number).where(
                    func.lower(Student.student_number).in_([nim.casefold() for nim in nims])
                )
            )
            .scalars()
            .all()
            if value is not None
        }
        for row in candidates:
            if row.student_number.casefold() in existing_nims:
                row.errors.append("NIM sudah terdaftar di database.")

    emails = [row.email for row in candidates if row.email]
    if emails:
        existing_emails = {
            str(value).lower()
            for value in db.execute(
                select(User.email).where(func.lower(User.email).in_([email.lower() for email in emails]))
            )
            .scalars()
            .all()
            if value is not None
        }
        for row in candidates:
            if row.email.lower() in existing_emails:
                row.errors.append("Email sudah digunakan.")


def preview_student_import(db: Session, filename: str | None, content: bytes) -> ParsedImport:
    parsed = parse_import_workbook(filename, content)
    check_database_conflicts(db, parsed)
    return parsed


def _details(parsed: ParsedImport, message: str) -> dict[str, Any]:
    return {
        "message": message,
        "errors": [{"row": row.row_number, "message": "; ".join(row.errors)} for row in parsed.invalid_rows],
    }


def import_students(db: Session, filename: str | None, content: bytes) -> ParsedImport:
    """Simpan seluruh baris dalam satu transaksi; gagal berarti rollback total.

    Untuk setiap baris valid dibuat:
    - `users` (role `mahasiswa`, password Argon2id, `must_change_password`, aktif)
    - `students` (relasi `user_id`, NIM, nama, fakultas, prodi, angkatan, tanggal lahir)
    """

    try:
        # Validasi ULANG di server; jangan hanya mengandalkan hasil preview.
        parsed = preview_student_import(db, filename, content)

        if parsed.invalid_rows:
            raise StudentImportError(
                _details(
                    parsed,
                    f"Import dibatalkan: {len(parsed.invalid_rows)} baris tidak valid. Tidak ada data yang disimpan.",
                ),
                status_code=422,
            )

        if not parsed.valid_rows:
            raise StudentImportError("Tidak ada data mahasiswa yang dapat disimpan.")

        for row in parsed.valid_rows:
            user = User(
                name=row.full_name,
                email=row.email.lower(),
                password_hash=hash_password(row.initial_password),
                role="mahasiswa",
                is_active=1,
                must_change_password=True,
                nip=None,
            )
            db.add(user)
            db.flush()

            student = Student(
                user_id=user.id,
                student_number=row.student_number,
                full_name=row.full_name,
                study_program=row.study_program,
                faculty=row.faculty,
                cohort_year=row.cohort_year,
                date_of_birth=row.date_of_birth,
            )
            db.add(student)
            db.flush()

        db.commit()
    except StudentImportError:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise StudentImportError(
            {
                "message": "Import dibatalkan: NIM atau email sudah digunakan, atau data tidak valid. Tidak ada data yang disimpan.",
                "errors": [],
            },
            status_code=409,
        ) from exc
    except Exception:
        db.rollback()
        raise

    return parsed


def build_import_template() -> bytes:
    """Bangun template XLSX resmi dengan header dan sheet petunjuk."""

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Data Mahasiswa"
    worksheet.append(TEMPLATE_HEADERS)

    header_fill = PatternFill("solid", fgColor="6F4A2D")
    header_font = Font(bold=True, color="FFFFFF")
    for cell in worksheet[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    widths = {"A": 30, "B": 22, "C": 26, "D": 28, "E": 14, "F": 18, "G": 32}
    for column, width in widths.items():
        worksheet.column_dimensions[column].width = width
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = "A1:G1"

    last_row = MAX_IMPORT_ROWS + 1

    # NIM harus berformat teks agar angka tidak berubah (mis. digit depan tidak hilang).
    for row_number in range(2, last_row + 1):
        worksheet.cell(row=row_number, column=2).number_format = "@"  # kolom NIM
        worksheet.cell(row=row_number, column=6).number_format = "yyyy-mm-dd"  # Tanggal Lahir

    angkatan_validation = DataValidation(type="whole", operator="between", formula1="1", formula2="32767", allow_blank=False)
    angkatan_validation.error = "Angkatan harus berupa tahun yang valid."
    angkatan_validation.errorTitle = "Angkatan tidak valid"
    worksheet.add_data_validation(angkatan_validation)
    angkatan_validation.add(f"E2:E{last_row}")

    date_validation = DataValidation(type="date", allow_blank=False)
    date_validation.error = "Tanggal lahir wajib diisi dan harus berformat tanggal valid."
    date_validation.errorTitle = "Tanggal lahir tidak valid"
    worksheet.add_data_validation(date_validation)
    date_validation.add(f"F2:F{last_row}")

    guide = workbook.create_sheet("Petunjuk")
    guide.append(["Petunjuk Import Data Mahasiswa"])
    guide["A1"].font = Font(bold=True, size=14)
    guide.append([])
    instructions = [
        "1. Isi data pada sheet 'Data Mahasiswa' mulai baris 2. Jangan mengubah nama header.",
        "2. Kolom wajib: Nama Lengkap, NIM, Fakultas, Program Studi, Angkatan, Tanggal Lahir, Email.",
        "3. Tanggal Lahir wajib diisi; format tanggal valid (YYYY-MM-DD). Kata sandi awal dibuat otomatis dari Tanggal Lahir format YYYYMMDD.",
        "4. Kolom NIM harus berformat teks agar angka/leading zero tidak berubah.",
        "5. NIM wajib unik, baik di dalam file maupun terhadap data yang sudah terdaftar.",
        "6. Email harus memiliki format valid dan unik, baik di dalam file maupun terhadap akun yang sudah terdaftar.",
        "7. Angkatan harus berupa tahun yang valid.",
        "8. Kata sandi awal dibuat otomatis berdasarkan tanggal lahir mahasiswa. Tidak perlu mengisi kata sandi di Excel.",
        "9. Kata sandi awal tidak pernah disimpan plaintext; hanya hash disimpan di users.password_hash.",
        "10. Mahasiswa login dengan NIM + kata sandi awal; anjuran ganti kata sandi melalui Profil Mahasiswa.",
        "11. Import bersifat atomik: jika ada satu baris tidak valid, seluruh import dibatalkan.",
        "12. Maksimal 1000 baris data dan ukuran file 5 MB. Hanya file .xlsx.",
    ]
    for line in instructions:
        guide.append([line])
    guide.column_dimensions["A"].width = 110

    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()
