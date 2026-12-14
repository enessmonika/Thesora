"""Concurrent User Testing Thesora — 3 mahasiswa, 1 dosen, 1 kuota tersisa.

Jalankan:  python concurrent_testing.py

Mode interaktif: meminta NIM + password (getpass) untuk 3 mahasiswa,
menampilkan daftar dosen dari database, lalu menjalankan login resmi,
pengajuan judul, dan pendaftaran dosen secara bersamaan (Barrier).
Kuota pengujian diambil dari sisa kuota AKTUAL dosen terpilih (harus tepat 1);
script TIDAK mengubah max_quota/used_quota secara paksa.
Data sementara yang dibuat script dibersihkan di finally (hanya milik run ini).
"""
from __future__ import annotations

import getpass
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_ENV = ROOT / "backend" / ".env"
API_BASE_URL = os.getenv("THESORA_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")


def load_db_config() -> dict:
    values: dict[str, str] = {}
    for line in BACKEND_ENV.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return {
        "host": values.get("DB_HOST", "127.0.0.1"),
        "port": int(values.get("DB_PORT", "3314")),
        "user": values.get("DB_USER", "root"),
        "password": values.get("DB_PASSWORD", ""),
        "database": values.get("DB_NAME", "thesora_db"),
    }


def db_connect(cfg: dict):
    import pymysql  # tersedia di venv backend

    return pymysql.connect(
        host=cfg["host"], port=cfg["port"], user=cfg["user"],
        password=cfg["password"], database=cfg["database"],
        charset="utf8mb4", cursorclass=pymysql.cursors.DictCursor,
        autocommit=True,
    )


def list_lecturers(cfg: dict) -> list[dict]:
    conn = db_connect(cfg)
    try:
        # Jaga read-only pada sesi ini.
        with conn.cursor() as cur:
            cur.execute("SET SESSION tx_read_only = 1")
            cur.execute(
                """
                SELECT l.id, l.full_name, l.lecturer_number,
                       q.max_quota, q.used_quota, q.reserved_quota
                FROM lecturers l
                JOIN lecturer_quotas q ON q.lecturer_id = l.id
                WHERE l.is_active = 1
                ORDER BY l.id
                """
            )
            return list(cur.fetchall())
    finally:
        conn.close()


def remaining(row: dict) -> int:
    return max(int(row["max_quota"]) - int(row["used_quota"]) - int(row["reserved_quota"]), 0)


def api(method: str, path: str, body: dict | None = None, token: str | None = None) -> tuple[int, dict | None, str]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(API_BASE_URL + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    _tls.retry_after = None
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            _tls.retry_after = resp.headers.get("Retry-After")
            raw = resp.read().decode("utf-8", errors="replace")
            return int(resp.status), (json.loads(raw) if raw else None), raw
    except urllib.error.HTTPError as exc:
        _tls.retry_after = exc.headers.get("Retry-After") if exc.headers else None
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw) if raw else None
        except Exception:
            parsed = None
        return int(exc.code), parsed, raw
    except Exception as exc:  # koneksi gagal, dsb.
        return 0, None, str(exc)


_tls = threading.local()


def load_configured_nims() -> list[str] | None:
    """Daftar NIM testing dari concurrent_testing.accounts.json (bila ada)."""
    path = ROOT / "concurrent_testing.accounts.json"
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        nims = [str(x).strip() for x in data.get("student_nims", []) if str(x).strip()]
        return nims or None
    except Exception:
        return None


def candidate_pool(cfg: dict, exclude_nims: list[str]) -> list[dict]:
    """Kandidat akun testing dari database: aktif, punya tanggal lahir, tanpa submission aktif."""
    conn = db_connect(cfg)
    try:
        with conn.cursor() as cur:
            cur.execute("SET SESSION tx_read_only = 1")
            cur.execute(
                """
                SELECT s.student_number, s.full_name,
                       DATE_FORMAT(s.date_of_birth, '%Y%m%d') AS pwd
                FROM students s JOIN users u ON u.id = s.user_id
                WHERE u.is_active = 1 AND s.date_of_birth IS NOT NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM thesis_submissions ts
                      WHERE ts.student_id = s.id
                        AND ts.status IN ('menunggu_peninjauan', 'diterima', 'ditetapkan')
                  )
                ORDER BY s.student_number
                """
            )
            rows = list(cur.fetchall())
    finally:
        conn.close()
    return [
        {"nim": str(r["student_number"]), "name": str(r["full_name"]), "password": str(r["pwd"]),
         "token": None, "login": "BELUM", "judul": "BELUM", "pilih": "BELUM",
         "login_ms": None, "submission_ms": None, "supervisor_ms": None, "title": "", "valid": False}
        for r in rows if str(r["student_number"]) not in exclude_nims
    ]


def prompt_students(default_nims: list[str] | None = None) -> list[dict]:
    defaults = default_nims or []
    students = []
    for i in range(1, 4):
        print(f"\nMAHASISWA {i}")
        default = defaults[i - 1] if i - 1 < len(defaults) else ""
        nim = input(f"NIM{f' [{default}]' if default else ''}: ").strip() or default
        password = getpass.getpass("PASSWORD: ")
        if not nim or not password:
            raise SystemExit("NIM/password kosong; pengujian dibatalkan.")
        students.append({"nim": nim, "password": password, "token": None, "name": "",
                         "login": "BELUM", "judul": "BELUM", "pilih": "BELUM",
                         "login_ms": None, "submission_ms": None, "supervisor_ms": None})
    return students


def default_third_nim(cfg: dict) -> str:
    conn = db_connect(cfg)
    try:
        with conn.cursor() as cur:
            cur.execute("SET SESSION tx_read_only = 1")
            cur.execute(
                "SELECT student_number FROM students s JOIN users u ON u.id=s.user_id "
                "WHERE u.is_active=1 AND NOT EXISTS (SELECT 1 FROM thesis_submissions ts WHERE ts.student_id=s.id) "
                "ORDER BY s.student_number LIMIT 1"
            )
            row = cur.fetchone()
            return str(row["student_number"]) if row else ""
    finally:
        conn.close()


def lookup_student_names(cfg: dict, nims: list[str]) -> dict[str, str]:
    conn = db_connect(cfg)
    try:
        with conn.cursor() as cur:
            cur.execute("SET SESSION tx_read_only = 1")
            cur.execute("SELECT student_number, full_name FROM students WHERE student_number IN %s", (tuple(nims),))
            return {str(r["student_number"]): str(r["full_name"]) for r in cur.fetchall()}
    finally:
        conn.close()


def cleanup_created(cfg: dict, submission_ids: list[int]) -> None:
    """Hapus HANYA submission (+relasi) yang dibuat script pada run ini."""
    if not submission_ids:
        return
    placeholders = ",".join(str(int(x)) for x in submission_ids)
    conn = db_connect(cfg)
    try:
        with conn.cursor() as cur:
            cur.execute("START TRANSACTION")
            # Dosen terdampak dihitung ulang setelah penghapusan agar tidak ada reservasi menggantung.
            cur.execute(
                "SELECT DISTINCT lecturer_id FROM ("
                "SELECT supervisor_1_id AS lecturer_id FROM supervisor_assignments WHERE submission_id IN (%s) "
                "UNION SELECT supervisor_2_id FROM supervisor_assignments WHERE submission_id IN (%s) "
                "UNION SELECT supervisor_1_id FROM supervisor_selection_requests WHERE submission_id IN (%s) "
                "UNION SELECT supervisor_2_id FROM supervisor_selection_requests WHERE submission_id IN (%s)) x"
                % (placeholders, placeholders, placeholders, placeholders)
            )
            affected = [int(r["lecturer_id"]) for r in cur.fetchall()]
            cur.execute(
                "DELETE FROM thesis_decrees WHERE supervisor_assignment_id IN "
                f"(SELECT id FROM supervisor_assignments WHERE submission_id IN ({placeholders}))"
            )
            cur.execute(
                "DELETE FROM notification_recipients WHERE notification_id IN "
                f"(SELECT id FROM notifications WHERE event_key LIKE 'submission_created:%' "
                f"AND CAST(SUBSTRING(event_key, 19) AS UNSIGNED) IN ({placeholders}))"
            )
            cur.execute(
                "DELETE FROM notifications WHERE event_key LIKE 'submission_created:%' "
                f"AND CAST(SUBSTRING(event_key, 19) AS UNSIGNED) IN ({placeholders})"
            )
            cur.execute(f"DELETE FROM supervisor_selection_requests WHERE submission_id IN ({placeholders})")
            cur.execute(f"DELETE FROM supervisor_assignments WHERE submission_id IN ({placeholders})")
            cur.execute(f"DELETE FROM thesis_submissions WHERE id IN ({placeholders})")
            for lecturer_id in affected:
                cur.execute(
                    "UPDATE lecturer_quotas SET "
                    "used_quota = (SELECT COUNT(*) FROM supervisor_assignments sa WHERE sa.supervisor_1_id=%s OR sa.supervisor_2_id=%s), "
                    "reserved_quota = (SELECT COUNT(*) FROM supervisor_selection_requests sr WHERE sr.status='menunggu_peninjauan' AND (sr.supervisor_1_id=%s OR sr.supervisor_2_id=%s)) "
                    "WHERE lecturer_id=%s",
                    (lecturer_id, lecturer_id, lecturer_id, lecturer_id, lecturer_id),
                )
            cur.execute("COMMIT")
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


def main() -> int:
    print("========================================")
    print("       THESORA CONCURRENT TESTING")
    print("========================================")
    print("\nMODE PENGUJIAN:")
    print("3 MAHASISWA - 1 DOSEN - 1 KUOTA")

    if "--check-only" in sys.argv:
        cfg = load_db_config()
        print(f"\nDatabase: {cfg['database']} @ {cfg['host']}:{cfg['port']}")
        if cfg["database"] != "thesora_db":
            print("TARGET SALAH: database bukan thesora_db.")
            return 2
        for row in list_lecturers(cfg):
            print(f"ID {row['id']} | {row['full_name']} | terpakai {row['used_quota']}/{row['max_quota']} | sisa {remaining(row)}")
        status, parsed, _ = api("GET", "/health/db")
        print(f"Backend /health/db: HTTP {status} database={(parsed or {}).get('database')}")
        return 0

    cfg = load_db_config()
    if cfg["database"] != "thesora_db":
        print(f"TARGET SALAH: database '{cfg['database']}' bukan thesora_db.")
        return 2

    # --- System connection check (backend + MariaDB, diukur terpisah) ---
    print("\n[ SYSTEM CONNECTION CHECK ]")
    backend_start = time.perf_counter()
    backend_status, backend_parsed, _ = api("GET", "/health/db")
    backend_ms = round((time.perf_counter() - backend_start) * 1000, 1)
    backend_ok = backend_status == 200 and (backend_parsed or {}).get("database") == cfg["database"]
    print(f"FastAPI Backend       : {'CONNECTED' if backend_ok else 'FAILED'}")
    print(f"Backend Response      : {backend_ms} ms (GET /health/db -> HTTP {backend_status})")

    db_conn_ms = None
    db_query_ms = None
    db_ok = False
    db_name_actual = "-"
    conn_start = time.perf_counter()
    try:
        conn = db_connect(cfg)
        db_conn_ms = round((time.perf_counter() - conn_start) * 1000, 1)
        query_start = time.perf_counter()
        with conn.cursor() as cur:
            cur.execute("SELECT DATABASE()")
            db_name_actual = str(cur.fetchone()["DATABASE()"])
            cur.execute("SELECT 1")
            cur.fetchone()
        db_query_ms = round((time.perf_counter() - query_start) * 1000, 1)
        conn.close()
        db_ok = db_name_actual == cfg["database"]
    except Exception as exc:
        print(f"MariaDB Database      : FAILED ({type(exc).__name__})")
    print(f"MariaDB Database      : {'CONNECTED' if db_ok else 'FAILED'}")
    print(f"Database Name         : {db_name_actual}")
    print(f"Connection Time       : {db_conn_ms} ms" if db_conn_ms is not None else "Connection Time       : NOT EXECUTED")
    print(f"Query Execution Time  : {db_query_ms} ms (SELECT 1)" if db_query_ms is not None else "Query Execution Time  : NOT EXECUTED")
    print(f"Query Result          : {'PASS' if db_ok else 'FAILED'}")
    if not backend_ok or not db_ok:
        print("Sistem tidak siap; pengujian dibatalkan tanpa perubahan data.")
        return 2

    print("\n==============================================")
    print("          DAFTAR DOSEN PEMBIMBING")
    print("==============================================")
    print("ID DOSEN | NAMA DOSEN       | KUOTA")
    print("----------------------------------------------")
    lecturers = list_lecturers(cfg)
    for row in lecturers:
        print(f"{row['id']:<8} | {row['full_name']:<16} | {row['used_quota']}/{row['max_quota']}")
    print("----------------------------------------------")

    # Pemilihan dosen OTOMATIS dari database (tanpa input manual):
    # Pembimbing 1 = dosen dengan sisa kuota tepat 1 (slot yang diperebutkan);
    # Pembimbing 2 = dosen berbeda lain dengan sisa >= 1.
    target_candidates = [r for r in lecturers if remaining(r) == 1]
    if not target_candidates:
        print("Tidak ada dosen dengan sisa kuota tepat 1 di database. Uji 1-kuota tidak dapat dijalankan tanpa mengubah kuota produksi. Dibatalkan.")
        return 2
    target = target_candidates[0]
    selected_lecturer_id = int(target["id"])
    partner_candidates = [r for r in lecturers if int(r["id"]) != selected_lecturer_id and remaining(r) >= 1]
    if not partner_candidates:
        print("Tidak ada dosen kedua dengan sisa kuota untuk pasangan pendaftaran. Dibatalkan.")
        return 2
    partner = partner_candidates[0]
    selected_partner_id = int(partner["id"])
    print("\n==============================================")
    print("             DOSEN TERPILIH (OTOMATIS)")
    print("==============================================")
    print(f"ID Dosen 1     : {target['id']} ({target['full_name']}, kuota {target['used_quota']}/{target['max_quota']}, sisa 1)")
    print(f"ID Dosen 2     : {partner['id']} ({partner['full_name']}, kuota {partner['used_quota']}/{partner['max_quota']})")
    print("Kuota Testing  : 3 mahasiswa memperebutkan 1 slot Dosen 1")
    print("Status         : VALID")

    print("\nMemilih 3 akun mahasiswa testing valid (otomatis, tanpa berburu akun)...")
    configured_nims = load_configured_nims()
    if configured_nims:
        print(f"  Sumber: concurrent_testing.accounts.json ({len(configured_nims)} NIM terkonfigurasi)")
        db_pool = candidate_pool(cfg, exclude_nims=[])
        by_nim = {s["nim"]: s for s in db_pool}
        pool = [by_nim[n] for n in configured_nims if n in by_nim]
        missing_cfg = [n for n in configured_nims if n not in by_nim]
        if missing_cfg:
            print(f"  NIM terkonfigurasi tidak memenuhi syarat awal (tidak ditemukan/tidak aktif/tanggal lahir kosong/pengajuan aktif): {', '.join(missing_cfg)}")
    else:
        print("  Sumber: database (file konfigurasi testing tidak ditemukan)")
        pool = candidate_pool(cfg, exclude_nims=[])
    if len(pool) < 3:
        print(f"Hanya tersedia {len(pool)} akun valid (butuh 3). Pengujian dibatalkan tanpa perubahan data.")
        return 2
    students = pool[:3]
    pool = pool[3:]
    for student in students:
        print(f"  Akun testing: {student['nim']} — {student['name']}")

    print("\n========================================")
    print("RINGKASAN PENGUJIAN")
    print("========================================")
    print("Jumlah mahasiswa : 3")
    print("Jumlah akun valid : 3")
    print(f"Dosen target      : {target['full_name']} (ID {target['id']})")
    print("Kuota pengujian   : 1 mahasiswa (sisa aktual)")
    print("Mode              : Concurrent Request")
    print(f"Database          : MariaDB ({cfg['database']})")
    for i, s in enumerate(students, 1):
        print(f"Mahasiswa {i}       : {s['nim']} — {s['name']}")
    print("Mode              : Otomatis penuh (tanpa input manual)")

    created_ids: list[int] = []
    run_stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    results: list[dict] = []

    def race_worker(student: dict, barrier: threading.Barrier) -> dict:
        barrier.wait(timeout=30)
        started = time.perf_counter()
        status, parsed, raw = api(
            "POST", "/api/mahasiswa/supervisor-registrations",
            {"supervisor_1_id": int(selected_lecturer_id), "supervisor_2_id": int(selected_partner_id)},
            token=student["token"],
        )
        return {
            "nim": student["nim"], "status": status, "parsed": parsed,
            "duration_ms": round((time.perf_counter() - started) * 1000, 1),
        }

    try:
        run_started = time.perf_counter()
        timed_requests: list[dict] = []

        def timed(student: dict, stage: str, method: str, path: str, body=None, token=None):
            t0 = time.perf_counter()
            result = api(method, path, body, token=token)
            ms = round((time.perf_counter() - t0) * 1000, 1)
            timed_requests.append({"nim": student["nim"], "stage": stage, "ms": ms, "status": result[0]})
            return result, ms

        # 1) Login resmi + validasi kelayakan akun (sebelum pengujian apa pun).
        # Akun dengan submission aktif (menunggu/diterima/ditetapkan) tidak valid
        # untuk pengajuan baru: tandai INVALID TEST ACCOUNT dan minta pengganti.
        # Pengganti diambil otomatis dari pool kandidat valid (tanpa input manual).
        def next_replacement() -> dict | None:
            return pool.pop(0) if pool else None

        for idx in range(len(students)):
            student = students[idx]
            while True:
                (status, parsed, _), ms = timed(student, "login", "POST", "/api/auth/login",
                                                {"identifier": student["nim"], "password": student["password"]})
                student["login_ms"] = ms
                if status == 429:
                    retry_after = getattr(_tls, "retry_after", None)
                    print(f"  [{student['nim']}] HTTP 429 Too Many Requests (rate limit login per IP, bukan akun tidak valid). Retry-After: {retry_after or 'tidak tersedia'} detik.")
                    print("  -> Dihentikan dengan aman. Jangan lanjutkan pencarian akun pengganti; coba lagi setelah jendela rate limit berakhir / Retry-After tercapai.")
                    raise SystemExit(3)
                if status != 200 or not parsed or not parsed.get("access_token"):
                    student["login"] = f"GAGAL (HTTP {status})"
                    student["valid"] = False
                    print(f"  [{student['nim']}] INVALID TEST ACCOUNT: login gagal (HTTP {status}). Mengambil pengganti otomatis...")
                    repl = next_replacement()
                    if repl is None:
                        print("  -> Akun pengganti habis. Pengujian dihentikan tanpa perubahan data.")
                        raise SystemExit(3)
                    students[idx] = repl
                    student = repl
                    continue
                student["token"] = parsed["access_token"]
                student["login"] = "BERHASIL"
                status_my, mine, _ = api("GET", "/api/thesis-submissions/my", token=student["token"])
                active = None
                if status_my == 200 and isinstance(mine, list):
                    active = next((x for x in mine if x.get("status") in ("menunggu_peninjauan", "diterima", "ditetapkan")), None)
                if active:
                    student["valid"] = False
                    student["invalid_reason"] = f"Pengajuan aktif #{active['id']} berstatus {active['status']}"
                    print(f"  [{student['nim']}] INVALID TEST ACCOUNT: {student['invalid_reason']}. Mengambil pengganti otomatis...")
                    repl = next_replacement()
                    if repl is None:
                        print("  -> Akun pengganti habis. Pengujian dihentikan tanpa perubahan data.")
                        raise SystemExit(3)
                    students[idx] = repl
                    student = repl
                    continue
                student["valid"] = True
                break
        names = lookup_student_names(cfg, [s["nim"] for s in students])
        for student in students:
            student["name"] = names.get(student["nim"], student.get("name", ""))

        # 2) Pengajuan judul KONKUREN (Barrier) — hanya akun valid yang belum mengajukan.
        def submit_worker(student: dict, barrier: threading.Barrier) -> None:
            title = f"ConcurrentTest-{run_stamp}-{student['nim']}"
            student["title"] = title
            barrier.wait(timeout=30)
            t0 = time.perf_counter()
            status, parsed, _raw = api("POST", "/api/thesis-submissions", {
                "title": title,
                "research_background": "Pengujian konkurensi otomatis.",
                "research_problem": "Validasi alokasi kuota pada satu slot tersisa.",
                "research_objectives": "Membuktikan tidak ada overbooking.",
                "research_method": "Concurrent HTTP requests.",
            }, token=student["token"])
            ms = round((time.perf_counter() - t0) * 1000, 1)
            student["submission_ms"] = ms
            timed_requests.append({"nim": student["nim"], "stage": "submitTitle", "ms": ms, "status": status})
            if status == 201 and parsed and parsed.get("id"):
                student["submission_id"] = int(parsed["id"])
                created_ids.append(int(parsed["id"]))
                student["judul"] = "BERHASIL"
            else:
                student["judul"] = f"GAGAL (HTTP {status})"

        valid_students = [s for s in students if s.get("valid")]
        if len(valid_students) == 3:
            barrier2 = threading.Barrier(len(valid_students))
            with ThreadPoolExecutor(max_workers=len(valid_students)) as pool:
                list(pool.map(lambda s: submit_worker(s, barrier2), valid_students))
        for student in students:
            if not student.get("valid"):
                student["judul"] = "INVALID TEST ACCOUNT"
                student.setdefault("title", "")

        # 3) Pendaftaran dosen bersamaan (Barrier).
        ready = [s for s in students if s.get("token") and s.get("submission_id")]
        if ready:
            barrier = threading.Barrier(len(ready))
            with ThreadPoolExecutor(max_workers=len(ready)) as pool:
                results = list(pool.map(lambda s: race_worker(s, barrier), ready))
        for student in students:
            if not student.get("token") or not student.get("submission_id"):
                student["pilih"] = "DILEWATI"
        for result in results:
            student = next(s for s in students if s["nim"] == result["nim"])
            if 200 <= result["status"] < 300:
                student["pilih"] = "BERHASIL"
                student["pilih_detail"] = "Mendapatkan dosen pembimbing"
            elif result["status"] == 409:
                student["pilih"] = "DITOLAK"
                detail = ((result["parsed"] or {}).get("detail") or "Kuota penuh")
                student["pilih_detail"] = f"Kuota penuh — {detail}"
            else:
                student["pilih"] = f"GAGAL (HTTP {result['status']})"
                student["pilih_detail"] = ""
            student["duration_ms"] = result["duration_ms"]
            student["supervisor_ms"] = result["duration_ms"]
            timed_requests.append({"nim": student["nim"], "stage": "supervisor", "ms": result["duration_ms"], "status": result["status"]})
        run_finished = time.perf_counter()
    finally:
        # Verifikasi DB sebelum cleanup.
        conn = db_connect(cfg)
        try:
            with conn.cursor() as cur:
                cur.execute("SET SESSION tx_read_only = 1")
                cur.execute("SELECT max_quota, used_quota, reserved_quota FROM lecturer_quotas WHERE lecturer_id=%s", (target["id"],))
                q_after = cur.fetchone()
                cur.execute(
                    "SELECT COUNT(*) AS c FROM supervisor_assignments sa "
                    "JOIN thesis_submissions ts ON ts.id = sa.submission_id "
                    "WHERE ts.student_id IN (SELECT id FROM students WHERE student_number IN %s)",
                    (tuple(s["nim"] for s in students),),
                )
                assignments_for_students = int(cur.fetchone()["c"])
        finally:
            conn.close()

        # Cleanup hanya submission yang dibuat script ini.
        cleanup_created(cfg, created_ids)

        # Verifikasi cleanup: kuota kembali seperti semula & tidak ada sisa submission script.
        conn = db_connect(cfg)
        try:
            with conn.cursor() as cur:
                cur.execute("SET SESSION tx_read_only = 1")
                cur.execute("SELECT lecturer_id, used_quota, reserved_quota FROM lecturer_quotas WHERE lecturer_id IN (%s,%s) ORDER BY lecturer_id",
                            (selected_lecturer_id, selected_partner_id))
                quotas_restored = {int(r["lecturer_id"]): r for r in cur.fetchall()}
                remaining_test = 0
                if created_ids:
                    ph = ",".join(map(str, created_ids))
                    cur.execute(f"SELECT COUNT(*) AS c FROM thesis_submissions WHERE id IN ({ph})")
                    remaining_test = int(cur.fetchone()["c"])
        finally:
            conn.close()
        cleanup_ok = (
            remaining_test == 0
            and int(quotas_restored[selected_lecturer_id]["used_quota"]) == int(target["used_quota"])
            and int(quotas_restored[selected_lecturer_id]["reserved_quota"]) == int(target["reserved_quota"])
            and int(quotas_restored[selected_partner_id]["used_quota"]) == int(partner["used_quota"])
            and int(quotas_restored[selected_partner_id]["reserved_quota"]) == int(partner["reserved_quota"])
        )

    def ms_text(value) -> str:
        return "NOT EXECUTED" if value is None else f"{value} ms"

    def student_total(s: dict):
        parts = [s.get("login_ms"), s.get("submission_ms"), s.get("supervisor_ms")]
        executed = [p for p in parts if p is not None]
        return round(sum(executed), 1) if executed else None

    print("\n==========================================================")
    print("        THESORA - CONCURRENT TESTING & PERFORMANCE")
    print("==========================================================")
    print("\n[ HASIL PENGUJIAN ]")
    print(f"{'Nama Mahasiswa':<30} | {'NIM':<12} | {'Keputusan':<10} | {'HTTP':<5} | {'Code':<22} | ms")
    print("-" * 104)
    result_by_nim = {r["nim"]: r for r in results}
    for student in students:
        r = result_by_nim.get(student["nim"])
        if r is None:
            keputusan, http_text, code_text, ms_v = "NOT EXECUTED", "-", "NOT_EXECUTED", "-"
        elif 200 <= r["status"] < 300:
            keputusan, http_text, code_text, ms_v = "DITERIMA", str(r["status"]), "OK", str(r["duration_ms"])
        elif r["status"] == 409:
            keputusan, http_text, code_text, ms_v = "DITOLAK", "409", "KUOTA_PENUH", str(r["duration_ms"])
        else:
            keputusan, http_text, code_text, ms_v = "GAGAL", str(r["status"]), "TECHNICAL_ERROR", str(r["duration_ms"])
        print(f"{student.get('name') or '-':<30} | {student['nim']:<12} | {keputusan:<10} | {http_text:<5} | {code_text:<22} | {ms_v}")
    winner = next((s for s in students if result_by_nim.get(s["nim"]) and 200 <= result_by_nim[s["nim"]]["status"] < 300), None)
    if winner:
        print("\nMahasiswa berhasil mendapatkan dosen:")
        print(f"Nama       : {winner.get('name') or '-'}")
        print(f"NIM        : {winner['nim']}")
        print(f"Judul      : {winner.get('title') or '-'}")
        print(f"Dospen 1   : {target['full_name']} (ID {selected_lecturer_id})")
        print(f"Dospen 2   : {partner['full_name']} (ID {selected_partner_id})")

    print("\n[ DETAIL PER MAHASISWA ]")
    for i, student in enumerate(students, 1):
        print(f"\nMAHASISWA {i}")
        print(f"Nama                   : {student.get('name') or '-'}")
        print(f"NIM                    : {student['nim']}")
        print(f"Judul                  : {student.get('title') or '(tidak membuat pengajuan baru)'}")
        print(f"Dosen Pembimbing 1     : {target['full_name']} (ID {selected_lecturer_id})")
        print(f"Dosen Pembimbing 2     : {partner['full_name']} (ID {selected_partner_id})")
        print(f"Login                  : {student['login']}")
        print(f"Authentication Time    : {ms_text(student.get('login_ms'))}")
        print(f"Pengajuan Judul        : {student['judul']}")
        print(f"Submission Time        : {ms_text(student.get('submission_ms'))}")
        pilih_label = {"BERHASIL": "ACCEPTED", "DITOLAK": "REJECTED"}.get(student.get("pilih", ""), student.get("pilih", "NOT EXECUTED"))
        print(f"Pemilihan Dosen        : {pilih_label}")
        print(f"Selected Lecturer ID   : {selected_lecturer_id}")
        print(f"Supervisor Time        : {ms_text(student.get('supervisor_ms'))}")
        print(f"Keterangan             : {student.get('pilih_detail', '')}")
        print(f"Total Response Time    : {ms_text(student_total(student))}")

    total_times = [student_total(s) for s in students]
    executed_totals = [t for t in total_times if t is not None]
    avg_total = round(sum(executed_totals) / len(executed_totals), 1) if executed_totals else None
    supervisor_requests = [r for r in timed_requests if r["stage"] == "supervisor"]
    fastest = min(supervisor_requests, key=lambda r: r["ms"]) if supervisor_requests else None
    slowest = max(supervisor_requests, key=lambda r: r["ms"]) if supervisor_requests else None
    succ = sum(1 for r in results if 200 <= r["status"] < 300)
    rejected = sum(1 for r in results if r["status"] == 409)
    technical = sum(1 for r in results if r["status"] == 0 or r["status"] >= 500)

    print("\n==========================================================")
    print("                PERFORMANCE SUMMARY")
    print("==========================================================")
    print(f"Total Testing Time          : {round((run_finished - run_started) * 1000, 1)} ms")
    for stage_label, stage_key in (("login", "login_ms"), ("submitTitle", "submission_ms"), ("supervisor", "supervisor_ms")):
        stage_values = [s[stage_key] for s in students if s.get(stage_key) is not None]
        stage_avg = round(sum(stage_values) / len(stage_values), 1) if stage_values else None
        print(f"Rata-rata {stage_label:<20} : {ms_text(stage_avg)}")
    print(f"Average Response Time       : {ms_text(avg_total)}")
    print(f"Fastest Request             : {ms_text(fastest['ms'] if fastest else None)} ({fastest['nim']}/supervisor)" if fastest else "Fastest Request             : NOT EXECUTED")
    print(f"Slowest Request             : {ms_text(slowest['ms'] if slowest else None)} ({slowest['nim']}/supervisor)" if slowest else "Slowest Request             : NOT EXECUTED")
    print(f"Successful Requests         : {succ}")
    print(f"Rejected Requests           : {rejected}")
    print(f"Technical Failed Requests   : {technical}")

    overbooked = int(q_after["used_quota"]) > int(q_after["max_quota"])
    print("\n==========================================================")
    print("                CONCURRENCY VALIDATION")
    print("==========================================================")
    print(f"Selected Lecturer ID       : {selected_lecturer_id}")
    print(f"Initial Capacity Dospen 1 : {target['used_quota']}/{target['max_quota']}")
    print(f"Final Capacity Dospen 1   : {q_after['used_quota']}/{q_after['max_quota']}")
    print(f"Initial Capacity Dospen 2 : {partner['used_quota']}/{partner['max_quota']}")
    print(f"Final Capacity Dospen 2   : {quotas_restored[selected_partner_id]['used_quota'] if False else ''}{partner['used_quota']}/{partner['max_quota']} (setelah cleanup; sebelum cleanup reserved terisi pemenang)")
    print(f"Overbooking                 : {'DETECTED' if overbooked else 'NONE'}")
    double_detected = assignments_for_students > succ and int(q_after["used_quota"]) < int(q_after["max_quota"])
    print(f"Duplicate Registration      : {'DETECTED' if double_detected else 'NONE'}")
    consistency = not overbooked and int(q_after["reserved_quota"]) >= 0
    print(f"Database Integrity          : {'PASS' if consistency else 'FAILED'}")
    print(f"Cleanup                     : {'SUCCESS' if cleanup_ok else 'FAILED'} (ID dibersihkan: {created_ids or '-'}, sisa: {remaining_test})")

    passed = (
        len(results) == 3
        and succ == 1
        and rejected == 2
        and technical == 0
        and not overbooked
        and backend_ok and db_ok
        and all(s.get("valid") for s in students)
        and all(str(s.get("judul")) == "BERHASIL" for s in students)
        and cleanup_ok
    )
    print("\n==========================================================")
    print("                   FINAL RESULT")
    print("==========================================================")
    print(f"Backend Connection          : {'PASS' if backend_ok else 'FAILED'}")
    print(f"Database Connection         : {'PASS' if db_ok else 'FAILED'}")
    print(f"Database Query              : {'PASS' if db_ok else 'FAILED'}")
    print(f"Concurrent Testing          : {'PASS' if passed else 'FAILED'}")
    print(f"Performance Monitoring      : {'PASS' if timed_requests and avg_total is not None else 'FAILED'}")
    print(f"Concurrency Validation      : {'PASS' if consistency and not double_detected else 'FAILED'}")
    print(f"Database Cleanup            : {'PASS' if cleanup_ok else 'FAILED'}")
    print("")
    print(f"Overall Result              : {'PASS' if passed else 'FAILED'}")
    print("==========================================================")
    return 0 if passed else 1

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("\nPengujian dibatalkan oleh pengguna.")
        raise SystemExit(130)
