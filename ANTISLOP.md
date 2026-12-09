# ANTISLOP.md
# Standar Anti-Slop dan Kualitas Rekayasa Perangkat Lunak Thesora

**Proyek:** Thesora — Thesis Supervision & Management Platform  
**Status:** Pedoman wajib pengembangan  
**Bahasa:** Indonesia  
**Cakupan:** UI/UX, frontend, backend, API, database, keamanan, pengujian, dan pemeliharaan.

---

## 1. Tujuan

Dokumen ini menjadi standar wajib bagi pengembang dan AI Coding Agent ketika merencanakan, membangun, mengubah, mengaudit, atau memperbaiki Thesora.

Thesora adalah sistem pengelolaan proses skripsi di lingkungan perguruan tinggi. Kualitas sistem tidak diukur dari banyaknya kode atau menariknya tampilan saja, tetapi dari ketepatan proses akademik, integritas data, keamanan, kemudahan penggunaan, konsistensi arsitektur, dan kemampuan sistem untuk dipelihara.

Jangan menghasilkan implementasi yang hanya terlihat selesai. Setiap fitur harus benar-benar memiliki fungsi, mengikuti kebutuhan, dan dapat diverifikasi.

## 2. Dokumentasi Acuan

Sebelum mengerjakan tugas, baca dokumen proyek yang relevan:

1. `REQUIREMENTS.md` — kebutuhan dan ruang lingkup.
2. `RULES.md` — aturan dan keputusan proyek.
3. `ARCHITECTURE.md` — arsitektur dan batasan teknis.
4. `TASKS.md` — pekerjaan dan status pengembangan.
5. `ANTISLOP.md` — standar kualitas dan pemeriksaan.

Dokumen yang telah disetujui tidak boleh diubah sepihak. Jika terdapat konflik atau informasi yang belum jelas, jelaskan dan minta keputusan. Jangan menebak atau diam-diam memilih salah satu.

## 3. Identitas dan Aturan Bisnis Thesora

Thesora mendukung proses pengajuan judul skripsi, pemeriksaan pengajuan oleh kaprodi, penetapan Pembimbing 1 dan Pembimbing 2, pengelolaan kuota dosen, serta pemantauan status pengajuan.

Peran login hanya:
- mahasiswa
- kaprodi

Dosen merupakan entitas akademik dalam sistem, bukan pengguna yang memiliki akun login. Jangan menambahkan role login dosen tanpa persetujuan.

Aturan bisnis harus diterapkan di backend, bukan hanya di frontend. Penetapan pembimbing wajib memeriksa kuota dan menjaga konsistensi transaksi. Jika proses gagal, perubahan terkait harus dibatalkan dengan benar. Pertimbangkan kemungkinan dua proses penetapan berlangsung bersamaan.

Jangan menciptakan aturan akademik yang belum ditentukan. Identifikasi kekurangannya dan minta klarifikasi.

## 4. Alur Analisis Wajib

Setiap pekerjaan perbaikan atau perubahan harus dianalisis dengan urutan:

**MASALAH → PENYEBAB → DAMPAK → SOLUSI → VERIFIKASI**

### 4.1 Masalah

Jelaskan kondisi aktual yang tidak sesuai, lokasi masalah, cara masalah muncul, kondisi yang diharapkan, dan bukti yang tersedia. Hindari pernyataan umum seperti "sistem belum optimal".

### 4.2 Penyebab

Periksa kode, alur API, validasi, autentikasi, otorisasi, state, query, relasi database, konfigurasi, dokumentasi, dan aturan bisnis yang relevan. Jangan menyatakan dugaan sebagai fakta. Jika belum terbukti, tandai sebagai hipotesis.

### 4.3 Dampak

Jelaskan konsekuensi terhadap pengguna, data, keamanan, proses akademik, dan modul lain. Prioritaskan dampak berdasarkan tingkat risiko.

### 4.4 Solusi

Solusi harus mengatasi akar penyebab, sesuai arsitektur dan aturan proyek, memiliki ruang lingkup jelas, tidak merusak fitur lain, serta dapat diuji. Jangan langsung mengubah kode sebelum memahami penyebab dan dampaknya.

### 4.5 Verifikasi

Tentukan bukti yang diperlukan untuk memastikan solusi bekerja. Bedakan pemeriksaan kode, build, automated test, integrasi API, dan pengujian runtime.

Untuk fitur baru, jelaskan kebutuhan yang hendak diselesaikan, alasan kebutuhan tersebut, dampak terhadap alur pengguna, solusi yang direncanakan, dan kriteria penerimaannya.

Gunakan format:

| Tahap | Isi |
|---|---|
| Masalah | Kondisi aktual dan bukti |
| Penyebab | Akar penyebab atau hipotesis yang perlu diuji |
| Dampak | Konsekuensi dan tingkat risikonya |
| Solusi | Perubahan yang diusulkan atau diterapkan |
| Verifikasi | Pengujian dan bukti hasil |

## 5. Stack dan Batasan Arsitektur

Stack Thesora yang telah ditetapkan:

| Bagian | Teknologi |
|---|---|
| Frontend | React.js 19 |
| Build tool | Vite 8 |
| Bahasa frontend | JavaScript / JSX |
| Styling | Tailwind CSS 4 |
| Routing | React Router DOM 7 |
| HTTP client | Axios |
| Backend | FastAPI |
| Bahasa backend | Python |
| ORM | SQLAlchemy 2.x |
| Database | MariaDB 10.4.32 |
| Lingkungan database lokal | XAMPP |

Jangan mengganti teknologi, menaikkan versi utama, menambahkan framework, atau mengubah pola arsitektur tanpa persetujuan.

Jangan mengubah autentikasi, JWT, role, skema database, konfigurasi database, atau struktur penting tanpa analisis dampak dan persetujuan. Jangan melakukan operasi destruktif terhadap database atau mengubah konfigurasi layanan database tanpa instruksi eksplisit.

## 6. Standar UI/UX Thesora

Antarmuka harus terasa seperti produk akademik yang dirancang dengan sengaja: profesional, jelas, tenang, konsisten, dan mudah digunakan. Desain harus mendukung tugas mahasiswa dan kaprodi, bukan sekadar mengikuti tren visual.

Dashboard mahasiswa memprioritaskan identitas, status pengajuan, informasi proses, informasi pembimbing jika tersedia, dan tindakan yang relevan. Dashboard kaprodi memprioritaskan pengajuan yang membutuhkan tindakan, status pemeriksaan, informasi dosen, kuota, dan proses penetapan pembimbing.

Jangan menampilkan statistik yang tidak membantu pekerjaan pengguna atau tidak didukung data nyata.

### 6.1 Hindari desain generik tanpa tujuan

Jangan menggunakan secara otomatis:
- Gradient biru-ungu sebagai dekorasi utama.
- Glassmorphism pada hampir semua komponen.
- Shadow atau glow berlebihan.
- Semua elemen berbentuk kapsul.
- Grid kartu seragam untuk setiap bagian.
- Bento grid tanpa kebutuhan informasi.
- Animasi Fade Up, Floating, Bounce, dan Scale secara bersamaan.
- Ikon dekoratif yang tidak relevan.
- Ilustrasi generik yang tidak berhubungan dengan proses akademik.
- Badge seperti "AI Powered", "New", atau "Premium" tanpa fungsi nyata.
- Tata letak yang meniru produk lain tanpa permintaan.

Teknik tersebut tidak dilarang mutlak. Penggunaannya harus memiliki tujuan yang dapat dijelaskan dan tidak mengurangi kegunaan.

### 6.2 Hirarki, responsivitas, dan aksesibilitas

Setiap halaman harus memiliki fokus utama, hirarki informasi, tipografi terbaca, jarak konsisten, warna terukur, dan navigasi jelas. Jangan memaksakan satu pola layout untuk semua halaman.

Tidak boleh ada horizontal overflow, teks keluar kontainer, komponen bertabrakan, atau informasi penting hilang pada breakpoint tertentu. Tabel, formulir, navigasi, dan sidebar harus tetap dapat digunakan pada layar kecil. Target area sentuh minimum 44 × 44 piksel.

Gunakan HTML semantik, label input yang terlihat, accessible name untuk tombol ikon, alt gambar yang sesuai, navigasi keyboard, focus indicator yang terlihat, dan kontras WCAG AA (4,5:1 untuk teks normal; 3:1 untuk teks besar). Jangan menjadikan warna satu-satunya penanda status. Hormati prefers-reduced-motion.

Gunakan pedoman desain atau referensi yang telah disetujui. Jika arah desain belum jelas dan berpengaruh besar, ajukan satu pertanyaan penentu sebelum membangun. Jangan mengarang logo, foto, testimoni, statistik, atau identitas visual.

## 7. Standar Frontend

1. Pisahkan halaman, komponen, konteks, layanan API, routing, dan utilitas sesuai tanggung jawabnya.
2. Ikuti pola struktur yang sudah ada; jangan membuat abstraksi berlebihan.
3. Gunakan React Hooks sesuai aturan.
4. Hindari state ganda dan duplikasi kode yang tidak perlu.
5. Gunakan Axios melalui pola layanan API proyek.
6. Periksa kontrak endpoint sebelum mengintegrasikan API.
7. Pastikan nama field request dan response sesuai backend.
8. Tangani status HTTP dan kegagalan jaringan secara tepat.
9. Jangan menganggap penyimpanan berhasil sebelum menerima respons backend yang valid.
10. Jangan menggunakan data dummy sebagai pengganti integrasi nyata.
11. Jangan menghapus komponen yang masih digunakan bagian lain.

Halaman berbasis data harus menangani loading, empty, error, dan success state sesuai kebutuhan. Empty state harus menjelaskan kondisi dan tindakan yang tersedia, bukan menampilkan data rekaan.

## 8. Standar Backend dan API

1. Pisahkan routing, service/business logic, model, schema, dan konfigurasi sesuai arsitektur.
2. Validasi request dan response dengan schema yang sesuai.
3. Terapkan autentikasi dan otorisasi di backend.
4. Pastikan mahasiswa hanya mengakses data miliknya sendiri.
5. Pastikan kaprodi hanya menjalankan fungsi sesuai kewenangannya.
6. Gunakan HTTP status code yang tepat.
7. Tangani error secara terstruktur dan jangan membocorkan stack trace kepada pengguna.
8. Jangan menempatkan seluruh business logic di endpoint.
9. Jangan membuat endpoint dengan respons statis untuk menggantikan fitur yang seharusnya memakai database.
10. Pertahankan kontrak API atau jelaskan dampak dan minta persetujuan sebelum mengubahnya.

## 9. Database dan Integritas Data

1. Pertahankan skema, relasi, constraint, dan konvensi database yang telah disepakati.
2. Gunakan transaksi untuk operasi yang melibatkan beberapa perubahan yang harus konsisten.
3. Validasi data sebelum melakukan perubahan.
4. Pertimbangkan foreign key dan dampak penghapusan.
5. Hindari query yang tidak diperlukan.
6. Jangan menjalankan query destruktif, migrasi, pemulihan, atau perubahan konfigurasi tanpa persetujuan.
7. Jangan mengubah data produksi untuk kebutuhan pengujian.
8. Jangan membuat data fiktif seolah-olah data nyata.
9. Pastikan operasi kuota dan penetapan pembimbing aman terhadap kegagalan dan proses bersamaan.
10. Laporkan perubahan skema dan dampaknya sebelum implementasi.

## 10. Keamanan

1. Password harus disimpan dalam bentuk hash menggunakan mekanisme yang ditetapkan proyek.
2. Jangan mencatat atau menampilkan password, token, secret, maupun kredensial.
3. Simpan rahasia melalui environment variables.
4. Terapkan validasi input dan otorisasi di backend.
5. Jangan hanya mengandalkan proteksi route frontend.
6. Jangan mengirim data sensitif yang tidak diperlukan.
7. Jangan menonaktifkan kontrol keamanan untuk mempermudah pengujian.
8. Periksa dampak perubahan pada login, sesi, penggantian password, dan logout.
9. Jangan mengganti algoritma hashing, mekanisme JWT, atau masa berlaku token tanpa persetujuan.
10. Jangan menampilkan detail internal sistem melalui pesan error kepada pengguna umum.

## 11. Kualitas Kode dan Dependensi

- Gunakan nama variabel, fungsi, komponen, dan modul yang menjelaskan tanggung jawabnya.
- Satu fungsi sebaiknya memiliki satu tanggung jawab utama.
- Hindari fungsi terlalu panjang, duplikasi, dan abstraksi yang tidak dibutuhkan.
- Jangan menggunakan try-catch kosong.
- Jangan menyembunyikan error dengan nilai default yang menyesatkan.
- Hapus kode yang tidak digunakan hanya setelah memastikan tidak ada ketergantungan.
- Jangan meninggalkan implementasi sementara sebagai fitur final.
- Tambahkan dependensi hanya jika kebutuhan tidak dapat dipenuhi dengan kemampuan yang tersedia.
- Periksa kompatibilitas sebelum menambahkan atau memperbarui dependensi.
- Jangan melakukan refactor besar untuk tugas yang ruang lingkupnya kecil.

## 12. Aturan Anti-Slop R-01 sampai R-40

Aturan berikut diterapkan sesuai ruang lingkup pekerjaan.

### Hard Gate

- **R-02:** Hindari em dash dalam teks antarmuka dan konten yang dibuat, kecuali ada alasan editorial yang disetujui.
- **R-03:** Tidak ada horizontal overflow atau layout rusak pada perangkat yang didukung.
- **R-17:** Tidak ada statistik tanpa sumber data nyata.
- **R-18:** Tidak ada testimoni, nama, jabatan, atau foto pengguna fiktif.
- **R-23:** Jangan membuat aset identitas penting tanpa arahan; gunakan placeholder jelas jika belum tersedia.
- **R-24:** Tidak ada tautan navigasi menuju halaman atau bagian yang tidak tersedia.
- **R-25:** Kontras memenuhi WCAG AA.
- **R-26:** Tidak ada tombol, dropdown, atau formulir tanpa perilaku nyata.
- **R-27:** Sediakan loading, empty, dan error state untuk tampilan berbasis data.
- **R-28:** FAQ harus relevan dengan kebutuhan pengguna Thesora.
- **R-32:** UI dapat digunakan dengan keyboard dan memiliki focus state.
- **R-33:** Perubahan fitur ditulis pada source proyek, bukan melalui script patch eksternal yang tidak dapat dipelihara.
- **R-34:** Jika theme toggle tersedia, seluruh tema harus berfungsi.
- **R-35:** Jalankan build/test dan uji elemen interaktif yang terdampak sebelum mengklaim selesai.
- **R-36:** Tidak ada klaim keamanan, performa, kepatuhan, atau kualitas tanpa bukti.
- **R-37:** Arah desain berasal dari arahan yang disetujui atau hasil klarifikasi, bukan asumsi acak.
- **R-38:** Tidak ada fitur, statistik, testimoni, atau tautan fiktif yang disamarkan sebagai nyata.
- **R-39:** Kontrol harus semantik, memiliki accessible name, label, focus/hover/active/disabled state yang sesuai, dan menghormati reduced motion.
- **R-40:** Hindari layout shift; media memiliki dimensi/rasio; jangan melaporkan metrik performa yang belum diukur.

### Purpose-Gate

- **R-01:** Gradient dan glow harus memiliki tujuan identitas atau hierarki.
- **R-04:** Ikon harus relevan dengan fungsi dan konteks.
- **R-06:** Tipografi dipilih berdasarkan keterbacaan dan karakter, bukan tren.
- **R-07:** Pola latar harus memiliki alasan visual yang jelas.
- **R-08:** Panah pada tombol tidak digunakan sebagai dekorasi berulang.
- **R-09:** Badge hanya untuk status atau informasi yang benar-benar berguna.
- **R-10:** Glassmorphism hanya aksen dan tidak mendominasi antarmuka.
- **R-12:** Shadow menunjukkan elevasi/hierarki, bukan diterapkan ke semua elemen.
- **R-13:** Glow digunakan secara terbatas dan beralasan.
- **R-14:** Kartu mengikuti hierarki konten, bukan diseragamkan otomatis.
- **R-19:** Animasi harus mendukung interaksi atau orientasi pengguna.
- **R-22:** Ilustrasi harus relevan dengan proses atau identitas Thesora.

### Quality Locks

- **R-05:** Struktur halaman mengikuti kebutuhan konten dan alur kerja, bukan template generik.
- **R-11:** Border radius konsisten dan tidak membuat semua elemen berbentuk kapsul.
- **R-15:** CTA menyebut tindakan spesifik, misalnya "Ajukan Judul Skripsi", "Periksa Pengajuan", atau "Tetapkan Pembimbing".
- **R-16:** Hindari buzzwords pemasaran yang tidak menjelaskan manfaat nyata.
- **R-20:** Thesora memiliki identitas visual sendiri.
- **R-21:** Tema dipilih berdasarkan kebutuhan; jangan menambahkan dark mode atau toggle tanpa alasan.
- **R-29:** Gunakan palet terbatas dan konsisten, kecuali sistem desain yang disetujui memerlukan variasi.
- **R-30:** Jangan meniru produk populer tanpa permintaan eksplisit.
- **R-31:** Setiap keputusan besar tentang warna, layout, tipografi, spacing, kartu, ikon, dan animasi harus memiliki alasan tertulis.

## 13. Liveliness Toolkit

Anti-Slop bukan berarti desain harus polos atau monoton. Desain harus memiliki karakter yang sesuai dengan pengguna dan fungsi.

| Parameter | 1 | 2 | 3 |
|---|---|---|---|
| ENERGY | Tenang dan formal | Seimbang | Ekspresif |
| RHYTHM | Teratur | Variasi terbatas | Komposisi bervariasi |
| MOTION | Interaksi dasar | Transisi terukur | Animasi kompleks |

Untuk halaman administrasi akademik, nilai awal yang dapat dipertimbangkan adalah ENERGY 1-2, RHYTHM 2, dan MOTION 1. Nilai ini bukan aturan mutlak dan harus disesuaikan dengan kebutuhan halaman.

Setiap halaman harus memiliki fokus utama, hierarki kontras, whitespace terencana, aksen terukur, dan motif visual konsisten. Jangan menambahkan dekorasi hanya untuk mengisi ruang.

## 14. Mode DURING dan AFTER

### DURING

Mode utama untuk pengembangan baru dan perubahan fitur. Terapkan Anti-Slop sejak analisis, perencanaan, implementasi, sampai verifikasi. Cegah masalah kualitas sebelum masuk ke kode.

### AFTER

Mode untuk audit fitur yang sudah ada. Lakukan pemeriksaan tanpa mengubah kode terlebih dahulu.

Setiap temuan harus:
1. Memiliki nomor unik.
2. Menyebutkan file/halaman atau area terdampak.
3. Menjelaskan masalah, penyebab, dan dampak.
4. Menyebutkan aturan yang dilanggar.
5. Memiliki prioritas HIGH, MEDIUM, atau LOW.
6. Menyertakan bukti atau cara reproduksi.

Jangan mengubah kode sampai pemilik proyek menyetujui nomor temuan yang akan diperbaiki. Setelah persetujuan, perbaiki hanya temuan yang disetujui dan laporkan hasilnya.

Prioritas:
- **HIGH:** keamanan, integritas data, fungsi inti, atau akses yang salah.
- **MEDIUM:** alur penggunaan, validasi, konsistensi, atau fungsi penting yang terganggu.
- **LOW:** penyempurnaan visual dan perbaikan minor yang tidak mengganggu fungsi inti.

## 15. Workflow Pengembangan

Seluruh pekerjaan mengikuti:

**PLAN → EXECUTE → VERIFY → REPORT → ACCEPTANCE**

### PLAN

Pahami instruksi dan hasil yang diharapkan. Baca dokumentasi relevan. Periksa implementasi saat ini. Analisis masalah/kebutuhan, penyebab, dampak, dan solusi. Tentukan ruang lingkup, file terdampak, risiko, dan kriteria keberhasilan. Minta persetujuan jika perubahan menyentuh keputusan yang dilindungi.

### EXECUTE

Kerjakan sesuai rencana. Batasi perubahan pada ruang lingkup. Pertahankan pola dan arsitektur proyek. Jangan menambah fitur yang tidak diminta atau mengubah keputusan yang memerlukan persetujuan.

### VERIFY

Periksa file yang berubah. Jalankan build dan test relevan. Uji integrasi API dan database jika terdampak. Uji alur pengguna dan elemen interaktif. Periksa console/log dan kemungkinan regresi. Jalankan Delivery Gate sesuai ruang lingkup.

### REPORT

Laporkan masalah/kebutuhan, penyebab, dampak, solusi, file yang dibuat/diubah, pengujian beserta hasil, bukti, kendala, dan pekerjaan yang belum selesai.

### ACCEPTANCE

Pekerjaan diterima setelah hasil diverifikasi dan disetujui pemilik proyek. Jangan menyamakan build berhasil dengan fitur yang sudah tervalidasi secara runtime.

## 16. Delivery Gate

Sebelum menyerahkan pekerjaan, periksa semua aspek yang relevan.

### Fungsi

- [ ] Semua tombol dan tautan memiliki perilaku/tujuan nyata.
- [ ] Formulir divalidasi dan dapat diproses.
- [ ] Loading, empty, error, dan success state tersedia sesuai kebutuhan.
- [ ] Tidak ada data fiktif yang dianggap data nyata.
- [ ] Integrasi memakai kontrak API yang benar.

### UI/UX

- [ ] Desain sesuai karakter Thesora dan kebutuhan pengguna.
- [ ] Hierarki, tipografi, warna, dan spacing konsisten.
- [ ] Responsif dan tidak overflow.
- [ ] Kontras dan aksesibilitas diperiksa.
- [ ] Tidak ada dekorasi atau animasi tanpa tujuan.
- [ ] Keputusan desain utama dapat dijelaskan.

### Teknis

- [ ] Build/test relevan telah dijalankan.
- [ ] Error runtime/log relevan telah diperiksa.
- [ ] Tidak ada perubahan arsitektur atau konfigurasi tanpa persetujuan.
- [ ] Tidak ada kebocoran secret atau data sensitif.
- [ ] Integritas data dan otorisasi tetap terjaga.
- [ ] Risiko regresi diperiksa.

Gunakan status PASS, FAIL, NOT TESTED, NOT RUN, atau NOT APPLICABLE. Jangan mengubah NOT TESTED atau NOT RUN menjadi PASS.

Contoh:
- Build frontend: PASS, npm run build berhasil.
- Login mahasiswa: NOT TESTED, belum dilakukan uji browser.
- Responsivitas: NOT TESTED, belum diperiksa pada breakpoint perangkat.
- Integrasi API: PASS, endpoint diuji dan respons sesuai kontrak.
- Keamanan: NOT TESTED, belum dilakukan pengujian keamanan khusus.

Untuk pekerjaan UI baru, halaman baru, atau redesign penuh, lakukan pemeriksaan lengkap. Untuk perubahan terbatas, periksa semua aturan yang dapat terdampak.

## 17. Batas Kewenangan AI Coding Agent

AI Coding Agent membantu implementasi, tetapi keputusan pemilik proyek tetap menjadi acuan.

Dilarang:
1. Mengganti stack teknologi.
2. Mengubah aturan bisnis.
3. Mengubah role atau mekanisme autentikasi.
4. Mengubah JWT atau mekanisme keamanan tanpa persetujuan.
5. Mengubah skema atau data database tanpa persetujuan.
6. Mengubah arsitektur atau kontrak API secara sepihak.
7. Menghapus file/fitur penting tanpa pemeriksaan dampak dan persetujuan.
8. Menjalankan operasi destruktif pada database.
9. Menambahkan fitur di luar ruang lingkup.
10. Mengarang hasil pengujian atau menyatakan pekerjaan selesai tanpa bukti.

Jika perubahan besar diperlukan, jelaskan masalah, penyebab, dampak, dan solusi yang diusulkan. Tunggu persetujuan sebelum melaksanakannya.

## 18. Definisi Selesai

Pekerjaan hanya dapat dinyatakan selesai jika:

1. Kebutuhan telah dipenuhi.
2. Solusi mengatasi penyebab yang ditemukan.
3. Dampak terhadap modul lain telah diperiksa.
4. Implementasi mengikuti dokumentasi dan arsitektur.
5. Aturan bisnis, keamanan, dan integritas data terjaga.
6. Fitur terkait tidak mengalami regresi yang diketahui.
7. Tidak ada fungsi palsu atau data fiktif.
8. Pengujian relevan telah dilakukan atau keterbatasannya dinyatakan.
9. Delivery Gate sesuai ruang lingkup telah dijalankan.
10. Laporan pekerjaan akurat dan dapat dipertanggungjawabkan.
11. Pemilik proyek memberikan Acceptance.

## 19. Prinsip Akhir

Kembangkan Thesora sebagai perangkat lunak yang benar-benar akan digunakan oleh mahasiswa dan pengelola program studi.

Jangan mengejar banyaknya kode, banyaknya komponen, atau tampilan yang terlihat kompleks. Utamakan ketepatan fungsi, keamanan, integritas data, konsistensi arsitektur, kemudahan penggunaan, dan kemudahan pemeliharaan.

Setiap masalah harus dianalisis. Setiap penyebab harus diperiksa. Setiap dampak harus dipertimbangkan. Setiap solusi harus dapat diverifikasi.

**MASALAH → PENYEBAB → DAMPAK → SOLUSI → VERIFIKASI**

**PLAN → EXECUTE → VERIFY → REPORT → ACCEPTANCE**

Itulah standar kerja pengembangan Thesora.
