# Dokumen Arsitektur Sistem — Thesora

## 1. Gambaran Umum
Dokumen ini menjelaskan rancangan arsitektur sistem Thesora, yaitu aplikasi berbasis web untuk pengelolaan pengajuan tugas akhir dan penetapan dua dosen pembimbing. Arsitektur ini disusun agar selaras dengan kebutuhan pada `REQUIREMENTS.md`.

Fokus dokumen ini adalah arsitektur sistem, bukan implementasi kode.

## 2. Teknologi yang Digunakan
Teknologi yang digunakan pada Thesora:

- **Frontend:** React.js.
- **Backend:** FastAPI (Python).
- **Database:** MariaDB.
- **Lingkungan database lokal:** XAMPP (digunakan untuk menjalankan layanan MariaDB secara lokal; XAMPP bukan DBMS).
- **Storage engine tabel:** InnoDB.
- **Komunikasi frontend dan backend:** REST API.
- **Arsitektur sistem:** Three-Tier Architecture.

Teknologi di atas sudah ditetapkan dan tidak diganti. FastAPI tidak diganti dengan PHP atau Laravel hanya karena menggunakan XAMPP.

## 3. Gambaran Arsitektur (Three-Tier Architecture)
Thesora menggunakan arsitektur tiga lapis dengan pemisahan tanggung jawab yang jelas:

### 3.1 Presentation Layer (Lapisan Presentasi)
- Dibangun dengan **React.js**.
- Menyediakan antarmuka untuk dua jenis pengguna: **Mahasiswa** dan **Kaprodi**.
- Bertanggung jawab menampilkan halaman login, formulir pengajuan tugas akhir, daftar/status pengajuan, informasi Pembimbing 1 dan Pembimbing 2, serta halaman pengelolaan data dosen, pengajuan, dan kuota untuk Kaprodi.
- Mengirim permintaan ke backend melalui REST API dan menampilkan respons/hasil pemrosesan kepada pengguna.
- Tidak menyimpan logika bisnis kritis; validasi penting tetap dikendalikan oleh backend.

### 3.2 Application Layer (Lapisan Aplikasi)
- Dibangun dengan **FastAPI (Python)**.
- Menyediakan **REST API** sebagai penghubung antara frontend dan database.
- Bertanggung jawab menangani:
  - Autentikasi dan otorisasi.
  - Validasi data.
  - Pengelolaan mahasiswa.
  - Pengelolaan data dosen.
  - Pengajuan tugas akhir.
  - Penetapan Pembimbing 1 dan Pembimbing 2.
  - Pengelolaan kuota pembimbing.
  - Pengelolaan transaksi saat penetapan pembimbing agar data tetap konsisten.
- Seluruh proses bisnis dan validasi penting dilakukan di lapisan ini.

### 3.3 Data Layer (Lapisan Data)
- Menggunakan **MariaDB** sebagai DBMS untuk menyimpan dan mengelola data Thesora.
- **XAMPP** digunakan sebagai lingkungan lokal untuk menjalankan layanan MariaDB; XAMPP bukan DBMS.
- Tabel yang membutuhkan dukungan transaksi menggunakan storage engine **InnoDB**.
- Menyimpan data pengguna, data mahasiswa, data dosen, pengajuan tugas akhir, penetapan pembimbing, dan data kuota.
- Menjamin integritas data melalui mekanisme relasi, batasan data, dan transaksi database.
- Mendukung transaksi atomik InnoDB untuk mencegah kelebihan kuota dan penyimpanan sebagian saat penetapan pembimbing.

### 3.4 Hubungan Antar Lapisan
1. Pengguna berinteraksi dengan antarmuka React.js (Presentation Layer).
2. React.js mengirim permintaan HTTP ke REST API FastAPI (Application Layer).
3. FastAPI memvalidasi permintaan, menerapkan aturan bisnis, lalu membaca/menulis data ke MariaDB (Data Layer).
4. MariaDB mengembalikan hasil operasi ke FastAPI.
5. FastAPI mengembalikan respons REST API ke React.js untuk ditampilkan ke pengguna.

## 4. Hak Akses Pengguna
Sistem hanya memiliki dua jenis pengguna aplikasi:

1. **Mahasiswa**
   - Dapat login.
   - Dapat mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan.
   - Dapat melihat status pengajuan dan hasil penetapan Pembimbing 1 dan Pembimbing 2.

2. **Kaprodi**
   - Dapat login.
   - Dapat mengelola data dosen dan kuota bimbingan.
   - Dapat meninjau pengajuan tugas akhir mahasiswa.
   - Dapat menetapkan Pembimbing 1 dan Pembimbing 2 untuk setiap mahasiswa.

**Catatan penting:**
- **Dosen bukan pengguna aplikasi** dan **tidak memiliki akun login**.
- Data dosen dikelola oleh Kaprodi melalui aplikasi.

## 5. Rancangan Modul Sistem
Rancangan modul berikut bersifat konseptual untuk menjaga sistem modular dan mudah dikembangkan.

### 5.1 Modul Autentikasi dan Otorisasi
- **Tujuan:** Mengelola login dan pembatasan akses berdasarkan peran.
- **Tanggung jawab utama:**
  - Memverifikasi identitas pengguna saat login.
  - Mengelola sesi/token akses (mekanisme spesifik perlu dikonfirmasi).
  - Memastikan endpoint REST API hanya dapat diakses oleh peran yang berhak.
- **Pengguna terkait:** Mahasiswa, Kaprodi.

### 5.2 Modul Pengelolaan Mahasiswa
- **Tujuan:** Mengelola data mahasiswa yang terlibat dalam proses pengajuan tugas akhir.
- **Tanggung jawab utama:**
  - Menyimpan dan menyediakan data identitas mahasiswa yang diperlukan untuk pengajuan.
  - Mengaitkan akun pengguna Mahasiswa dengan data mahasiswa.
- **Catatan:** Detail sumber data mahasiswa (input manual oleh Kaprodi, impor, atau mekanisme lain) **perlu dikonfirmasi**.

### 5.3 Modul Pengelolaan Dosen
- **Tujuan:** Mengelola data dosen pembimbing yang tidak memiliki akun aplikasi.
- **Tanggung jawab utama:**
  - Menambah, mengubah, dan mengelola data dosen oleh Kaprodi.
  - Menyediakan data dosen untuk proses penetapan pembimbing.
  - Menyimpan informasi kuota bimbingan masing-masing dosen.

### 5.4 Modul Pengajuan Tugas Akhir
- **Tujuan:** Mengelola pengajuan judul tugas akhir oleh Mahasiswa.
- **Tanggung jawab utama:**
  - Menerima pengajuan judul tugas akhir beserta informasi penelitian yang diperlukan.
  - Memvalidasi data pengajuan.
  - Menyimpan status pengajuan dan riwayat/status terkini yang relevan.
  - Menampilkan data pengajuan kepada Mahasiswa dan Kaprodi sesuai hak akses.

### 5.5 Modul Penetapan Dua Dosen Pembimbing
- **Tujuan:** Mengelola penetapan Pembimbing 1 dan Pembimbing 2 oleh Kaprodi.
- **Tanggung jawab utama:**
  - Memungkinkan Kaprodi memilih/menetapkan dua dosen pembimbing untuk satu mahasiswa.
  - Memeriksa ketersediaan kuota kedua dosen sebelum penyimpanan.
  - Menyimpan penetapan secara atomik dalam satu transaksi database.
  - Membatalkan seluruh transaksi jika salah satu kuota tidak tersedia.
  - Menyediakan hasil penetapan untuk ditampilkan kepada Mahasiswa.

### 5.6 Modul Pengelolaan Kuota
- **Tujuan:** Menjaga konsistensi kuota bimbingan dosen.
- **Tanggung jawab utama:**
  - Menyimpan kuota maksimal dan kuota terpakai setiap dosen.
  - Menghitung/memperbarui kuota terpakai hanya setelah penetapan berhasil disimpan.
  - Mendukung pemeriksaan kuota yang aman pada proses bersamaan.
  - Mencegah kelebihan kuota dan penyimpanan sebagian.

### 5.7 Modul Dashboard dan Laporan
- **Tujuan:** Menyajikan ringkasan informasi yang relevan bagi pengguna sesuai peran.
- **Tanggung jawab utama:**
  - Mahasiswa: menampilkan ringkasan status pengajuan dan hasil penetapan pembimbing.
  - Kaprodi: menampilkan ringkasan pengajuan yang perlu ditinjau, data dosen, dan status kuota.
- **Catatan:** Bentuk laporan/detail metrik spesifik **perlu dikonfirmasi** agar tetap dalam ruang lingkup kebutuhan.

## 6. Rancangan Database (Konseptual)
Rancangan ini bersifat konseptual dan berfokus pada entitas, tujuan, serta hubungan data. Detail kolom dan tipe data tidak ditetapkan secara berlebihan.

### 6.1 Entitas Utama

#### 1. Users
- **Tujuan:** Menyimpan data akun pengguna aplikasi.
- **Cakupan:** Akun untuk **Mahasiswa** dan **Kaprodi** saja.
- **Informasi konseptual:** identitas login, kredensial (disimpan secara aman), peran pengguna, dan status akun.
- **Catatan:** Dosen tidak memiliki entri akun login di entitas ini.

#### 2. Students
- **Tujuan:** Menyimpan data mahasiswa yang mengajukan tugas akhir.
- **Cakupan:** Profil/identitas mahasiswa yang diperlukan oleh sistem.
- **Hubungan:** Terhubung ke `Users` (satu akun Mahasiswa terkait dengan satu data mahasiswa; detail kardinalitas teknis perlu dikonfirmasi jika ada kasus khusus).

#### 3. Lecturers
- **Tujuan:** Menyimpan data dosen pembimbing.
- **Cakupan:** Data identitas dosen dan informasi kuota bimbingan.
- **Informasi konseptual:** kuota maksimal, kuota terpakai/sisa (representasi penyimpanan perlu dikonfirmasi), dan status aktif/tidak aktif jika diperlukan.
- **Catatan:** Dosen dikelola oleh Kaprodi dan bukan pengguna aplikasi.

#### 4. Thesis Submissions
- **Tujuan:** Menyimpan data pengajuan tugas akhir oleh mahasiswa.
- **Cakupan:** Judul tugas akhir, informasi penelitian yang diperlukan, waktu pengajuan, dan status pengajuan.
- **Hubungan:** Terhubung ke `Students` (mahasiswa pengaju).

#### 5. Supervisor Assignments
- **Tujuan:** Menyimpan penetapan dosen pembimbing untuk pengajuan mahasiswa.
- **Cakupan:** Penetapan **Pembimbing 1** dan **Pembimbing 2** untuk satu mahasiswa/pengajuan yang diproses.
- **Informasi konseptual:** referensi ke pengajuan/mahasiswa, referensi ke dosen Pembimbing 1, referensi ke dosen Pembimbing 2, waktu penetapan, dan status/hasil penetapan.
- **Aturan penting:** Penetapan dua pembimbing harus tersimpan secara atomik.

### 6.2 Hubungan Antar Entitas (Konseptual)
- **Users — Students:** Satu `Users` dengan peran Mahasiswa berhubungan dengan satu `Students` (asumsi umum; **perlu dikonfirmasi** jika ada kebutuhan berbeda).
- **Students — Thesis Submissions:** Satu mahasiswa dapat memiliki satu atau lebih pengajuan sepanjang waktu, tetapi aturan jumlah pengajuan aktif **perlu dikonfirmasi** sesuai kebijakan operasional.
- **Thesis Submissions — Supervisor Assignments:** Satu pengajuan yang diproses memiliki satu hasil penetapan pembimbing (Pembimbing 1 dan Pembimbing 2). Detail apakah penetapan dapat direvisi **perlu dikonfirmasi**.
- **Lecturers — Supervisor Assignments:** Satu dosen dapat terlibat di banyak penetapan sebagai Pembimbing 1 atau Pembimbing 2, selama kuota tersedia.
- **Kaprodi (Users) — Pengelolaan data:** Kaprodi mengelola data dosen dan melakukan penetapan; hubungan audit/jejak pelaku (siapa yang menetapkan) **perlu dikonfirmasi**.

### 6.3 Catatan Integritas Data
- Kuota terpakai dosen harus konsisten dengan penetapan yang berhasil disimpan.
- Penetapan Pembimbing 1 dan Pembimbing 2 untuk satu mahasiswa tidak boleh tersimpan sebagian.
- Batasan unik/kendala database yang diperlukan untuk mencegah duplikasi penetapan atau inkonsistensi kuota **perlu ditentukan saat perancangan detail database**.

## 7. Alur Proses Sistem

### 7.1 Alur Utama Penetapan Pembimbing

1. **Mahasiswa mengajukan judul** + informasi penelitian; status awal `menunggu_peninjauan`.
2. **Kaprodi meninjau judul**; hanya Kaprodi dapat menerima (`diterima`) atau menolak (`ditolak`, alasan wajib). Keputusan judul dicatat `reviewed_at` + `reviewed_by_user_id`; notifikasi dikirim ke mahasiswa.
3. **Mahasiswa memilih P1/P2** hanya bila judul `diterima`; P1/P2 wajib berbeda, dosen aktif, kuota cukup, dan tidak ada permintaan aktif.
4. **Sistem menyimpan `SupervisorSelectionRequest`** status `menunggu_peninjauan`, mengunci kuota `FOR UPDATE`, menambah `reserved_quota`, dan mengirim notifikasi `supervisor_selection_submitted` ke Kaprodi. Belum membuat `supervisor_assignments`; kuota `used_quota` belum bertambah; judul tetap `diterima`.
5. **Kaprodi meninjau pilihan** P1/P2, kuota, data mahasiswa, judul, deskripsi. Kaprodi tidak mengganti P1/P2 secara diam-diam.
6. **Setujui**: revalidasi status/lock/kuota/dosen; pindahkan `reserved_quota` -> `used_quota`; buat `SupervisorAssignment` (`assigned_by_user_id` akun mahasiswa pengirim pilihan, `assigned_at`); `SupervisorSelectionRequest=disetujui` + `reviewed_at/reviewed_by_user_id`; judul `ditetapkan`; notifikasi mahasiswa. Satu transaksi.
7. **Kembalikan untuk perbaikan**: `SupervisorSelectionRequest=perlu_perbaikan`, `review_notes` wajib; lepaskan reservasi; judul tetap `diterima`; tidak ada penetapan final; mahasiswa dapat mengirim pilihan baru; notifikasi mahasiswa. Judul `ditolak` berbeda dari pilihan perlu perbaikan.
8. **Selesai**: alur berakhir pada penetapan final pembimbing. Fitur SK tidak lagi digunakan oleh aplikasi.

### 7.2 Alur Alternatif (Ringkas)
- **Gagal validasi:** Pengajuan/penetapan ditolak dengan pesan kesalahan yang jelas.
- **Kuota tidak cukup:** Penetapan dibatalkan, Kaprodi menerima informasi bahwa kuota salah satu/ kedua dosen tidak tersedia.
- **Konflik proses bersamaan:** Hanya proses yang berhasil mengamankan kuota secara sah dalam transaksi yang disimpan; proses lain gagal secara aman.

## 8. Penanganan Concurrent Request
Bagian ini menjelaskan rancangan konseptual penanganan proses bersamaan untuk mencegah kelebihan kuota.

### 8.1 Skenario
- Dosen A memiliki kuota maksimal **5** dan sudah membimbing **4** mahasiswa (sisa 1).
- Dosen B memiliki kuota maksimal **6** dan sudah membimbing **5** mahasiswa (sisa 1).
- Beberapa penetapan pembimbing dilakukan secara bersamaan oleh Kaprodi atau proses sistem yang berjalan bersamaan.

### 8.2 Tujuan Penanganan
- Kuota kedua dosen diperiksa secara aman.
- Tidak ada kuota yang digunakan dua kali secara bersamaan.
- Penetapan Pembimbing 1 dan Pembimbing 2 bersifat atomik.
- Jika proses gagal, transaksi di-rollback.
- Database tetap konsisten.

### 8.3 Mekanisme Konseptual (FastAPI + MariaDB/InnoDB)

1. **Permintaan masuk ke FastAPI:** Setiap permintaan penetapan diproses oleh backend sebagai operasi bisnis yang tervalidasi.
2. **Mulai transaksi database InnoDB:** FastAPI membuka transaksi database pada MariaDB. Seluruh tabel yang terlibat dalam proses penetapan menggunakan storage engine **InnoDB**.
3. **Pemeriksaan kuota secara aman dengan penguncian baris:** Dalam transaksi, sistem mengunci data Dosen A dan Dosen B yang akan ditetapkan menggunakan mekanisme **row-level locking**, misalnya `SELECT ... FOR UPDATE`, agar proses bersamaan tidak menggunakan kuota yang sama secara tidak aman.
4. **Urutan penguncian konsisten:** Untuk mengurangi risiko deadlock, sistem harus mengunci data dosen berdasarkan urutan kunci/ID dosen yang konsisten pada setiap transaksi.
5. **Validasi atomik dua pembimbing:** Sistem memeriksa ketersediaan kuota kedua dosen setelah penguncian berhasil. Jika salah satu dosen tidak memiliki kuota, transaksi langsung dibatalkan menggunakan ROLLBACK.
6. **Simpan penetapan dan perbarui kuota:** Jika kedua kuota tersedia, sistem menyimpan penetapan Pembimbing 1 dan Pembimbing 2 serta memperbarui kuota terpakai kedua dosen dalam transaksi database yang sama.
7. **Commit atau rollback:**
   - **COMMIT:** Dilakukan jika seluruh proses berhasil. Data penetapan kedua pembimbing dan pembaruan kuota tersimpan secara permanen.
   - **ROLLBACK:** Dilakukan jika terjadi kegagalan, seperti kuota habis, konflik transaksi, kesalahan validasi, atau kegagalan database. Seluruh perubahan dalam transaksi dibatalkan sehingga tidak ada penetapan sebagian dan tidak ada perubahan kuota yang dipertahankan.

### 8.4 Hasil yang Diharapkan pada Skenario
- Jika dua proses bersamaan sama-sama membutuhkan sisa kuota terakhir Dosen A, hanya **satu** proses yang berhasil commit; proses lain gagal setelah pemeriksaan kuota dan di-rollback.
- Jika satu proses membutuhkan Dosen A dan Dosen B, tetapi Dosen B ternyata tidak memiliki kuota saat pemeriksaan, maka penetapan untuk Dosen A dan Dosen B **tidak disimpan sebagian** dan kuota Dosen A tidak bertambah.
- Tidak boleh ada kuota dosen yang melebihi batas.
- Setelah semua proses selesai, jumlah kuota terpakai di MariaDB tetap konsisten.

## 9. Struktur Direktori (Rekomendasi)
Struktur berikut adalah rekomendasi awal yang sederhana, modular, dan mudah dikembangkan. Penyesuaian detail dapat dilakukan saat implementasi, tetapi pemisahan tanggung jawab tetap dijaga.

```text
Thesora/
├── ARCHITECTURE.md
├── REQUIREMENTS.md
├── README.md
├── frontend/                  # React.js (Presentation Layer)
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/        # Komponen UI yang dapat digunakan ulang
│   │   ├── pages/             # Halaman Mahasiswa/Kaprodi
│   │   ├── routes/            # Definisi routing frontend
│   │   ├── services/          # Pemanggilan REST API
│   │   ├── hooks/             # Logic UI reusable (jika diperlukan)
│   │   ├── contexts/          # State/auth context (jika diperlukan)
│   │   └── utils/
│   ├── package.json
│   └── .env.example           # Konfigurasi frontend (perlu dikonfirmasi)
├── backend/                   # FastAPI (Application Layer)
│   ├── app/
│   │   ├── main.py            # Entry point aplikasi FastAPI
│   │   ├── core/              # Konfigurasi, keamanan, dependensi umum
│   │   ├── api/               # Router/endpoint REST API
│   │   ├── models/            # Model data/database (detail ORM perlu dikonfirmasi)
│   │   ├── schemas/           # Skema request/response
│   │   ├── services/          # Aturan bisnis/use case
│   │   ├── repositories/      # Akses data/database
│   │   └── utils/
│   ├── tests/                 # Tes backend (unit/integration sesuai kebutuhan)
│   ├── requirements.txt       # atau pyproject.toml (perlu dikonfirmasi)
│   └── .env.example
├── database/
│   ├── migrations/            # Migrasi skema database (alat perlu dikonfirmasi)
│   ├── seeds/                 # Data simulasi untuk demonstrasi Tugas 5
│   └── scripts/               # Skrip bantu database (opsional)
└── tests/                     # Tes lintas komponen/end-to-end (jika diperlukan)
```

**Catatan:** Alat manajemen dependensi Python, alat migrasi database, dan strategi pengujian detail **perlu dikonfirmasi**.

## 10. Keamanan Sistem

### 10.1 Autentikasi Pengguna
- Sistem menyediakan mekanisme login untuk Mahasiswa dan Kaprodi.
- Backend FastAPI memverifikasi kredensial pengguna sebelum memberikan akses.
- Mekanisme autentikasi (misalnya token berbasis sesi/JWT) **perlu dikonfirmasi**.

### 10.2 Otorisasi Berdasarkan Peran
- Setiap endpoint REST API harus memeriksa peran pengguna.
- Mahasiswa hanya dapat mengakses fitur pengajuan dan informasi miliknya sesuai hak akses.
- Kaprodi dapat mengakses fitur pengelolaan dosen, peninjauan pengajuan, dan penetapan pembimbing.
- Dosen tidak memiliki akun/login, sehingga tidak ada hak akses aplikasi untuk dosen.

### 10.3 Pengamanan REST API
- Gunakan HTTPS pada lingkungan deployment (detail konfigurasi deployment **perlu dikonfirmasi**).
- Terapkan validasi autentikasi/otorisasi pada endpoint yang dilindungi.
- Batasi data yang dikembalikan sesuai kebutuhan dan peran pengguna.
- Terapkan penanganan error yang tidak membocorkan informasi sensitif.

### 10.4 Validasi Input
- Semua input dari frontend divalidasi di backend FastAPI sebelum diproses.
- Validasi mencakup format data, kelengkapan field yang diperlukan, dan kepatuhan terhadap aturan bisnis.
- Validasi di frontend dapat ditambahkan untuk kenyamanan pengguna, tetapi bukan pengganti validasi backend.

### 10.5 Pengelolaan Kata Sandi
- Kata sandi tidak boleh disimpan dalam bentuk teks asli.
- Kata sandi harus disimpan menggunakan algoritma hash yang aman (algoritma spesifik **perlu dikonfirmasi**).
- Proses perubahan/reset kata sandi tidak didefinisikan dalam kebutuhan saat ini; jika diperlukan, **perlu dikonfirmasi**.

### 10.6 Penanganan Kesalahan
- Sistem memberikan pesan kesalahan yang jelas dan aman bagi pengguna.
- Kesalahan validasi, kegagalan autentikasi/otorisasi, kuota tidak tersedia, dan konflik transaksi harus ditangani secara eksplisit.
- Detail teknis (format kode error, struktur respons error) **perlu dikonfirmasi** saat desain API.

## 11. Prinsip Arsitektur
Arsitektur Thesora mengikuti prinsip-prinsip berikut:

- **Separation of Concerns:** Pemisahan jelas antara UI (React), logika aplikasi (FastAPI), dan data (MariaDB).
- **High Cohesion:** Setiap modul memiliki tanggung jawab yang fokus (autentikasi, pengajuan, penetapan, kuota, dll.).
- **Low Coupling:** Ketergantungan antar modul diminimalkan melalui kontrak REST API dan lapisan layanan yang jelas.
- **KISS (Keep It Simple, Stupid):** Rancangan dibuat sederhana sesuai kebutuhan proyek, tanpa menambah kompleksitas atau fitur di luar ruang lingkup.
- **Maintainability:** Struktur modular dan konvensi yang jelas memudahkan pemeliharaan serta pengembangan lanjutan.
- **Data Integrity:** Konsistensi kuota dan atomisitas penetapan pembimbing dijaga melalui validasi backend dan transaksi MariaDB (InnoDB).

## 12. Keputusan Teknis yang Perlu Dikonfirmasi
Beberapa hal berikut belum ditetapkan dan perlu dikonfirmasi sebelum/selama implementasi:

1. Mekanisme autentikasi spesifik (misalnya JWT, session-based, atau lainnya).
2. Algoritma hash kata sandi yang digunakan.
3. Alat migrasi database (misalnya Alembic atau lainnya).
4. Strategi ORM/akses data di backend (misalnya SQLAlchemy/SQLModel) dan pola repository detail.
5. Tingkat isolasi transaksi MariaDB/InnoDB yang dipilih untuk operasi penetapan pembimbing (mekanisme row-level locking `SELECT ... FOR UPDATE` dan urutan penguncian konsisten sudah ditetapkan sebagai kebutuhan arsitektur).
6. Representasi kuota terpakai (kolom counter, perhitungan dari data penetapan, atau kombinasi) dengan tetap menjaga konsistensi.
7. Aturan jumlah pengajuan aktif per mahasiswa dan apakah penetapan pembimbing dapat direvisi.
8. Kebutuhan audit trail (siapa Kaprodi yang menetapkan pembimbing dan kapan).
9. Detail format respons error REST API dan konvensi kode status.
10. Detail cakupan "dashboard dan laporan" agar tetap sesuai ruang lingkup.