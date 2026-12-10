"""CLI manual untuk membuat/mengecek akun development lokal Thesora.

Jalankan secara eksplisit (tidak dipanggil saat startup FastAPI):
    cd backend
    python -m app.cli.create_dev_accounts --help

Tool ini hanya boleh digunakan untuk target development lokal yang diverifikasi:
127.0.0.1:3314/thesora_db
"""

from __future__ import annotations

import argparse
import getpass
import sys
from typing import Sequence

from app.core.config import settings
from app.core.database import SessionLocal
from app.services.dev_account_bootstrap_service import (
    DevAccountBootstrapError,
    KaprodiAccountInput,
    MahasiswaAccountInput,
    ensure_kaprodi_account,
    ensure_mahasiswa_account,
    validate_target_settings,
    verify_runtime_target,
)

EXPECTED_TARGET = "127.0.0.1:3314/thesora_db"


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.cli.create_dev_accounts",
        description=(
            "Buat/cek akun development lokal Thesora (manual). "
            "Tidak untuk production/recovery/database lama."
        ),
    )
    parser.add_argument(
        "--confirm-target",
        required=True,
        help="Konfirmasi target DB eksplisit. Nilai wajib: 127.0.0.1:3314/thesora_db",
    )
    parser.add_argument(
        "--only",
        choices=["both", "kaprodi", "mahasiswa"],
        default="both",
        help="Pilih akun yang diproses. Default: both.",
    )
    parser.add_argument("--kaprodi-name", help="Nama kaprodi")
    parser.add_argument("--kaprodi-email", help="Email kontak kaprodi (bukan identitas login)")
    parser.add_argument("--kaprodi-nip", help="NIP kaprodi (dipakai login)")
    parser.add_argument("--mahasiswa-name", help="Nama mahasiswa")
    parser.add_argument("--mahasiswa-email", help="Email akun mahasiswa (unik, untuk data users)")
    parser.add_argument("--mahasiswa-nim", help="NIM mahasiswa (dipakai login)")
    parser.add_argument("--study-program", default=None, help="Program studi mahasiswa (opsional)")
    parser.add_argument(
        "--must-change-password",
        action="store_true",
        help="Tandai akun agar wajib ganti password saat login pertama (hanya saat akun dibuat baru)",
    )
    return parser


def _read_password(prompt: str) -> str:
    # Password hanya lewat prompt tersembunyi (tidak lewat argumen proses / source code).
    first = getpass.getpass(prompt)
    second = getpass.getpass("Konfirmasi password: ")
    if first != second:
        raise DevAccountBootstrapError("Konfirmasi password tidak cocok.")
    return first


def _require_args(args: argparse.Namespace, names: list[str], role_label: str) -> None:
    missing = [name for name in names if not getattr(args, name.replace("-", "_"))]
    if missing:
        flags = ", ".join(f"--{name}" for name in missing)
        raise DevAccountBootstrapError(f"Argumen wajib untuk {role_label}: {flags}")


def main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    try:
        validate_target_settings(settings, args.confirm_target)

        process_kaprodi = args.only in {"both", "kaprodi"}
        process_mahasiswa = args.only in {"both", "mahasiswa"}

        if process_kaprodi:
            _require_args(args, ["kaprodi-name", "kaprodi-email", "kaprodi-nip"], "kaprodi")
        if process_mahasiswa:
            _require_args(args, ["mahasiswa-name", "mahasiswa-email", "mahasiswa-nim"], "mahasiswa")

        db = SessionLocal()
        try:
            # Guard identitas runtime DB (read-only) sebelum tulis apa pun.
            verify_runtime_target(db)

            kaprodi_result = None
            mahasiswa_result = None

            if process_kaprodi:
                # Cek dulu tanpa password agar akun valid yang sudah ada bisa dilewati aman.
                from app.services.dev_account_bootstrap_service import _get_user_by_email, _get_user_by_nip, normalize_email, normalize_nip

                kaprodi_email = normalize_email(args.kaprodi_email)
                kaprodi_nip = normalize_nip(args.kaprodi_nip)
                existing_by_email = _get_user_by_email(db, kaprodi_email)
                existing_by_nip = _get_user_by_nip(db, kaprodi_nip)

                if existing_by_email is not None or existing_by_nip is not None:
                    # Validasi kecocokan identitas dilakukan oleh ensure_*; jangan prompt password.
                    kaprodi_password = "unused-skip-check"  # tidak dipakai saat skip
                else:
                    kaprodi_password = _read_password("Password akun kaprodi development: ")

                kaprodi = KaprodiAccountInput(
                    name=args.kaprodi_name,
                    email=args.kaprodi_email,
                    nip=args.kaprodi_nip,
                    password=kaprodi_password,
                    must_change_password=bool(args.must_change_password),
                )
                kaprodi_result = ensure_kaprodi_account(db, kaprodi)

            if process_mahasiswa:
                from app.services.dev_account_bootstrap_service import _get_student_by_nim, _get_user_by_email, normalize_email, normalize_nim

                mahasiswa_email = normalize_email(args.mahasiswa_email)
                mahasiswa_nim = normalize_nim(args.mahasiswa_nim)
                existing_user = _get_user_by_email(db, mahasiswa_email)
                existing_student = _get_student_by_nim(db, mahasiswa_nim)

                if existing_user is not None or existing_student is not None:
                    mahasiswa_password = "unused-skip-check"  # tidak dipakai saat skip
                else:
                    mahasiswa_password = _read_password("Password akun mahasiswa development: ")

                mahasiswa = MahasiswaAccountInput(
                    name=args.mahasiswa_name,
                    email=args.mahasiswa_email,
                    nim=args.mahasiswa_nim,
                    password=mahasiswa_password,
                    study_program=args.study_program,
                    must_change_password=bool(args.must_change_password),
                )
                mahasiswa_result = ensure_mahasiswa_account(db, mahasiswa)
        finally:
            db.close()

        # Output aman: tanpa password/hash/token.
        print("Proses akun development lokal selesai.")
        if kaprodi_result is not None:
            status = "dibuat" if kaprodi_result.created else "sudah ada (dilewati)"
            user = kaprodi_result.user
            print(f"- Kaprodi: {status}; id={user.id}, email={user.email}, nip={user.nip}, role={user.role}")
        if mahasiswa_result is not None:
            status = "dibuat" if mahasiswa_result.created else "sudah ada (dilewati)"
            user = mahasiswa_result.user
            student = mahasiswa_result.student
            print(
                "- Mahasiswa: "
                f"{status}; id={user.id}, email={user.email}, role={user.role}, "
                f"nim={student.student_number}, student_id={student.id}"
            )
        print(f"- Target diverifikasi: {EXPECTED_TARGET}")
        return 0
    except DevAccountBootstrapError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print("ERROR: Dibatalkan.", file=sys.stderr)
        return 130
    except Exception:
        # Jangan bocorkan detail sensitif (credential/DSN).
        print("ERROR: Gagal memproses akun development lokal.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
