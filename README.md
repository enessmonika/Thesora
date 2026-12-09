# Thesora

## 1. Identitas Proyek

- **Nama:** Thesora
- **Deskripsi:** Sistem Pengelolaan Tugas Akhir dan Bimbingan Akademik.
- **Tujuan:** Menyediakan aplikasi berbasis web untuk mengelola pengajuan tugas akhir serta penetapan dua dosen pembimbing secara teratur, terdokumentasi, dan aman terhadap konflik kuota.
- **Fungsi utama aplikasi:**
  - Memfasilitasi Mahasiswa mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan.
  - Memfasilitasi Kaprodi meninjau pengajuan, mengelola data dosen, dan menetapkan Pembimbing 1 serta Pembimbing 2.
  - Menjaga konsistensi kuota dosen, termasuk pada kondisi proses bersamaan.
- **Target pengguna:** Mahasiswa dan Kaprodi.
- **Status proyek:** Dalam tahap pengembangan.

> Catatan: Dosen bukan pengguna aplikasi dan tidak memiliki akun login. Data dosen dikelola oleh Kaprodi.

## 2. Fitur Utama

- **Login Mahasiswa dan Kaprodi:** Akses sistem berdasarkan peran pengguna.
- **Pengajuan judul tugas akhir:** Mahasiswa mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan (tidak memilih dosen pembimbing).
- **Pengelolaan data dosen oleh Kaprodi:** Kaprodi menambah, mengubah, dan mengelola data dosen.
- **Pengelolaan kuota dosen:** Kaprodi mengatur dan memantau kuota bimbingan masing-masing dosen.
- **Penetapan Pembimbing 1 dan Pembimbing 2 oleh Kaprodi:** Kaprodi menetapkan dua dosen pembimbing untuk setiap mahasiswa.
- **Pemantauan status pengajuan:** Mahasiswa dapat melihat status pengajuan dan hasil penetapan pembimbing.
- **Dashboard sesuai hak akses:** Tampilan ringkasan informasi disesuaikan untuk Mahasiswa dan Kaprodi.

## 3. Teknologi

| Teknologi | Peran/Fungsi |
|---|---|
| **React.js** | Library frontend/presentation layer untuk membangun antarmuka pengguna Mahasiswa dan Kaprodi. |
| **Vite** | Build tool frontend untuk proyek React.js Thesora (pengembangan lokal, bundling, dan konfigurasi environment frontend). |
| **Python** | Bahasa pemrograman backend untuk implementasi logika aplikasi. |
| **FastAPI** | Framework backend untuk menyediakan REST API, autentikasi/otorisasi, validasi, aturan bisnis, dan transaksi. |
| **MariaDB** | DBMS untuk menyimpan dan mengelola data Thesora (pengguna, mahasiswa, dosen, pengajuan, penetapan, kuota). |
| **XAMPP** | Lingkungan lokal untuk menjalankan layanan MariaDB selama pengembangan; XAMPP bukan DBMS. Pada XAMPP Control Panel, layanan database dapat tampil dengan label **MySQL**, tetapi DBMS yang digunakan proyek Thesora adalah **MariaDB** yang disertakan dalam XAMPP. |
| **InnoDB** | Storage engine MariaDB untuk tabel yang membutuhkan dukungan transaksi dan integritas data. |
| **REST API** | Mekanisme komunikasi antara frontend React.js dan backend FastAPI. |

> Teknologi utama proyek ini sudah ditetapkan. Jangan mencantumkan/mengganti dengan Laravel, PHP sebagai backend, atau PostgreSQL sebagai database proyek.

## 4. Arsitektur Sistem

Thesora menggunakan **Three-Tier Architecture**:

- **Presentation Layer (React.js):** Menampilkan antarmuka Mahasiswa dan Kaprodi, mengirim permintaan ke backend, dan menampilkan respons.
- **Application Layer (FastAPI):** Menangani autentikasi, otorisasi, validasi data, aturan bisnis, pengelolaan pengajuan, penetapan Pembimbing 1 & 2, dan pengelolaan kuota.
- **Data Layer (MariaDB/InnoDB):** Menyimpan data aplikasi dan menjaga integritas/konsistensi melalui relasi, constraint, dan transaksi database.

```mermaid
flowchart LR
    subgraph PL["Presentation Layer"]
        FE["React.js\nAntarmuka Mahasiswa & Kaprodi"]
    end

    subgraph AL["Application Layer"]
        BE["FastAPI (Python)\nREST API, Auth, Validasi,\nAturan Bisnis, Transaksi"]
    end

    subgraph DL["Data Layer"]
        DB["MariaDB (InnoDB)\nData Pengguna, Dosen,\nPengajuan, Penetapan, Kuota"]
    end

    FE <-->|HTTP/REST API| BE
    BE <-->|Query/Transaksi| DB
```

## 5. Struktur Direktori

Struktur berikut adalah **rencana/rekomendasi** berdasarkan `ARCHITECTURE.md`. Direktori/file yang belum dibuat **belum tersedia** sampai diimplementasikan.

```text
Thesora/
├── ARCHITECTURE.md
├── REQUIREMENTS.md
├── RULES.md
├── TASKS.md
├── README.md
├── frontend/                  # Rencana: React.js + Vite (Presentation Layer)
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── routes/
│   │   ├── services/          # Pemanggilan REST API
│   │   ├── hooks/
│   │   ├── contexts/
│   │   └── utils/
│   ├── package.json
│   └── .env.example
├── backend/                   # Rencana: FastAPI (Application Layer)
│   ├── app/
│   │   ├── main.py
│   │   ├── core/
│   │   ├── api/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── repositories/
│   │   └── utils/
│   ├── tests/
│   ├── requirements.txt       # atau pyproject.toml (perlu dikonfirmasi)
│   └── .env.example
├── database/                  # Rencana: aset database
│   ├── migrations/
│   ├── seeds/
│   └── scripts/
└── tests/                     # Rencana: pengujian lintas komponen (jika diperlukan)
```

## 6. Persyaratan Lingkungan

Perangkat lunak yang diperlukan/direkomendasikan untuk pengembangan:

- **Visual Studio Code** — editor kode.
- **Python** — runtime backend FastAPI.
- **Node.js dan npm** — runtime dan package manager untuk frontend React.js (Vite).
- **XAMPP dengan MariaDB** — lingkungan lokal untuk menjalankan layanan MariaDB.
- **OpenCode** — AI coding agent untuk membantu alur pengembangan sesuai aturan proyek.
- **Git** (opsional, direkomendasikan) — untuk version control.

> Nomor versi spesifik belum ditetapkan dalam dokumen proyek. Gunakan versi stabil yang kompatibel dengan React.js, FastAPI, dan MariaDB/InnoDB, lalu dokumentasikan versi aktual saat implementasi.

## 7. Persiapan Instalasi

Panduan berikut bersifat konseptual dan perlu disesuaikan dengan implementasi aktual. Jangan menyimpan kredensial/secret sungguhan di repositori.

### 7.1 Menyiapkan Database MariaDB (XAMPP)

1. Jalankan XAMPP Control Panel.
2. Aktifkan layanan database yang tampil dengan label **MySQL** pada XAMPP Control Panel. Layanan tersebut digunakan untuk menjalankan **MariaDB** yang disertakan dalam XAMPP; **MariaDB** adalah DBMS yang digunakan proyek Thesora, sedangkan XAMPP bukan DBMS.
3. Buat database untuk proyek (contoh nama sesuai rencana: `thesora_db`).
4. Pastikan tabel yang membutuhkan transaksi menggunakan storage engine **InnoDB**.

### 7.2 Menyiapkan Backend FastAPI (Python)

```bash
# Dari root proyek (sesuaikan jika struktur sudah dibuat)
cd backend

# Buat virtual environment
python -m venv .venv

# Aktifkan virtual environment (Windows PowerShell)
.\.venv\Scripts\Activate.ps1

# Aktifkan virtual environment (Windows CMD)
# .venv\Scripts\activate.bat

# Pasang dependensi (sesuaikan dengan file dependensi aktual)
pip install -r requirements.txt
```

> Jika proyek menggunakan `pyproject.toml` atau tool lain, sesuaikan perintah instalasi.

### 7.3 Menyiapkan Frontend React.js (Vite)

> Bagian ini adalah panduan persiapan. Jalankan perintah berikut hanya jika struktur/direktori `frontend/` dan konfigurasi proyek sudah dibuat.

```bash
# Dari root proyek (sesuaikan jika struktur sudah dibuat)
cd frontend

# Pasang dependensi
npm install
```

Jika proyek frontend belum diinisialisasi, penentuan struktur awal React.js + Vite harus mengikuti kebutuhan `ARCHITECTURE.md` dan disepakati sebelum implementasi.

### 7.4 Menyiapkan Konfigurasi Environment

Buat file environment dari contoh (jangan commit nilai rahasia):

```bash
# Contoh (sesuaikan lokasi file aktual)
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
```

Contoh placeholder konfigurasi (gunakan nilai lokal Anda sendiri):

```env
# Backend (.env)
APP_ENV=development
APP_SECRET=<ISI_SECRET_ANDA>
DB_HOST=localhost
DB_PORT=3306
DB_NAME=thesora_db
DB_USER=<ISI_USER_DB>
DB_PASSWORD=<ISI_PASSWORD_DB>
```

```env
# Frontend (.env)
VITE_API_BASE_URL=http://localhost:8000
```

> Nama variabel environment di atas adalah contoh placeholder dan dapat berubah sesuai implementasi aktual.

## 8. Cara Menjalankan Aplikasi

Pastikan konfigurasi environment dan dependensi sudah disiapkan. Perintah berikut adalah contoh umum dan perlu disesuaikan dengan implementasi aktual.

### 8.1 Menjalankan MariaDB melalui XAMPP

1. Buka XAMPP Control Panel.
2. Klik **Start** pada modul yang berlabel **MySQL**. Modul ini menjalankan layanan **MariaDB** yang disertakan dalam XAMPP (XAMPP bukan DBMS).
3. Pastikan database `thesora_db` (atau nama yang disepakati) sudah tersedia.

### 8.2 Menjalankan Backend FastAPI

```bash
cd backend
.\.venv\Scripts\Activate.ps1

# Contoh menjalankan server FastAPI (sesuaikan modul app aktual)
uvicorn app.main:app --reload
```

Backend umumnya dapat diakses di `http://localhost:8000` (sesuaikan jika konfigurasi berbeda).

### 8.3 Menjalankan Frontend React.js (Vite)

> Jalankan perintah berikut hanya jika frontend sudah tersedia dan dependensi telah terpasang.

```bash
cd frontend
npm run dev
```

Frontend Vite umumnya dapat diakses di URL yang ditampilkan oleh dev server (misalnya `http://localhost:5173`, atau port lain sesuai konfigurasi aktual).

## 9. Dokumentasi API

Setelah backend FastAPI dijalankan, dokumentasi API interaktif dapat diakses melalui:

- **Swagger UI:** `http://localhost:8000/docs`
- **ReDoc (jika tersedia):** `http://localhost:8000/redoc`

> URL dapat berbeda tergantung konfigurasi host/port. Endpoint aktual, skema request/response, dan mekanisme autentikasi API harus mengikuti implementasi yang selaras dengan `REQUIREMENTS.md` dan `ARCHITECTURE.md`.

## 10. Pengujian

Pengujian wajib harus mencakup skenario utama berikut (mengacu pada `RULES.md`):

- Login Mahasiswa dan Kaprodi.
- Pembatasan hak akses berdasarkan peran.
- Pengajuan tugas akhir oleh Mahasiswa.
- Pengelolaan data dosen oleh Kaprodi.
- Penetapan Pembimbing 1 dan Pembimbing 2.
- Kondisi kuota tersedia dan kuota salah satu dosen habis.
- Rollback ketika salah satu kuota tidak tersedia (tanpa penyimpanan sebagian).
- Dua atau lebih permintaan penetapan secara bersamaan (pencegahan over-quota).
- Integritas data setelah transaksi berhasil maupun gagal.

Perintah pengujian akan ditentukan sesuai struktur dan tooling implementasi aktual.

## 11. Dokumentasi Terkait

- [`REQUIREMENTS.md`](./REQUIREMENTS.md) — kebutuhan, ruang lingkup, aturan bisnis, dan kriteria penerimaan.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — arsitektur sistem, modul, rancangan database konseptual, dan strategi konkurensi.
- [`RULES.md`](./RULES.md) — pedoman wajib pengembangan, keamanan, pengujian, dan alur kerja.
- [`TASKS.md`](./TASKS.md) — roadmap dan checklist tahapan pengembangan.

## 12. Catatan Penting

- Proyek masih dalam tahap pengembangan; sebagian struktur direktori dan perintah di README ini adalah rencana/panduan awal.
- Gunakan **data simulasi** untuk demonstrasi Tugas 5; jangan menggunakan data nyata mahasiswa atau dosen.
- Seluruh proses bisnis kritis (terutama validasi kuota dan penetapan pembimbing) harus ditegakkan di backend.
- Penetapan Pembimbing 1 dan Pembimbing 2 harus atomik: berhasil bersama atau rollback seluruhnya jika salah satu kuota tidak tersedia.