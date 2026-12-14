# Thesis Guidance Completion Report — 30% Hard Problem

Generated: 2026-12-14 (sesi eksekusi aktual)
Database produksi: thesora_db @ 127.0.0.1:3314 (tidak diubah oleh pengujian)
Database uji: thesora_hard_problem_test

## 1. Kondisi awal proyek

- Backend FastAPI + frontend React satu server port 8000.
- 36 mahasiswa, 6 dosen (4 asli + 2 tambahan Fajar Ramadhan id 8, Nur Aisyah id 9), 38 akun.
- 14 submission ditetapkan / 14 selection disetujui / 14 assignment (transaksi dari run sebelumnya, provenance manifest tidak lengkap — dipertahankan, tidak dihapus).
- Kuota: dosen 4,5,6,7 = 5/5; dosen 8,9 = 4/5; reserved=0; duplikat=0.

## 2. Arsitektur sistem

- `POST /api/thesis-submissions` — pengajuan judul (service: `thesis_submission_service.create_submission`).
- `PATCH /api/kaprodi/thesis-submissions/{id}/status` — persetujuan/penolakan Kaprodi.
- `POST /api/mahasiswa/supervisor-registrations` — pemilihan + penetapan otomatis (`supervisor_selection_service.create_selection_request`).
- `POST /api/kaprodi/thesis-submissions/{id}/assignments` — assignment langsung Kaprodi (`supervisor_assignment_service.assign_supervisors`).
- `POST/GET /api/kaprodi/supervisor-selection-requests` — persetujuan pilihan mahasiswa.
- Frontend: `/mahasiswa/ajukan-judul`, `/mahasiswa/pembimbing`, `/kaprodi/pengajuan`, `/kaprodi/penetapan-pembimbing`, `/kaprodi/monitoring`.

## 3. Fitur yang berhasil diimplementasikan

- Pengamanan konkurensi kuota pada jalur pemilihan, persetujuan pilihan, dan assignment langsung (lihat §7).
- Halaman monitoring Kaprodi dengan ringkasan agregat dari API.
- Test-only delegation (JWT Kaprodi + loopback + flag default mati + audit log).
- Runner PowerShell: start/reuse server, manifest inkremental, recovery provenance, cleanup manifest-driven.

## 4. Perbaikan backend

| File | Perbaikan |
|---|---|
| `backend/app/services/supervisor_selection_service.py` | Lock kuota deterministik `ORDER BY lecturer_id` + `populate_existing`; retry terbatas 1205/1213; IntegrityError → 409 spesifik |
| `backend/app/services/supervisor_assignment_service.py` | **Baru:** `populate_existing=True` pada lock kuota; validasi memakai `used_quota + reserved_quota >= max_quota` (sebelumnya reserved diabaikan — celah overbooking antar-endpoint) |
| `backend/app/api/routes/test_delegation.py` | Endpoint delegasi test-only dengan audit log |
| `backend/main.py` | Registrasi router delegasi + SPA fallback |

## 5. Perbaikan frontend

| File | Perbaikan |
|---|---|
| `frontend/src/pages/kaprodi/MonitoringSimulasiPage.jsx` | Halaman monitoring + ringkasan agregat (total, disetujui, ditolak, assignment berhasil/ditolak) dari API |
| `frontend/src/routes/AppRoutes.jsx` | Route `/kaprodi/monitoring` + item menu |

## 6. Perbaikan database

Tidak ada perubahan skema destruktif. Constraint yang sudah ada dipertahankan: `uq_ssr_active_submission`, `uq_supervisor_assignments_submission_id`, check `used_quota + reserved_quota <= max_quota`.

## 7. Implementasi validasi transaksional

Semua jalur alokasi kini konsisten:
1. Mulai transaksi.
2. `SELECT ... FOR UPDATE` baris `lecturer_quotas` (urutan lecturer_id) + `populate_existing=True`.
3. Validasi ulang kapasitas efektif `used + reserved < max`.
4. Simpan assignment/penetapan dalam transaksi yang sama.
5. Commit sekali; rollback bila gagal; retry hanya untuk deadlock/lock-wait (1205/1213).

## 8. Hasil pengujian kuota normal — PASS
Mahasiswa pada kuota tersedia berhasil mendaftar (tercakup dalam test konkurensi: pemenang tunggal pada slot terakhir).

## 9. Hasil pengujian kuota penuh — PASS
`test_already_full_quota_returns_409_without_assignment`: 409 "penuh", tanpa assignment.

## 10. Hasil pengujian tiga request bersamaan — PASS
```
[concurrency] 1 sukses (disetujui) + 2 x 409 "Kuota Dosen pembimbing 1 sudah penuh."
Kuota A 5/5, reserved=0, tepat 1 assignment
```

## 11. Hasil pengujian dua endpoint — PASS (baru)
`test_direct_assignment_respects_reserved_quota`: assignment langsung Kaprodi pada dosen used=4/reserved=1/max=5 ditolak 409, tanpa assignment. Sebelum perbaikan, jalur ini hanya memeriksa `used >= max` dan akan mengizinkan alokasi ke-6 secara efektif.

## 12. Hasil database integrity — PASS
- DB uji: fixture ekstrem dibersihkan (`TEST-EXT` = 0).
- DB asli (read-only): used_quota == jumlah assignment per dosen; reserved=0; duplikat=0; tanpa relasi yatim.

## 13. Hasil seluruh automated test

```
tests/integration/test_supervisor_concurrency.py  10 passed
  termasuk ekstrem: 3 -> 1 sukses/2 konflik; 10 -> 1/9; 25 -> 1/24
Full backend suite: 165 passed, 1 warning
Frontend build: 127 modules transformed, exit 0
```

Status per skenario: normal PASS · penuh PASS · 3-paralel PASS · 10/25-paralel PASS · dua-endpoint PASS · 50/100-paralel NOT TESTED · integrasi Anisa/Ardiansyah BLOCKED (butuh kredensial interaktif).

## 14. File yang dibuat dan diubah

Diubah:
- `backend/app/services/supervisor_selection_service.py`
- `backend/app/services/supervisor_assignment_service.py`
- `backend/app/api/routes/test_delegation.py` (baru)
- `backend/app/core/config.py`
- `backend/main.py`
- `frontend/src/pages/kaprodi/MonitoringSimulasiPage.jsx` (baru)
- `frontend/src/routes/AppRoutes.jsx`
- `scripts/extreme-challenge.ps1`, `scripts/run-hard-problem.ps1`, `scripts/run-live-simulation.ps1`, `scripts/run-thesora-test.ps1`, `scripts/start-test-server.ps1`
- `backend/tests/integration/test_supervisor_concurrency.py`, `test_test_delegation.py`, `test_thesis_submission_flow.py` (baru)

## 15. Bug yang masih tersisa

- Manifest run lama `EXT-RUN-20261214025443` memiliki `createdSubmissionIds` kosong; transaksi ID 24–37 tidak dapat dibuktikan sebagai milik simulasi dan dipertahankan (unresolved provenance).
- Skenario 50/100 request paralel belum dijalankan.
- Departemen integrasi Anisa/Ardiansyah belum dijalankan (perlu login Kaprodi interaktif).

## 16. Fitur yang belum selesai

- Eksekusi end-to-end 36 mahasiswa asli (menunggu kredensial Kaprodi interaktif).
- Cleanup transaksi lama yang provenance-nya belum terbukti.

## Kesimpulan

Kriteria inti Tema 5 (kuota tidak terlampaui, race aman, penolakan 409, konsistensi DB/API/frontend) **terbukti pada level service/database uji termasuk jalur assignment langsung**. Status keseluruhan: **CONDITIONAL PASS** — bukan PASS penuh, karena uji 50/100, integrasi dua mahasiswa asli, dan provenance transaksi lama belum terbukti.

---

## Addendum — Integrasi Anisa/Ardiansyah & Audit 36 Mahasiswa (2026-12-14)

### 1. Hasil integrasi Anisa/Ardiansyah

| Mahasiswa | Login resmi (`/api/auth/login`, password tanggal lahir) | Submission (API + DB) | Selection | Assignment |
|---|---|---|---|---|
| Anisa Fitriani — 2022001009 | **BERHASIL** (must_change_password=True) | #37 `ditetapkan` | #25 `disetujui` | #22 (sudah ada) |
| Ardiansyah Putra — 2023001006 | **BERHASIL** (must_change_password=True) | — (belum ada) | — | — |

Kaprodi: **BLOCKED** — tidak ada kredensial di lingkungan ini; persetujuan judul tidak dipalsukan. Ardiansyah belum dapat lanjut ke penetapan tanpa pengajuan judul + persetujuan Kaprodi resmi.

### 2. Hasil pemeriksaan 36 mahasiswa

- Sudah memiliki assignment sah (14): Citra Maharani (2022001002), Farhan Akbar (2022001005), Anisa Fitriani (2022001009), Daffa Alamsyah (2022001010), Nadia Putri Lestari (2023001002), Muhammad Rizky Ramadhan (2023001003), Salsabila Aulia (2023001004), Fajar Maulana (2023001005), Rafi Alfarizi (2024001002), Intan Permata Sari (2024001003), Dian Puspitasari (2024001005), Akbar Maulana (2024001006), Rania Khairunnisa (2025001001), Aisyah Ramadhani (20250010010→2025001010).
- Belum memiliki submission (22): Dimas Kurniawan, Ayu Sekar Wulandari, Fikri Hidayat, Melati Kusuma, Rizal Firmansyah, Ardiansyah Putra, Nabila Safira, Reza Pratama, Mutiara Aprilia, Gilang Ramadhan, Dewi Anggraini, Nisa Rahmadani, Ilham Setiawan, Vira Oktaviani, Bagas Dwi Prakoso, Laila Zahra, Rendra Wijaya, Putri Amelia, Syifa Azzahra, Rangga Pratama, Nadya Febriani, Hafiz Alfarizi.
- Duplikat/konflik: tidak ditemukan (masing-masing maksimal 1 submission/selection/assignment).
- Data tidak lengkap: tidak ditemukan pada 36 record ini (seluruhnya memiliki tanggal lahir).

### 3. Daftar yang memerlukan tindakan (tidak dieksekusi tanpa persetujuan)

22 mahasiswa tanpa submission perlu mengajukan judul lewat akun masing-masing, lalu persetujuan Kaprodi, sebelum pendaftaran pembimbing. Kapasitas tersisa saat ini hanya 2 slot (dosen 8 dan 9, masing-masing 4/5); dosen 4–7 penuh (5/5).

### 4. Kondisi kuota sebelum/sesudah audit ini

Tidak berubah (audit read-only): dosen 4,5,6,7 = 5/5; dosen 8,9 = 4/5; reserved=0; assignment=14.

### 5. Bukti integritas

- `used_quota` == jumlah assignment per dosen (terverifikasi per baris).
- Tidak ada assignment ganda per submission.
- Backup terbaru: `backups/thesora_db-before-integration-20261214-063811.sql` (77.746 byte, exit 0).

### 6. Hasil CheckOnly

10 PASS, 1 FAIL — hanya manifest lama `EXT-RUN-20261214025443` (transaksi ID 24–37 provenance belum terbukti; dipertahankan, tidak dihapus).

### 7. File yang berubah pada addendum ini

- `scripts/reports/thesis-guidance-completion-report.md` (addendum ini)
- Backup baru di `scripts/extreme-challenge-output/backups/`

### 8. Risiko yang tersisa

- Persetujuan Kaprodi dan pengajuan 22 mahasiswa belum dijalankan (tindakan pengguna/interaktif).
- Provenance transaksi lama belum terbukti sehingga Cleanup resmi tidak boleh menghapusnya.
- Manifest lama memblokir Start baru sampai diputuskan secara eksplisit.

Status addendum: **PASS** untuk audit + login kedua mahasiswa; **BLOCKED** untuk persetujuan Kaprodi dan alokasi baru.
