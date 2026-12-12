# TASKS.md — Roadmap Pengembangan Thesora

## 1. Informasi Proyek

- **Nama proyek:** Thesora
- **Tujuan:** Membangun aplikasi berbasis web untuk mengelola pengajuan tugas akhir dan penetapan dua dosen pembimbing (Pembimbing 1 dan Pembimbing 2) dengan pengelolaan kuota yang aman dan konsisten.
- **Pengguna aplikasi:** Mahasiswa dan Kaprodi. Dosen bukan pengguna aplikasi dan tidak memiliki akun login.
- **Teknologi yang ditetapkan:**
  - Frontend: React.js
  - Backend: Python dengan FastAPI
  - Database: MariaDB
  - Lingkungan database lokal: XAMPP
  - Storage engine: InnoDB
  - Komunikasi: REST API
  - Arsitektur: Three-Tier Architecture
- **Fungsi dokumen ini:** `TASKS.md` menjadi roadmap dan daftar pekerjaan pengembangan Thesora. Dokumen ini digunakan untuk mengatur urutan pengerjaan, dependensi antar tahap, status pekerjaan, dan kebutuhan verifikasi sebelum melanjutkan ke tahap berikutnya.

## 2. Aturan Pengerjaan

- Ikuti `REQUIREMENTS.md`, `ARCHITECTURE.md`, dan `RULES.md` sebagai acuan utama.
- Kerjakan satu tahap berdasarkan urutan dan dependensinya.
- Jangan mengerjakan tahap berikutnya sebelum tahap sebelumnya diverifikasi.
- Jangan mengubah teknologi tanpa persetujuan pengguna.
- Jangan menambah fitur di luar ruang lingkup yang telah disepakati.
- Laporkan hasil setiap tahap (file yang diubah, hasil verifikasi, kendala/risiko).
- Tunggu evaluasi manusia sebelum melanjutkan jika diperlukan, terutama untuk perubahan besar atau keputusan yang belum jelas.
- Gunakan data simulasi untuk demonstrasi Tugas 5; jangan menggunakan data nyata mahasiswa atau dosen.

## 3. Roadmap Pengembangan

### Tahap 1 — Persiapan Lingkungan
**Tujuan:** Menyiapkan lingkungan kerja dan struktur dasar proyek.

- [ ] Memeriksa struktur folder proyek saat ini.
- [ ] Memastikan Python tersedia dan versi yang digunakan sesuai kebutuhan proyek.
- [ ] Memastikan Node.js dan npm tersedia.
- [ ] Memastikan XAMPP terpasang dan layanan MariaDB dapat dijalankan.
- [ ] Menyiapkan struktur direktori `frontend/`, `backend/`, dan `database/` sesuai `ARCHITECTURE.md`.
- [ ] Menyiapkan file konfigurasi environment (misalnya `.env.example`) tanpa menyimpan secret ke Git.
- [ ] Menyiapkan dependensi awal backend (FastAPI dan kebutuhan dasar) dan frontend (React.js).
- [ ] Memastikan seluruh kebutuhan perangkat lunak tersedia dan terdokumentasi.
- [ ] **Verifikasi:** Lingkungan lokal siap, struktur direktori terbentuk, dan konfigurasi dasar terdokumentasi.

### Tahap 2 — Perancangan dan Persiapan Database
**Tujuan:** Menyiapkan skema database MariaDB/InnoDB yang mendukung kebutuhan Thesora.

- [ ] Membuat database `thesora_db` pada MariaDB melalui lingkungan XAMPP.
- [ ] Memastikan tabel yang membutuhkan transaksi menggunakan storage engine **InnoDB**.
- [ ] Merancang tabel/entitas utama: `users`, `students`, `lecturers`, `thesis_submissions`, dan `supervisor_assignments`.
- [ ] Menentukan primary key, foreign key, dan relasi antar tabel.
- [ ] Menentukan unique constraint dan aturan integritas data (termasuk pencegahan duplikasi penetapan yang tidak valid).
- [ ] Merancang representasi kuota dosen (maksimal, terpakai/sisa) secara konsisten dan aman.
- [ ] Menyiapkan migration database.
- [ ] Menyiapkan seed data simulasi untuk demonstrasi (Mahasiswa, Kaprodi, dosen, dan data pendukung).
- [ ] Memeriksa relasi antar tabel dan integritas data.
- [ ] **Verifikasi:** Skema database dapat dibuat ulang, relasi valid, dan data simulasi berhasil dimasukkan.

### Tahap 3 — Fondasi Backend FastAPI
**Tujuan:** Membangun fondasi backend modular dengan koneksi database dan struktur API.

- [ ] Menyiapkan struktur modul backend (misalnya `core`, `api`, `models`, `schemas`, `services`, `repositories`, `utils`) sesuai `ARCHITECTURE.md`.
- [ ] Mengonfigurasi koneksi FastAPI ke MariaDB melalui environment variables.
- [ ] Menyiapkan mekanisme migrasi/akses data yang disepakati (detail alat perlu sesuai keputusan teknis yang dikonfirmasi).
- [ ] Menyiapkan format respons API dan penanganan error yang konsisten dan aman.
- [ ] Menyiapkan health check endpoint dasar (jika diperlukan untuk verifikasi).
- [ ] **Verifikasi:** Backend dapat dijalankan, terhubung ke MariaDB, dan struktur modul siap dikembangkan.

### Tahap 4 — Autentikasi dan Otorisasi
**Tujuan:** Mengamankan akses aplikasi berdasarkan peran Mahasiswa dan Kaprodi.

- [ ] Mengimplementasikan mekanisme autentikasi pengguna (Mahasiswa dan Kaprodi).
- [ ] Mengimplementasikan otorisasi berbasis peran pada endpoint yang dilindungi.
- [ ] Memastikan dosen tidak memiliki akun login dan tidak ada jalur autentikasi untuk dosen.
- [ ] Mengamankan penyimpanan password (hash, bukan teks asli).
- [ ] Menerapkan validasi input pada endpoint autentikasi.
- [ ] **Verifikasi:** Login Mahasiswa/Kaprodi berhasil, akses tanpa hak ditolak, dan informasi sensitif tidak bocor.

### Tahap 5 — Pengelolaan Data Dosen dan Kuota (Kaprodi)
**Tujuan:** Menyediakan pengelolaan data dosen dan kuota bimbingan oleh Kaprodi.

- [ ] Membuat endpoint/API pengelolaan dosen (tambah, lihat, ubah, dan pengelolaan status sesuai kebutuhan).
- [ ] Memastikan hanya Kaprodi yang dapat mengelola data dosen.
- [ ] Mengelola kuota bimbingan masing-masing dosen (kuota maksimal, terpakai, sisa).
- [ ] Menerapkan validasi data dosen dan kuota di backend.
- [ ] Memastikan perubahan data dosen tidak merusak integritas data penetapan yang sudah ada.
- [ ] **Verifikasi:** Kaprodi dapat mengelola dosen dan kuota; Mahasiswa tidak dapat mengakses fitur ini.

### Tahap 6 — Pengajuan Tugas Akhir (Mahasiswa)
**Tujuan:** Memungkinkan Mahasiswa mengajukan judul tugas akhir dan informasi penelitian.

- [ ] Membuat endpoint/API pengajuan tugas akhir oleh Mahasiswa.
- [ ] Memastikan Mahasiswa hanya mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan (bukan memilih dosen).
- [ ] Menyimpan status pengajuan dan data terkait secara konsisten.
- [ ] Menyediakan endpoint untuk Mahasiswa melihat status pengajuan dan hasil penetapan.
- [ ] Menerapkan validasi input dan pembatasan akses data milik Mahasiswa.
- [ ] **Verifikasi:** Mahasiswa dapat mengajukan dan melihat pengajuannya sendiri; data tervalidasi dan tersimpan dengan benar.

### Tahap 7 — Penetapan Dua Pembimbing dan Transaksi Kuota (Kaprodi)
**Tujuan:** Mengimplementasikan penetapan Pembimbing 1 dan Pembimbing 2 secara atomik dan aman terhadap proses bersamaan.

- [ ] Membuat endpoint/API untuk Kaprodi meninjau pengajuan dan menetapkan Pembimbing 1 dan Pembimbing 2.
- [ ] Mengunci dan memeriksa kuota kedua dosen (Pembimbing 1 dan Pembimbing 2) secara aman dalam transaksi MariaDB/InnoDB.
- [ ] Menggunakan row-level locking (`SELECT ... FOR UPDATE`) pada data dosen yang terlibat, dengan urutan penguncian yang konsisten untuk mengurangi risiko deadlock.
- [ ] Menyimpan kedua penetapan pembimbing dalam transaksi database yang sama.
- [ ] Memperbarui kuota terpakai kedua dosen dalam transaksi yang sama sebelum **COMMIT**.
- [ ] Melakukan **COMMIT** hanya jika seluruh operasi berhasil.
- [ ] Melakukan **ROLLBACK** jika salah satu kuota tidak tersedia atau terjadi kegagalan.
- [ ] Memastikan tidak ada penetapan sebagian dan tidak ada kuota yang melebihi batas, termasuk pada proses bersamaan.
- [ ] **Verifikasi:** Penetapan atomik berhasil, rollback bekerja benar, dan uji konkurensi tidak menyebabkan over-quota atau penyimpanan sebagian.

### Tahap 8 — Frontend React.js
**Tujuan:** Membangun antarmuka pengguna Bahasa Indonesia untuk Mahasiswa dan Kaprodi.

- [ ] Menyiapkan struktur aplikasi React.js (routing, komponen, services/API client, state/context yang diperlukan).
- [ ] Membuat halaman/fitur autentikasi (login) sesuai peran.
- [ ] Membuat antarmuka Mahasiswa: pengajuan judul + informasi penelitian, status pengajuan, hasil Pembimbing 1 & 2.
- [ ] Membuat antarmuka Kaprodi: pengelolaan dosen/kuota, daftar/detail pengajuan, penetapan Pembimbing 1 & 2, pemantauan kuota.
- [ ] Memastikan tampilan responsif, jelas, dan semua elemen interaktif berfungsi.
- [ ] Menampilkan pesan sukses/gagal/validasi yang jelas dalam Bahasa Indonesia.
- [ ] Memastikan tidak ada menu atau alur yang menampilkan dosen sebagai pengguna aplikasi.
- [ ] **Verifikasi:** Alur UI utama Mahasiswa dan Kaprodi berjalan sesuai hak akses dan kebutuhan.

### Tahap 9 — Integrasi Frontend, Backend, dan Database
**Tujuan:** Menghubungkan seluruh lapisan sistem melalui REST API dan memastikan alur end-to-end berjalan.

- [ ] Mengintegrasikan frontend React.js dengan REST API FastAPI.
- [ ] Memastikan konfigurasi environment (URL API, database, secret) terkelola dengan benar.
- [ ] Menguji alur end-to-end: login, pengajuan, peninjauan, penetapan pembimbing, pembaruan kuota, dan tampilan hasil.
- [ ] Menangani error API di frontend dengan pesan yang jelas dan aman.
- [ ] Memastikan pembatasan akses peran diterapkan konsisten di frontend dan backend.
- [ ] **Verifikasi:** Seluruh alur utama berjalan dari UI hingga database tanpa inkonsistensi data.

### Tahap 10 — Pengujian, Hardening, dan Dokumentasi
**Tujuan:** Memastikan kualitas, keamanan dasar, dan kesiapan demonstrasi.

- [ ] Menjalankan pengujian fungsional sesuai bagian Pengujian Wajib di `RULES.md`.
- [ ] Menguji skenario kuota penuh, salah satu kuota habis, rollback, dan permintaan bersamaan.
- [ ] Menguji integritas data setelah transaksi berhasil maupun gagal.
- [ ] Melakukan pemeriksaan keamanan dasar (auth, otorisasi, validasi input, secret/env, pesan error).
- [ ] Membersihkan/memperbaiki isu yang ditemukan dan melakukan regresi test seperlunya.
- [ ] Memperbarui dokumentasi: cara menjalankan aplikasi, konfigurasi environment, migrasi/seed, dan catatan demo.
- [ ] Menyiapkan data simulasi untuk demonstrasi Tugas 5.
- [ ] **Verifikasi:** Semua uji kritis lulus, dokumentasi cukup untuk menjalankan dan mendemonstrasikan aplikasi.

## 4. Ketergantungan Antar Tahap

- **Tahap 1** menjadi prasyarat semua tahap.
- **Tahap 2** bergantung pada Tahap 1; menjadi dasar Tahap 3–7.
- **Tahap 3** bergantung pada Tahap 1–2; menjadi dasar backend.
- **Tahap 4** bergantung pada Tahap 3 (dan skema `users` dari Tahap 2).
- **Tahap 5** bergantung pada Tahap 3–4.
- **Tahap 6** bergantung pada Tahap 3–4 (dan data mahasiswa).
- **Tahap 7** bergantung pada Tahap 2, 5, dan 6; ini tahap kritis untuk transaksi kuota.
- **Tahap 8** dapat dimulai setelah kontrak API dasar jelas, tetapi integrasi akhir bergantung pada Tahap 4–7.
- **Tahap 9** bergantung pada Tahap 4–8.
- **Tahap 10** bergantung pada semua tahap sebelumnya.

## 5. Kriteria Selesai Proyek

Proyek dianggap siap untuk evaluasi/demonstrasi ketika:

- [ ] Semua tahap roadmap yang disepakati telah selesai dan diverifikasi.
- [ ] Kebutuhan pada `REQUIREMENTS.md` terpenuhi.
- [ ] Arsitektur dan teknologi sesuai `ARCHITECTURE.md`.
- [ ] Aturan pengembangan dan pengujian pada `RULES.md` dipatuhi.
- [ ] Penetapan dua pembimbing terbukti atomik, aman terhadap proses bersamaan, dan tidak menyebabkan over-quota.
- [ ] Dokumentasi menjalankan aplikasi dan data simulasi demonstrasi tersedia.

## Alur Bisnis Terkini — Pengajuan Judul, Pilihan Pembimbing, Peninjauan Kaprodi (override jalur lama)

- [x] Penerimaan/penolakan judul Kaprodi tetap memakai PATCH `/api/kaprodi/thesis-submissions/{submission_id}/status`; `diterima`, `ditolak`, `menunggu_peninjauan`, `ditetapkan`.
- [x] Pilihan mahasiswa tidak lagi memanggil `assign_supervisors()`; `POST /api/mahasiswa/supervisor-registrations` membuat `supervisor_selection_requests` status `menunggu_peninjauan`.
- [x] Reservasi kuota `lecturer_quotas.reserved_quota`; check `used_quota + reserved_quota <= max_quota`; lock `FOR UPDATE`; order `lecturer_id`; max per dosen tidak ditingkatkan; atomik P1/P2.
- [x] Notifikasi `supervisor_selection_submitted`, event key idempotent, penerima Kaprodi aktif, data mahasiswa/P1/P2/judul.
- [x] Halaman Kaprodi `PenetapanDosenPembimbingPage` diarahkan ulang sebagai peninjauan pilihan, bukan penetapan langsung.
- [x] Endpoint Kaprodi `GET /api/kaprodi/supervisor-selection-requests`, `GET .../{id}`, `POST .../{id}/approve`, `POST .../{id}/return`.
- [x] Persetujuan Kaprodi membuat penetapan final hanya di tahap ini; konversi reserved->used; `supervisor_assignments`; judul `ditetapkan`; `reviewed_at/reviewed_by_user_id` permintaan; `assigned_at`; `assigned_by_user_id` akun mahasiswa; judul `reviewed_*` penerimaan tidak ditimpa.
- [x] Pengembalian Kaprodi `perlu_perbaikan`, alasan wajib, lepas reservasi, tidak membuat penetapan, judul tetap `diterima`, notifikasi mahasiswa.
- [x] Status frontend mahasiswa/Kaprodi; double-submit guard; P1/P2 disabled saat `menunggu_peninjauan`.
- [x] Migration `20261212_add_diterima_status_to_thesis_submissions.sql`, `20261212_create_supervisor_selection_requests.sql`, `20261212_add_reserved_quota_to_lecturer_quotas.sql`. Backup lokal dibuat sebelum migration.
- [x] Fitur SK dihapus dari aplikasi sesuai keputusan pemilik proyek; tabel `thesis_decrees` dan 2 catatan historis dipertahankan sebagai arsip (tidak dipakai aplikasi), tanpa migration drop.

### Batas verifikasi
- Frontend `npm run build` PASS.
- Backend `compileall` PASS.
- Skenario layanan terisolasi + rollback PASS untuk pending/reservasi, approve/used/final, no assignment sebelum persetujuan, no double processing, return/release/reselect.
- Concurrency test dan browser E2E belum diklaim selesai kecuali dilaporkan eksplisit.
