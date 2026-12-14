# Bukti Sinkronisasi Website Thesora ke `thesora_quota_test`

Tanggal: 2026-12-13
Verdict: **PASS**

## 1. Database yang dipakai website

- Konfigurasi produksi `backend/.env` **tidak diubah** (`DB_NAME=thesora_db` tetap).
- Launcher uji `run-thesora-quota-test.ps1` men-set `DB_NAME=thesora_quota_test` pada environment proses sebelum Uvicorn dijalankan. `load_dotenv()` tidak menimpa env proses.
- Preflight launcher mencetak: `EFFECTIVE_DB 127.0.0.1 3314 thesora_quota_test`.
- `GET /health/db` → `{"status":"healthy","database":"thesora_quota_test"}` (lihat `health-db.json`).

## 2. Status servis

- Backend produksi lama di port 8000 dihentikan; hanya proses uji yang berjalan.
- Proses uji (satu pohon proses): launcher PID 21340 → 4908 → listener PID 22692 (`uvicorn main:app --host 127.0.0.1 --port 8000`).
- MariaDB port 3314 tetap berjalan (PID 21176) dan tidak disentuh.
- Frontend build baru disajikan FastAPI (same-origin):
  - `dist/assets/index-R2eHZAFJ.js`
  - `dist/assets/index-Dxka--kd.css`
- Build Vite: 126 modul, sukses 657 ms; hanya peringatan ukuran chunk > 500 kB.

## 3. Build frontend

Log: `frontend-build.log`

```
vite v8.4.1 building client environment for production...
✓ 126 modules transformed.
dist/index.html                   0.69 kB
dist/assets/index-Dxka--kd.css   67.81 kB
dist/assets/index-R2eHZAFJ.js   586.82 kB
✓ built in 657ms
```

## 4. Respons endpoint nyata (login asli)

### Kaprodi (NIP `198501012026011001`)
- `POST /api/auth/login` → 200, role `kaprodi`, user id 4.
- `GET /api/kaprodi/lecturers` → 4 dosen.
- `GET /api/kaprodi/lecturers/monitoring/summary`:
  - `lecturers_total=4`, `lecturers_full=2`, `lecturers_available=2`
  - `quota_capacity_total=20`, `quota_used_total=18`, `quota_remaining_total=2`
  - `assignments_total=9`, `submissions_total=9`, `submissions_accepted=9`
- `GET /api/kaprodi/supervisor-selection-requests`:
  - `disetujui=9`, `perlu_perbaikan=0`, `menunggu_peninjauan=0`

### Mahasiswa
- Login Nadia (`2023001002`) dan Dimas (`2022001003`) → 200, role `mahasiswa`.
- `GET /api/mahasiswa/lecturers` → 4 dosen:
  - Nurdin `max=5 used=5 reserved=0 remaining=0 is_available=false`
  - Maya `max=5 used=5 reserved=0 remaining=0 is_available=false`
  - Siti `max=5 used=4 reserved=0 remaining=1 is_available=true`
  - Andi `max=5 used=4 reserved=0 remaining=1 is_available=true`

Bukti lengkap: `kaprodi-http-validation.json`, `mahasiswa-http-validation.json`, `kaprodi-page-evidence.json`, `mahasiswa-page-evidence.json`.

## 5. Perbandingan database vs frontend

| Dosen | DB max/used/reserved/remaining | API Kaprodi | Tabel Data Dosen UI | Mahasiswa UI |
|---|---|---|---|---|
| Dr. H. Nurdin, S.Sos., M.Si. | 5 / 5 / 0 / 0 | sama | 5 / 5 / 0 — Penuh | 5 / 5, sisa 0 — Kuota penuh; opsi disabled |
| Dr. Maya Lestari, S.E., M.M. | 5 / 5 / 0 / 0 | sama | 5 / 5 / 0 — Penuh | 5 / 5, sisa 0 — Kuota penuh; opsi disabled |
| Dra. Siti Rahmawati, M.Pd. | 5 / 4 / 0 / 1 | sama | 5 / 4 / 1 — Tersedia | 4 / 5, sisa 1 — Tersedia; opsi enabled |
| Ir. Andi Pratama, M.Kom. | 5 / 4 / 0 / 1 | sama | 5 / 4 / 1 — Tersedia | 4 / 5, sisa 1 — Tersedia; opsi enabled |

Jumlah mahasiswa: 37 total, 9 berpenugasan, 28 belum berpenugasan. Semua `reserved_quota=0`.
Monitoring Pembimbing menampilkan kartu: Perlu dosen pengganti **0**, Ditetapkan otomatis **9**, Menunggu proses/judul **0**.

## 6. Screenshot

| File | Ukuran | Isi |
|---|---|---|
| `kaprodi-monitoring-pembimbing.png` | 1440×1781 | Tab "Ditetapkan otomatis" dengan 9 baris penugasan dan kuota pembimbing |
| `kaprodi-data-dosen-kuota.png` | 1440×900 | Tabel 4 dosen: maksimal/terpakai/sisa + status |
| `mahasiswa-daftar-dosen.png` | 1440×1199 | Daftar 4 dosen; A/B "Kuota penuh", C/D "Tersedia" |

Catatan: form pemilihan Dimas nonaktif karena ia belum punya judul yang diterima (bukan karena kuota), sehingga tidak ada submit/data yang diubah. Opsi A/B tetap `disabled` dan C/D `enabled`. Aturan pasangan P1≠P2 diterapkan di UI dengan menonaktifkan opsi P2 yang sama dengan P1; tidak diuji submit karena akan mengubah fixture.

## 7. Keamanan produksi

- Checksum dan jumlah baris seluruh tabel `thesora_db` **identik sebelum dan sesudah** sinkronisasi (`prod-checksums-before.json` vs `prod-checksums-after.json`).
- Checksum fixture `thesora_quota_test` identik dengan hasil validasi fixture sebelumnya (`frontend/e2e-evidence/quota/final-verification.json`).
- Tidak ada simulasi konkurensi, tidak ada perubahan kode bisnis, tidak ada data dummy, tidak ada manipulasi respons API.
- Tidak ada proses backend lama yang masih memakai database produksi.

## 8. Cara mengembalikan ke produksi

Hentikan proses uji di port 8000, lalu jalankan:

```powershell
.\run-thesora.ps1
```
