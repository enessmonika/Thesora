# Dokumen Kebutuhan Proyek — Thesora

## 1) Gambaran Umum Proyek
Thesora adalah aplikasi berbasis web yang digunakan untuk mengelola pengajuan tugas akhir dan kuota dosen pembimbing. Mahasiswa mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan, kemudian Kaprodi meninjau pengajuan dan menetapkan dua dosen pembimbing untuk setiap mahasiswa.

Target aplikasi adalah siap dikembangkan untuk penggunaan nyata. Namun, demonstrasi pada Tugas 5 menggunakan data simulasi.

## 2) Tujuan Aplikasi
- Membantu proses pengajuan tugas akhir secara terpusat melalui aplikasi web.
- Membantu Kaprodi dalam meninjau pengajuan dan menetapkan dosen pembimbing secara teratur.
- Membantu pengelolaan data dosen pembimbing dan kuota bimbingannya.
- Mengurangi risiko pengelolaan manual yang rawan kesalahan, terutama terkait penetapan pembimbing dan kuota dosen.

## 3) Teknologi yang Digunakan
- **Frontend:** React.js.
- **Backend:** FastAPI (Python).
- **Database/DBMS:** MariaDB, digunakan untuk menyimpan dan mengelola data Thesora.
- **Lingkungan lokal database:** XAMPP digunakan sebagai lingkungan lokal untuk menjalankan layanan MariaDB.
- Komunikasi antara frontend dan backend menggunakan **REST API**.
- FastAPI menangani autentikasi, hak akses, validasi data, proses pengajuan, penetapan dosen pembimbing, dan pengelolaan kuota pembimbing.
- Seluruh proses bisnis dan validasi penting dilakukan di backend.
- Mekanisme transaksi database pada MariaDB harus menjamin kuota tidak terlampaui dan penetapan tidak tersimpan sebagian ketika terjadi proses bersamaan.

Catatan: Dokumen ini tidak menetapkan keputusan teknis lain (misalnya rancangan basis data spesifik atau detail infrastruktur selain yang telah disebutkan) yang belum ditentukan.

## 4) Pengguna dan Hak Akses
Pengguna aplikasi hanya dua jenis:

1. **Mahasiswa**
- Memiliki akun login.
- Dapat mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan.
- Dapat melihat informasi yang berkaitan dengan pengajuannya, termasuk status pengajuan dan dosen pembimbing yang ditetapkan (jika sudah ditetapkan).

2. **Kaprodi**
- Memiliki akun login.
- Mengelola data dosen (termasuk data kuota bimbingan) di dalam sistem.
- Meninjau pengajuan tugas akhir dari mahasiswa.
- Menyetujui pilihan dua dosen pembimbing dari mahasiswa untuk setiap pengajuan yang lolos peninjauan.

Catatan penting:
- **Dosen bukan pengguna aplikasi** dan **tidak memiliki akun login**.
- Data dosen, termasuk data kedua dosen pembimbing yang ditetapkan, dikelola oleh Kaprodi.

## 5) Fitur Utama Mahasiswa
Fitur utama yang tersedia bagi Mahasiswa:
- Login ke aplikasi.
- Mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan.
- Melihat status pengajuan (misalnya: menunggu peninjauan, ditetapkan, atau status lain yang ditetapkan sistem).
- Melihat informasi dosen pembimbing yang ditetapkan oleh Kaprodi, yaitu **Pembimbing 1** dan **Pembimbing 2**, setelah penetapan dilakukan.

## 6) Fitur Utama Kaprodi
Fitur utama yang tersedia bagi Kaprodi:
- Login ke aplikasi.
- Mengelola data dosen, meliputi:
  - Menambah data dosen.
  - Mengubah data dosen.
  - Menonaktifkan/menghapus data dosen sesuai kebijakan yang diterapkan (jika tersedia di sistem), dengan tetap memperhatikan dampaknya terhadap pengajuan/penetapan yang ada.
- Mengatur kuota bimbingan masing-masing dosen.
- Melihat daftar pengajuan tugas akhir dari mahasiswa.
- Meninjau detail pengajuan mahasiswa (judul tugas akhir dan informasi penelitian yang diperlukan).
- Menyetujui pilihan **Pembimbing 1** dan **Pembimbing 2** mahasiswa atau mengembalikannya untuk perbaikan; Kaprodi tidak mengganti pilihan secara diam-diam.
- Memantau kuota dosen (kuota maksimal, terpakai, dan sisa) berdasarkan penetapan pembimbing yang berhasil disimpan.

## 7) Aturan Bisnis
- Pengguna aplikasi hanya Mahasiswa dan Kaprodi.
- Dosen tidak memiliki akun dan tidak login ke aplikasi.
- Mahasiswa tidak dapat memilih dosen pembimbing sebelum judul berstatus `diterima`.
- Setelah judul diterima, mahasiswa memilih **Pembimbing 1** dan **Pembimbing 2**; kedua dosen wajib berbeda, aktif, memiliki kuota, dan memiliki sisa kuota.
- Pengiriman pilihan membuat `SupervisorSelectionRequest` berstatus `menunggu_peninjauan` dan reservasi kuota; belum membuat penugasan final.
- Kaprodi memeriksa pilihan mahasiswa, lalu menyetujui (`disetujui`) atau mengembalikan (`perlu_perbaikan`, alasan wajib).
- Saat disetujui, sistem membuat `SupervisorAssignment`, mengonversi reservasi menjadi kuota terpakai, dan mengubah judul menjadi `ditetapkan`.
- Setiap mahasiswa memiliki **Pembimbing 1** dan **Pembimbing 2**.
- Data kedua dosen pembimbing dikelola oleh Kaprodi.
- Setiap dosen memiliki **kuota bimbingan masing-masing**.
- Penetapan dua dosen pembimbing harus memeriksa ketersediaan kuota **kedua** dosen sebelum disimpan.
- Kuota masing-masing dosen **hanya bertambah setelah penetapan berhasil disimpan**.
- Proses penetapan harus aman terhadap proses bersamaan menggunakan transaksi database.
- Jika salah satu pembimbing tidak memiliki kuota yang tersedia, penetapan kedua pembimbing **tidak boleh disimpan sebagian**. Transaksi harus dibatalkan.
- Sistem harus mencegah terjadinya kelebihan kuota.

### Aturan khusus penetapan pembimbing dan pencegahan kelebihan kuota (wajib)
Sistem harus menjamin integritas kuota saat penetapan pembimbing, termasuk ketika terjadi proses bersamaan.

**Ketentuan wajib:**
- Pemeriksaan kuota Pembimbing 1 dan Pembimbing 2 dilakukan sebagai bagian dari proses penetapan yang aman.
- Jika kedua kuota tersedia dan penetapan berhasil disimpan, kuota terpakai masing-masing dosen bertambah sesuai penetapan tersebut.
- Jika salah satu dosen tidak memiliki kuota tersedia, seluruh penetapan dibatalkan (tidak ada perubahan kuota dan tidak ada penetapan tersimpan sebagian).
- Pada kondisi bersamaan, transaksi database harus memastikan tidak ada kuota yang terlampaui.

**Contoh kasus:**
- Dosen A memiliki kuota maksimal **5** dan sudah membimbing **4** mahasiswa (sisa 1).
- Kaprodi menetapkan Dosen A sebagai Pembimbing 1 untuk Mahasiswa X, sementara pada waktu bersamaan proses lain juga mencoba menetapkan Dosen A untuk mahasiswa lain.
- Hasil yang benar: **hanya 1** penetapan yang boleh berhasil menggunakan sisa kuota Dosen A; proses lainnya tidak boleh melampaui kuota dan harus dibatalkan/gagal sesuai ketentuan sistem.
- Jika dalam satu penetapan Dosen A memiliki kuota tetapi Dosen B tidak memiliki kuota, maka penetapan **Pembimbing 1 dan Pembimbing 2** untuk mahasiswa tersebut **tidak disimpan**, dan kuota Dosen A tidak bertambah.

## 8) Persyaratan Fungsional
- Sistem menyediakan login untuk Mahasiswa dan Kaprodi.
- Sistem memungkinkan Mahasiswa mengajukan judul tugas akhir beserta informasi penelitian yang diperlukan.
- Sistem menyimpan data pengajuan (identitas mahasiswa pengaju, judul tugas akhir, informasi penelitian yang diperlukan, waktu/status pengajuan, dan informasi terkait lainnya yang diperlukan).
- Sistem menampilkan status pengajuan kepada Mahasiswa.
- Sistem menampilkan informasi Pembimbing 1 dan Pembimbing 2 kepada Mahasiswa setelah penetapan berhasil disimpan.
- Sistem memungkinkan Kaprodi menambah, mengubah, dan mengelola data dosen serta kuota bimbingan masing-masing dosen.
- Sistem memungkinkan Kaprodi melihat daftar dan detail pengajuan mahasiswa.
- Sistem memungkinkan Kaprodi menetapkan Pembimbing 1 dan Pembimbing 2 untuk setiap mahasiswa.
- Sistem memeriksa ketersediaan kuota kedua dosen sebelum penetapan disimpan.
- Sistem menyimpan penetapan kedua pembimbing secara atomik: jika salah satu kuota tidak tersedia, transaksi dibatalkan dan tidak ada data penetapan/kuota yang tersimpan sebagian.
- Sistem hanya menambah kuota terpakai masing-masing dosen setelah penetapan berhasil disimpan.
- Sistem menerapkan transaksi database yang aman terhadap proses bersamaan untuk mencegah kelebihan kuota.
- Sistem menampilkan informasi kuota dosen (maksimal, terpakai, dan/atau sisa) kepada Kaprodi sesuai data yang ada.

## 9) Persyaratan Nonfungsional
- **Kegunaan:** Antarmuka mudah dipahami untuk Mahasiswa dan Kaprodi dalam melakukan tugas utama mereka.
- **Keandalan:** Data pengajuan, penetapan pembimbing, dan kuota harus konsisten, terutama saat terjadi proses bersamaan.
- **Integritas data:** Penetapan Pembimbing 1 dan Pembimbing 2 harus bersifat atomik; tidak boleh ada penyimpanan sebagian.
- **Performa:** Proses pengajuan dan penetapan pembimbing dapat dilakukan tanpa hambatan berarti pada penggunaan normal (detail batasan performa tidak ditentukan lebih lanjut pada dokumen ini).
- **Keamanan (tingkat dasar):** Akses fitur dibatasi sesuai peran (Mahasiswa atau Kaprodi). Informasi akun dikelola dengan dasar yang wajar untuk aplikasi web (detail teknis belum ditentukan).
- **Ketersediaan data:** Data dosen, kuota, pengajuan, dan penetapan pembimbing tersimpan dan dapat diakses sesuai hak peran.
- **Kemudahan penggunaan demonstrasi:** Data simulasi dapat digunakan untuk keperluan demonstrasi Tugas 5 tanpa mengubah ruang lingkup fungsional yang didefinisikan.

## 10) Batasan Proyek
- Pengguna aplikasi hanya **Mahasiswa** dan **Kaprodi**.
- **Dosen tidak memiliki akun login** dan tidak menggunakan aplikasi secara langsung.
- Mahasiswa memilih P1/P2 hanya setelah judul diterima; Kaprodi meninjau pilihan sebelum penetapan final.
- Penetapan dosen pembimbing dilakukan oleh Kaprodi.
- Aplikasi berbasis web.
- **Frontend menggunakan React.js**.
- **Backend menggunakan FastAPI (Python)** dan menyediakan REST API; FastAPI tidak diganti dengan framework backend lain.
- **Database menggunakan MariaDB** sebagai DBMS untuk menyimpan dan mengelola data Thesora.
- **XAMPP** digunakan sebagai lingkungan lokal untuk menjalankan layanan MariaDB.
- Target siap untuk penggunaan nyata, tetapi demonstrasi Tugas 5 menggunakan **data simulasi**.
- Dokumen ini tidak menentukan keputusan teknis lain yang belum ditentukan (misalnya rancangan basis data spesifik atau detail infrastruktur selain yang telah disebutkan secara eksplisit).
- Fitur di luar ruang lingkup yang disebutkan dalam dokumen ini tidak termasuk dalam pengerjaan.

## 11) Kriteria Penerimaan
- Dokumen kebutuhan ini tersedia dalam file `REQUIREMENTS.md` dan disusun dalam format Markdown yang rapi.
- Ruang lingkup pengguna (Mahasiswa dan Kaprodi), ketidakberadaan akun dosen, serta pengelolaan data dosen oleh Kaprodi tercantum dengan jelas.
- Tercantum jelas bahwa Mahasiswa memilih dosen hanya setelah judul diterima; Kaprodi meninjau dan menyetujui pilihan.
- Tercantum jelas bahwa Kaprodi menyetujui pilihan **Pembimbing 1** dan **Pembimbing 2** mahasiswa, bukan menggantinya secara diam-diam.
- Teknologi yang digunakan (React.js sebagai frontend, FastAPI/Python sebagai backend, REST API, MariaDB sebagai DBMS, XAMPP sebagai lingkungan lokal layanan MariaDB, tanggung jawab backend, dan jaminan transaksi database) tercantum dengan jelas.
- Aturan bisnis mencakup: pemeriksaan kuota kedua dosen, kuota bertambah hanya setelah penetapan berhasil disimpan, keamanan terhadap proses bersamaan, dan pembatalan transaksi tanpa penyimpanan sebagian jika salah satu kuota tidak tersedia.
- Persyaratan fungsional dan nonfungsional, batasan proyek, serta kriteria penerimaan terdokumentasi.
- Tidak ada penambahan fitur di luar ruang lingkup yang disebutkan dalam dokumen ini.