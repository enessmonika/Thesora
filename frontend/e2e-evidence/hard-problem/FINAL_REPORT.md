# FINAL REPORT — Tema 5: 30% Hard Problem (Kuota Pembimbing)

- **Tanggal pengujian:** 2026-12-13
- **Database uji:** `thesora_hard_problem_test` (clone dari `thesora_db`)
- **Database produksi:** `thesora_db` — **tidak diubah**
- **Fixture lama:** `thesora_quota_test` — **tidak diubah** pada tugas ini
- **Mode pengujian:** API E2E konkuren, 3 JWT asli, `threading.Barrier`, satu kali jalan
- **Verdict:** **PARTIAL PASS**

> Ringkas: Thesora berhasil menetapkan **tepat satu** mahasiswa ke slot terakhir Dosen A dan menolak mahasiswa keenam, tanpa over-quota/parsial/duplikasi/reservasi tertinggal. Namun 2 dari 3 request mengalami **503 sementara** akibat deadlock InnoDB, dan **race UI tidak dijalankan** (hanya validasi UI read-only). Karena itu bukan PASS penuh.

---

## 1. Ringkasan eksekutif

| Kriteria | Hasil |
|---|---|
| DB uji baru dibuat + backup sebelum perubahan | **PASS** |
| Kondisi awal A=4/5, B=2/5, C=1/5, D=1/5, reserved 0, 4 assignment | **PASS** |
| Simulasi konkuren dijalankan **sekali** (3 akun/JWT asli, barrier, tanpa delay) | **PASS** |
| Tepat 1 mahasiswa berhasil mendapat assignment | **PASS** — Dewi, assignment #12 (A+B) |
| 2 mahasiswa lain tidak mendapat assignment | **PASS** — Dimas & Intan |
| Tidak ada over-quota | **PASS** — A=5/5, B=3/5, C=1/5, D=1/5 |
| Tidak ada assignment parsial/duplikat/reserved tertinggal | **PASS** |
| Request 503 tidak dianggap permanen; retry diperiksa | **PASS** — retry loser → **409** kuota penuh |
| UI concurrency 3 arah | **TIDAK DIUJI** |
| UI/login Kaprodi | **TIDAK DAPAT DIUJI** (password tidak terverifikasi) |
| Produksi & fixture lama tidak berubah | **PASS** (checksum identik) |
| Kode bisnis diubah | **TIDAK** (hanya dokumentasi temuan) |

**Verdict: PARTIAL PASS.**

---

## 2. Lingkup dan batasan

Yang dilakukan:

1. Audit read-only terhadap `thesora_db` dan `thesora_quota_test`.
2. Membuat database baru `thesora_hard_problem_test` dari clone `thesora_db`.
3. Menyiapkan fixture kondisi awal lewat mekanisme backend yang sah.
4. Menjalankan **satu kali** simulasi konkuren 3 mahasiswa lewat API.
5. Memverifikasi invariant DB, kuota, assignment, selection, submission, dan notifikasi.
6. Melakukan satu probe retry pada loser untuk memastikan 503 bukan keberhasilan.
7. Validasi UI **read-only** untuk 3 mahasiswa setelah simulasi.
8. Menyusun bukti dan laporan ini.

Yang **tidak** dilakukan / tidak diklaim:

- **Tidak** menjalankan race lewat UI (tidak ada 3 browser menekan tombol bersamaan).
- **Tidak** mengklaim UI concurrency PASS.
- **Tidak** menguji UI Kaprodi karena password Kaprodi tidak berhasil diverifikasi.
- **Tidak** mengubah password akun, struktur DB, aturan bisnis, atau batas kuota 5.
- **Tidak** memperbaiki deadlock/503; hanya didokumentasikan (sesuai instruksi).

---

## 3. Audit awal dan temuan penting

Audit tersimpan di `audit.json`.

### 3.1 Produksi `thesora_db`

Saat audit:

- 39 users, 37 students, 4 lecturers, 4 quotas.
- 1 assignment, 1 thesis submission, 1 selection request.
- Kuota: Nurdin 1/5, Siti 0/5, Andi 0/5, Maya 1/5.

Produksi **tidak disentuh** selama pengujian. Checksum akhir identik dengan checksum awal (`safety-verification.json`).

### 3.2 Fixture lama `thesora_quota_test`

Ditemukan bahwa `thesora_quota_test` **sudah berubah sebelum tugas ini dimulai**:

- Memiliki **10 assignment** (bukan 9 seperti pada validasi tugas sebelumnya).
- Kuota A/B/C/D = **5/5/5/5**.
- Memiliki 12 submission.

Perbedaan ini dicatat sebagai temuan, tetapi **tidak diubah** oleh tugas ini. Checksum akhirnya juga identik dengan checksum awal.

Karena itu, pengujian tidak memakai `thesora_quota_test`, melainkan database baru yang bersih: `thesora_hard_problem_test`.

---

## 4. Persiapan database uji dan fixture

### 4.1 Database baru

- Nama: `thesora_hard_problem_test`
- Dibuat dari `mysqldump` / clone `thesora_db`.
- Backup:
  - `backup-before-changes.sql` — 75.848 byte (kondisi clone sebelum fixture)
  - `backup-before-simulation.sql` — 88.298 byte (kondisi siap uji, sebelum simulasi)

> Backup SQL adalah snapshot database dan memuat hash password/tanggal lahir. File ini disimpan lokal sebagai alat pemulihan, bukan untuk dipublikasikan.

### 4.2 Submission dan assignment awal

- 6 submission `diterima` dibuat untuk 3 mahasiswa lama + 3 mahasiswa penguji.
- 3 assignment awal (Nadia A+B, Salsabila A+C, Fajar A+D) dibuat melalui service asli `create_selection_request`, sehingga `used_quota` berubah lewat logika bisnis, bukan UPDATE manual.
- 1 assignment produksi yang terbawa clone: Rendra A+B (#8).

Kondisi awal terverifikasi (`fixture-preparation.json`, `before.json`):

| Dosen | Max | Used | Reserved | Sisa |
|---|---:|---:|---:|---:|
| A (Nurdin) | 5 | 4 | 0 | 1 |
| B (Maya) | 5 | 2 | 0 | 3 |
| C (Siti) | 5 | 1 | 0 | 4 |
| D (Andi) | 5 | 1 | 0 | 4 |

Assignment awal tepat 4:

| ID | Mahasiswa | P1 | P2 |
|---:|---|---:|---:|
| 8 | Rendra `2025001004` | A | B |
| 9 | Nadia `2023001002` | A | B |
| 10 | Salsabila `2023001004` | A | C |
| 11 | Fajar `2023001005` | A | D |

Tiga mahasiswa penguji bersih: Dimas `2022001003`, Dewi `2024001001`, Intan `2024001003`.

---

## 5. Metode simulasi

- Server uji: Uvicorn `127.0.0.1:8000`, `DB_NAME=thesora_hard_problem_test`.
- Preflight mengonfirmasi `EFFECTIVE_DB 127.0.0.1 3314 thesora_hard_problem_test`.
- `GET /health/db` → `{"status":"healthy","database":"thesora_hard_problem_test"}`.
- 3 akun login lewat `POST /api/auth/login` asli; JWT hanya disimpan di memori.
- 3 `httpx.Client` terpisah, lalu `threading.Barrier(3)`.
- Payload sama untuk ketiganya: `{"supervisor_1_id": 4, "supervisor_2_id": 7}`.
- Tanpa jeda buatan, tanpa retry otomatis, **satu kali jalan**.

Bukti request: `concurrent-results.json`.

---

## 6. Hasil simulasi

### 6.1 Status HTTP dan waktu

| Waktu mulai (UTC) | Mahasiswa | Selesai (UTC) | Durasi | Status | Body ringkas |
|---|---|---|---:|---:|---|
| 09:02:16.166223 | Intan `2024001003` | 09:02:16.394607 | 228,4 ms | **503** | `Proses kuota sedang sibuk. Silakan coba lagi.` |
| 09:02:16.166654 | Dimas `2022001003` | 09:02:16.417920 | 251,3 ms | **503** | `Proses kuota sedang sibuk. Silakan coba lagi.` |
| 09:02:16.166964 | Dewi `2024001001` | 09:02:16.508267 | 341,3 ms | **201** | Selection #15 `disetujui`, assignment #12 |

- Gelombang total: **343,1 ms**.
- `all_three_requests_overlap = true` (ketiganya benar-benar tumpang tindih).
- Request count: 3. Tidak ada retry otomatis.

### 6.2 Pemenang dan yang kalah

- **Pemenang:** Dewi Anggraini.
  - Submission #28 → `ditetapkan`.
  - Selection #15 → `disetujui`.
  - Assignment #12 → P1=A (Nurdin), P2=B (Maya).
- **Kalah:** Dimas dan Intan.
  - Submission #27 dan #29 tetap `diterima`.
  - Tidak ada selection baru.
  - Tidak ada assignment.

---

## 7. Verifikasi kuota dan invariant DB

Sumber: `quota-verification.json`, `database-verification.json`, `final-state.json`.

### 7.1 Kuota sebelum vs sesudah

| Dosen | Sebelum | Sesudah | Reserved akhir |
|---|---:|---:|---:|
| A (Nurdin) | 4/5 | **5/5** | 0 |
| B (Maya) | 2/5 | **3/5** | 0 |
| C (Siti) | 1/5 | 1/5 | 0 |
| D (Andi) | 1/5 | 1/5 | 0 |

### 7.2 Assignment

- Total sebelum: 4.
- Total sesudah: **5**.
- Assignment baru: hanya #12 (Dewi).
- Distribusi pasangan: A+B = 3, A+C = 1, A+D = 1.
- Tidak ada assignment parsial.
- Tidak ada `submission_id` ganda.
- Tidak ada mahasiswa dengan lebih dari satu assignment.
- Tidak ada P1 = P2.

### 7.3 Invariant yang semuanya `true`

- `used_quota + reserved_quota <= max_quota` untuk semua dosen.
- `max_quota` selalu 5.
- Tidak ada kuota negatif.
- `reserved_quota = 0` untuk semua dosen.
- Tidak ada duplikasi assignment (submission maupun mahasiswa).
- Semua assignment punya dua pembimbing berbeda.
- Semua submission yang punya assignment berstatus `ditetapkan`.
- Semua assignment punya selection `disetujui`.
- Tidak ada `notification_recipients` yatim.

Query SQL pembanding juga kosong:

- `duplicate_submission_rows = []`
- `quota_violations = []`
- `assignments_missing_supervisor = []`
- `same_supervisor_assignments = []`

### 7.4 Notifikasi

Terbentuk 12 notifikasi total, termasuk:

- 5 `supervisor_selection_submitted` (4 fixture + 1 winner).
- 5 `supervisor_selection_approved` (4 fixture + 1 winner auto-approved).
- 1 `submission_created` (seed).
- 1 `submission_accepted` (seed).

Tidak ada notifikasi untuk loser karena transaksi mereka rollback sebelum selection dibuat.

---

## 8. Analisis 503: deadlock dan rollback

`mysql-deadlock-evidence.txt` memuat cuplikan `SHOW ENGINE INNODB STATUS` pada 2026-12-13 17:02:16 (waktu server).

Inti deadlock:

- Transaksi pemenang memegang kunci `lecturer_quotas` A dan B, lalu menunggu **insert intention lock** pada index `idx_ssr_submission_status` di `supervisor_selection_requests`.
- Transaksi lain memegang **gap lock** pada index yang sama (dari `SELECT ... FOR UPDATE` terhadap selection), lalu menunggu kunci baris `lecturer_quotas`.
- InnoDB memilih satu transaksi sebagai korban dan me-rollback-nya (`WE ROLL BACK TRANSACTION (2)`).

Backend memetakan `OperationalError` menjadi:

- HTTP **503**
- pesan `"Proses kuota sedang sibuk. Silakan coba lagi."`
- `db.rollback()`

Karena rollback terjadi sebelum/selagi insert selection, loser tidak meninggalkan selection, assignment, atau reservasi. Ini dibuktikan oleh snapshot DB dan `failed_transactions_evidence` (`http_503 = 2`, `errors = []`, tidak ada artefak).

> Catatan kejujuran: status InnoDB hanya menyimpan deadlock terakhir. Satu deadlock terdokumentasi; dua respons 503 berasal dari jalur penanganan `OperationalError` yang sama. Tidak ada traceback aplikasi di log, sehingga penyebab pastinya mengacu pada status InnoDB dan mapping kode.

---

## 9. Retry probe: memastikan 503 bukan keberhasilan

Sesuai instruksi, 503 tidak dianggap penolakan permanen. Satu probe retry manual dilakukan **tanpa mengulang seluruh simulasi**:

- Mahasiswa: Dimas `2022001003`
- Waktu: 2026-12-13T09:09:22 UTC
- Payload: A+B
- Status: **409 Conflict**
- Pesan: `"Ditolak karena kuota penuh. Kuota Dosen pembimbing 1 sudah penuh."`
- Durasi: 19,6 ms

Pemeriksaan setelah retry (`retry-probe.json`):

- Tidak ada assignment baru.
- Tidak ada selection baru.
- Kuota tidak berubah (A tetap 5/5).
- `reserved_quota` tetap 0.
- `http_409_quota_full = true`.

Kesimpulan: slot keenam **ditolak permanen** setelah kuota penuh; 503 sebelumnya bukan “menang diam-diam”.

---

## 10. Validasi UI read-only

Bukti: `ui-student-validation.json` + screenshot.

Tidak ada submit ulang lewat UI. UI hanya dipakai untuk memeriksa tampilan setelah simulasi.

| Mahasiswa | Peran | Hasil |
|---|---|---|
| Dewi `2024001001` | Pemenang | Melihat assignment Nurdin–Maya, form terkunci, kuota A 5/5 |
| Dimas `2022001003` | Kalah | Kuota A 5/5, opsi A disabled, belum ada assignment, submission `diterima` terlihat |
| Intan `2024001003` | Kalah | Sama seperti Dimas |

Semua pemeriksaan bernilai `true`, termasuk:

- Kuota A 5/5 dan B 3/5.
- Dosen A ditandai “Kuota penuh”.
- Opsi A `disabled`.
- Tidak ada resubmission lewat UI.
- Tampilan konsisten setelah refresh.
- Pemenang: assignment dan form terkunci.
- Loser: belum ada assignment dan submission `diterima` masih terlihat.

Screenshot:

- `ui-dewi-winner.png`, `ui-dewi-winner-refresh.png`
- `ui-dimas-loser.png`, `ui-dimas-loser-refresh.png`
- `ui-intan-loser.png`, `ui-intan-loser-refresh.png`

> Ini **bukan** pengujian race UI. UI concurrency tidak dijalankan.

---

## 11. Keterbatasan Kaprodi

- Password Kaprodi tidak berhasil diverifikasi secara lokal (dua percobaan, tanpa percobaan login ke server).
- Karena itu, UI/login Kaprodi **tidak diklaim PASS**.
- Validasi Kaprodi hanya dilakukan lewat token sah `app.core.security.create_access_token` untuk endpoint read-only:
  - `GET /api/kaprodi/lecturers` → 200
  - `GET /api/kaprodi/lecturers/monitoring/summary` → 200
  - `GET /api/kaprodi/supervisor-selection-requests` → 200
- Token tidak disimpan di bukti.

---

## 12. Pemeriksaan keamanan dan ruang lingkup

Dari `safety-verification.json`:

| Aturan | Hasil |
|---|---|
| `thesora_db` tidak berubah (checksum) | **true** |
| `thesora_quota_test` tidak berubah (checksum) | **true** |
| `max_quota` tidak pernah diubah dari 5 | **true** |
| Tidak ada password akun yang diubah | **true** |
| Tidak ada kode bisnis yang diubah saat pengujian | **true** |

Tambahan:

- JWT dan password tidak disimpan di file bukti JSON/log.
- JWT yang sempat tercatat di log server telah diganti `<REDACTED_JWT>`.
- `date_of_birth` (sumber password awal) di `audit.json` dan `student-candidates.json` telah di-redaksi.
- File backup SQL tetap memuat snapshot DB (termasuk hash) dan harus diperlakukan sebagai data sensitif.
- Server uji sudah dihentikan setelah pengujian; MariaDB tetap berjalan.

---

## 13. Dasar verdict

**PARTIAL PASS**, dengan alasan:

### Yang PASS

- Database uji baru dan backup tersedia.
- Kondisi awal persis A=4/5, B=2/5, C=1/5, D=1/5, reserved 0, 4 assignment.
- Simulasi hanya sekali, 3 JWT asli, barrier, tanpa delay.
- Tepat 1 pemenang (Dewi) dan 2 loser tanpa assignment.
- Tidak ada over-quota, parsial, duplikasi, atau reserved tertinggal.
- Retry loser → 409; slot keenam ditolak permanen.
- Produksi dan fixture lama tidak berubah.
- UI read-only konsisten untuk 3 mahasiswa.

### Yang membuat tidak PASS penuh

1. **2 dari 3 request mengalami 503 sementara** akibat deadlock InnoDB. Hasil akhir benar, tetapi ini bukan penolakan bersih 409 dan menuntut retry.
2. **Race UI tidak dijalankan.** UI hanya diverifikasi read-only setelah simulasi, sehingga UI concurrency tidak boleh diklaim PASS.
3. **UI Kaprodi tidak dapat diuji** karena password tidak terverifikasi.

---

## 14. Rekomendasi (belum diterapkan)

Sesuai instruksi, perbaikan kode tidak dilakukan dalam tugas ini. Temuan deadlock didokumentasikan lebih dulu. Rekomendasi untuk iterasi berikutnya:

1. Kurangi gap-lock pada `supervisor_selection_requests` (misalnya query yang lebih selektif, atau penanganan `FOR UPDATE` yang tidak memicu gap lock berlebih).
2. Pertimbangkan retry otomatis dengan backoff untuk `OperationalError`/deadlock level request, atau pemetaan yang lebih ramah ke pengguna.
3. Tambahkan uji konkuren di level UI/browser jika ingin klaim UI PASS.
4. Sediakan mekanisme verifikasi kredensial Kaprodi yang tidak bergantung pada password yang tidak diketahui.

---

## 15. Daftar file bukti

| File | Isi |
|---|---|
| `PENJELASAN_TANTANGAN_KUOTA.md` | Penjelasan konsep, mekanisme, status HTTP, kronologi |
| `FINAL_REPORT.md` | Laporan akhir ini |
| `audit.json` | Audit read-only awal (DOB di-redaksi) |
| `before.json` | Snapshot DB + API sebelum simulasi |
| `after.json` | Snapshot DB + API sesudah simulasi |
| `concurrent-results.json` | 3 request: timestamp, status, body, outcome |
| `quota-verification.json` | Perbandingan kuota before/after |
| `database-verification.json` | Invariant + query SQL pembanding |
| `final-state.json` | State akhir DB setelah UI + retry |
| `safety-verification.json` | Checksum produksi/fixture, aturan keamanan |
| `fixture-preparation.json` | Cara fixture awal dibentuk |
| `student-candidates.json` | Kandidat mahasiswa (DOB di-redaksi) |
| `retry-probe.json` | Retry loser → 409 |
| `ui-student-validation.json` | Validasi UI read-only 3 mahasiswa |
| `mysql-deadlock-evidence.txt` | Cuplikan deadlock InnoDB |
| `test-run-summary.json` | Ringkasan hasil simulasi |
| `ui-*.png` | Screenshot UI (before/after refresh) |
| `backup-before-changes.sql` | Backup sebelum fixture |
| `backup-before-simulation.sql` | Backup siap uji |
| `backend-test.stdout.log` | Log server (JWT di-redaksi) |
| `backend-test.stderr.log` | Log server (JWT di-redaksi) |
| `capture-hard-problem-students.mjs` | Script screenshot UI read-only |

---

## 16. Pernyataan penutup

Pengujian ini membuktikan bahwa jalur bisnis Thesora **mampu menjaga batas kuota 5** dan **hanya meloloskan satu mahasiswa** pada perebutan slot terakhir, bahkan ketika tiga request berjalan benar-benar bersamaan. Bukti tidak over-quota, tidak ada assignment ganda/parsial, dan tidak ada reservasi tertinggal semuanya tersedia.

Namun, kejujuran teknis menuntut dua catatan: **503 sementara akibat deadlock** masih muncul pada dua request, dan **race UI tidak diuji**. Karena itu verdict yang tepat adalah **PARTIAL PASS**, bukan PASS penuh.
