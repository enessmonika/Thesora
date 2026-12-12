# RULES.md — Pedoman Wajib Pengembangan Thesora

Dokumen ini adalah pedoman wajib selama pengembangan aplikasi Thesora. Seluruh AI coding agent, termasuk OpenCode, wajib mengikuti aturan ini.

**Sumber acuan utama:**
- `REQUIREMENTS.md` — acuan kebutuhan dan ruang lingkup.
- `ARCHITECTURE.md` — acuan arsitektur dan teknologi.

## 1. Kepatuhan terhadap Dokumen
- `REQUIREMENTS.md` menjadi acuan kebutuhan dan ruang lingkup proyek.
- `ARCHITECTURE.md` menjadi acuan arsitektur dan teknologi.
- Jangan mengubah keputusan yang sudah ditetapkan tanpa persetujuan pengguna.
- Jika terdapat konflik antar dokumen, laporkan terlebih dahulu dan minta klarifikasi sebelum melanjutkan.
- Jangan menambah fitur, alur, atau keputusan teknis di luar ruang lingkup yang telah disepakati.

## 2. Teknologi Wajib
- **Frontend:** React.js.
- **Backend:** FastAPI menggunakan Python.
- **Database:** MariaDB.
- **Lingkungan database lokal:** XAMPP (digunakan untuk menjalankan layanan MariaDB; XAMPP bukan DBMS).
- **Storage engine:** InnoDB.
- **Komunikasi:** REST API.
- **Arsitektur:** Three-Tier Architecture.
- Jangan mengganti FastAPI dengan PHP atau Laravel.
- Jangan mengganti MariaDB dengan PostgreSQL atau DBMS lain.
- Jangan mengubah teknologi utama tanpa persetujuan pengguna.

## 3. Aturan Pengguna dan Hak Akses
- Hanya ada dua pengguna aplikasi: **Mahasiswa** dan **Kaprodi**.
- **Dosen tidak memiliki akun login** dan bukan pengguna aplikasi.
- Mahasiswa mengajukan judul tugas akhir beserta informasi penelitian; mahasiswa memilih P1/P2 hanya setelah judul `diterima`, lalu Kaprodi meninjau.
- Mahasiswa hanya dapat memilih dosen pembimbing setelah pengajuan judul berstatus `diterima`.
- Kaprodi mengelola data dosen dan meninjau pilihan P1/P2 mahasiswa; penetapan final dibuat hanya setelah persetujuan Kaprodi.
- Data dosen dikelola oleh Kaprodi.
- Setiap endpoint/API yang dilindungi wajib menerapkan autentikasi dan otorisasi berdasarkan peran.
- Akses data harus dibatasi sesuai hak pengguna.

## 4. Aturan Bisnis dan Kuota
- Setiap mahasiswa yang ditetapkan pembimbingnya memiliki **Pembimbing 1** dan **Pembimbing 2**.
- Setiap dosen mempunyai kuota bimbingan masing-masing.
- Pembaruan kuota **Pembimbing 1** dan **Pembimbing 2** harus dilakukan di dalam transaksi **MariaDB/InnoDB** yang sama dengan penyimpanan penetapan, sebelum **COMMIT**. Kuota hanya dianggap terpakai setelah penetapan berhasil disimpan.
- Kedua pembimbing harus ditetapkan secara **atomik**.
- Gunakan transaksi **MariaDB/InnoDB** untuk proses penetapan pembimbing.
- Gunakan **row-level locking** seperti `SELECT ... FOR UPDATE` sesuai kebutuhan untuk mencegah konflik proses bersamaan.
- Terapkan urutan penguncian data dosen yang konsisten untuk mengurangi deadlock.
- Jika salah satu kuota tidak tersedia, seluruh transaksi harus **ROLLBACK**.
- Jangan pernah menyimpan penetapan sebagian.
- Jangan pernah mengizinkan kuota melebihi batas.
- Seluruh proses bisnis kritis harus divalidasi di **backend**; jangan mengandalkan validasi frontend untuk mengamankan kuota atau aturan bisnis kritis.

## 5. Standar Pengembangan Kode
- Gunakan struktur modular dan pemisahan tanggung jawab.
- Pisahkan komponen frontend, API/endpoint, layanan bisnis, dan akses database.
- Hindari duplikasi kode yang tidak diperlukan.
- Gunakan penamaan variabel, fungsi, class, dan file yang konsisten.
- Gunakan penanganan error yang jelas dan aman.
- Jangan membuat fitur di luar ruang lingkup tanpa persetujuan.
- Jangan menambahkan dependensi tanpa alasan yang jelas.
- Jaga kode tetap sederhana, mudah dipahami, dan mudah dipelihara.

## 6. Keamanan
- Terapkan autentikasi dan otorisasi berdasarkan peran (Mahasiswa dan Kaprodi).
- Validasi semua input di backend.
- Jangan menyimpan password dalam bentuk teks asli; gunakan hash yang aman.
- Gunakan environment variables untuk konfigurasi rahasia.
- Jangan memasukkan password database atau secret ke Git.
- Batasi akses data sesuai hak pengguna.
- Jangan menampilkan informasi sensitif dalam pesan error (misalnya kredensial, secret, atau detail internal yang tidak perlu).

## 7. Standar Antarmuka
- Seluruh teks antarmuka pengguna menggunakan **Bahasa Indonesia**.
- Desain harus responsif dan mudah digunakan.
- Tampilan Mahasiswa dan Kaprodi harus sesuai hak akses masing-masing.
- Jangan menampilkan menu dosen sebagai pengguna aplikasi.
- Pastikan tombol, formulir, dan elemen interaktif memiliki fungsi nyata.
- Berikan pesan keberhasilan, kegagalan, dan status proses yang jelas.

## 8. Pengujian Wajib
Lakukan pengujian untuk:
- Login Mahasiswa.
- Login Kaprodi.
- Pembatasan hak akses berdasarkan peran.
- Pengajuan tugas akhir oleh Mahasiswa.
- Pengelolaan data dosen oleh Kaprodi.
- Penetapan dua pembimbing (Pembimbing 1 dan Pembimbing 2).
- Kondisi kuota tersedia.
- Kondisi kuota salah satu dosen habis.
- Rollback ketika salah satu kuota tidak tersedia (tidak ada penyimpanan sebagian, tidak ada perubahan kuota).
- Dua atau lebih permintaan penetapan secara bersamaan.
- Pencegahan kelebihan kuota.
- Integritas data setelah transaksi berhasil maupun gagal.

Jangan menyatakan fitur selesai jika pengujian yang relevan belum dilakukan.

## 9. Alur Kerja OpenCode
Wajib mengikuti tahapan:
1. **Plan**: Pahami kebutuhan dan rencanakan perubahan.
2. **Execute**: Kerjakan hanya tugas yang disetujui.
3. **Verify**: Jalankan pemeriksaan dan pengujian yang relevan.
4. **Report**: Laporkan file yang diubah, hasil, dan kendala.
5. **Human Evaluation**: Tunggu evaluasi dan persetujuan pengguna.

Ketentuan tambahan:
- Jangan langsung mengerjakan perubahan besar tanpa rencana.
- Jangan menganggap pekerjaan berhasil jika belum diverifikasi.
- Jangan mengubah file yang tidak termasuk dalam tugas.

## 10. Batasan
- Jangan mengubah teknologi utama.
- Jangan mengubah aturan bisnis yang telah disepakati.
- Jangan menghapus dokumentasi penting.
- Jangan membuat data nyata mahasiswa atau dosen untuk demonstrasi.
- Gunakan data simulasi untuk demonstrasi Tugas 5.
- Jangan mengubah `REQUIREMENTS.md` atau `ARCHITECTURE.md` kecuali diminta secara eksplisit oleh pengguna.