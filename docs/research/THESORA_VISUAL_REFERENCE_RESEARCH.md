# Riset Referensi Visual Landing Page Thesora

**Tanggal riset:** 2026-12-07  
**Mode:** RESEARCH ONLY  
**Standar:** `ANTISLOP.md`, `REQUIREMENTS.md`, `RULES.md`, `ARCHITECTURE.md`, `TASKS.md`  
**Status akhir:** BLOCKED  
**Lingkup:** riset dan pengumpulan aset saja; tidak ada implementasi Landing Page.

---

## 1. Alur Analisis

### MASALAH

Permintaan membutuhkan dua referensi terverifikasi:

1. Referensi desain website dari pin pertama untuk palette HEX, tipografi, navbar, hero, urutan section, feature cards, footer, layout, dan komposisi.
2. Referensi foto kampus dari pin kedua, termasuk sumber asli, versi resolusi tertinggi, lisensi, atribusi, dan kecocokan persis dengan gambar pin.

Kondisi aktual sebelum riset: Landing Page Thesora masih memakai aset sebelumnya; pin Pinterest baru belum diverifikasi; palette/layout/foto Pinterest baru belum disetujui. Foto Hero Pexels existing `frontend/public/images/hero-campus.jpg` tidak dihapus dan tidak diganti.

### ANALISIS

**Masalah:** Pinterest bisa memberi HTML halaman yang sudah dirender dan URL aset `i.pinimg.com`, tetapi tidak otomatis memberi inspeksi pixel/visual yang dapat diperiksa pada sesi model ini.

**Penyebab:**

- Kemampuan input image tidak tersedia pada sesi/model ini; screenshot tidak dapat dibuka secara visual oleh agent.
- Halaman Pinterest dapat di-render headless dan URL aset dapat diekstrak dari DOM, tetapi itu bukan verifikasi isi visual.
- Metadata judul, nama board, tautan embedded, atau kemiripan pencarian tidak boleh dianggap sebagai bukti gambar sama, sumber asli, kampus, pemilik, atau lisensi.
- Sebagian aset `originals` bisa diunduh, tetapi ukuran file/resolusi teknis bukan verifikasi konten visual.
- Sumber asli website/photo dan ketentuan lisensi tidak ditemukan sebagai link eksternal sumber pada DOM pin yang dapat diakses.

**Dampak:**

- Menulis palette per-section, struktur visual, identitas foto kampus, atribusi, atau klaim lisensi akan melanggar ANTISLOP karena menebak kode warna, menyeragamkan desain tanpa referensi, mengarang sumber, atau memakai foto tanpa hak jelas.
- Redesign Landing Page belum boleh dijalankan pada tahap ini.
- Aset Pexels existing tetap aman dan tidak diubah.

**Solusi yang direkomendasikan:** minta screenshot/file referensi yang dapat diperiksa atau kode HEX/spesifikasi yang diverifikasi; minta file foto kampus resolusi tinggi dari sumber asli + pemilik + lisensi + atribusi; verifikasi bahwa foto pin kedua benar-benar foto kampus dan sama persis dengan referensi yang diminta. Setelah referensi terverifikasi, baru menjalankan PLAN → EXECUTE → VERIFY → REPORT → ACCEPTANCE untuk Landing Page.

**Verifikasi yang diperlukan:** inspeksi pixel screenshot referensi; ekstraksi HEX per elemen/section; pengecekan tipografi; perbandingan komposisi; verifikasi sumber foto + lisensi; verifikasi kecocokan persis gambar; build + responsive + keyboard + console + regression setelah implementasi.

---

## 2. Sumber Yang Ditemukan

### 2.1 Referensi pertama

- **URL referensi:** https://id.pinterest.com/pin/390476230190702922/
- **Akses halaman Pinterest:** VERIFIED, HTML rendered dapat dibaca.
- **Judul halaman pin:** `Homepage - Ensegna Design Technology`
- **Konteks halaman pin:** `Education website ui design, School website design ideas, Website for school`
- **Aset embedded utama yang ditemukan:** `https://i.pinimg.com/originals/66/d8/b9/66d8b967907bb785450f9c4425c01da8.jpg`
- **Varian aset embedded lain:** `736x`, `1200x`, `564x`, `474x`, `236x`, `136x136`, `600x315`, `400x300`, `200x150` pada image ID `66d8b967907bb785450f9c4425c01da8`
- **Gambar referensi itu sendiri:** diunduh sementara dari URL `originals` di atas dan berhasil dibaca teknis.
  - Format/sumber asli: JPEG
  - Dimensi terverifikasi: 800 x 1200 piksel
  - Panjang file: 110,580 bytes
- **Sumber asli website yang menjadi desain:** tidak ditemukan link eksternal sumber pada DOM pin; tidak diasumsikan dari judul `Ensegna Design Technology`.
- **Bukti visual screenshot halaman Pinterest:** `docs/research/assets/pinterest-pin-390476230190702922-screenshot.png`
  - Screenshot halaman Pinterest rendered, bukan ekstraksi ulang screenshot desain di dalam pin.
  - Screenshot diambil headless; tidak diperiksa secara visual oleh agent.
- **Bukti pixel analysis yang benar-benar dijalankan:** histogram pixel pada gambar embedded `800x1200`, sample setiap 2 piksel.

### 2.2 Referensi kedua

- **URL referensi:** https://id.pinterest.com/pin/892838694899097257/
- **Akses halaman Pinterest:** VERIFIED, HTML rendered dapat dibaca.
- **Judul halaman pin:** `Boneka seni | Universitas, Mewah, Estetik`
  - Terjemahan harfiah judul yang terambil: art doll | University, Luxury, Aesthetics.
  - Judul ini **tidak** cukup untuk memverifikasi bahwa isi gambarnya foto kampus; istilah `Universitas` bisa menjadi tag/taksonomi Pinterest.
- **Aset embedded utama yang ditemukan:**
  - `https://i.pinimg.com/originals/d1/39/ff/d139ff7a478fb4536d6bcfb64c8782f0.png`
  - `https://i.pinimg.com/originals/d1/39/ff/d139ff7a478fb4536d6bcfb64c8782f0.jpg`
  - `https://i.pinimg.com/736x/d1/39/ff/d139ff7a478fb4536d6bcfb64c8782f0.jpg`
  - varian `236x`, `474x`, `564x`, `600x315`, `136x136`, `60x60`, `170x`, `1200x` pada keluarga image ID `d139ff7a478fb4536d6bcfb64c8782f0` dan image ID terkait di rekomendasi halaman, bukan otomatis varian aset pin utama
- **Gambar `originals/*.png`:** diunduh sementara dan berhasil dibaca teknis.
  - Format/sumber asli: PNG
  - Dimensi terverifikasi: 1223 x 688 piksel
  - Panjang file: 1,351,055 bytes
  - Belum dikonfirmasi apakah ini resolusi tertinggi secara visual/source asli; hanya resolusi varian `originals` PNG yang tersedia dan dapat dibaca.
- **Percobaan `originals/*.jpg`:** tidak dapat diunduh karena akses ditolak (`AccessDenied`); tidak ada klaim kualitas/resolusi dari file ini.
- **Sumber asli foto:** tidak ditemukan link sumber eksternal pada DOM pin; tidak diasumsikan pemotret, studio, kampus, atau pemilik.
- **Bukti visual screenshot halaman Pinterest:** `docs/research/assets/pinterest-pin-892838694899097257-screenshot.png`
  - Screenshot halaman Pinterest rendered, bukan bukti inspeksi isi gambar.
  - Screenshot diambil headless; tidak diperiksa secara visual oleh agent.
- **Kecocokan persis dengan foto kampus referensi:** BLOCKED / tidak dapat diverifikasi.
- **Foto disimpan di `docs/research/assets/` sebagai kandidat kampus?** Tidak. Syarat hanya menyimpan salinan di `docs/research/assets/` jika sumber + lisensi diverifikasi dan konten kampus cocok; kondisi ini belum terpenuhi. Aset yang diunduh hanya dipakai sementara di temp untuk inspeksi teknis.

---

## 3. Palet Warna

### Status palette

**Overall palette per section:** BLOCKED. Tidak ada kode HEX yang boleh dipetakan ke navbar, hero, section, cards, footer, hover, focus, tombol, teks per section tanpa inspeksi pixel + visual referensi.

**Palette global VERIFIED dari analisis pixel pada gambar referensi pertama:** kode HEX berikut benar-benar muncul pada pixel; status verifikasi terbatas pada keluaran histogram pixel, bukan pada peran visual di halaman.

| Peran sementara | Kode HEX | Bukti pixel | Status |
|---|---:|---|---|
| Background putih dominan | `#FFFFFF` | Frekuensi tertinggi pada sampling | VERIFIED pixel exists; peran section unverified |
| Background abu terang | `#F2F2F2` | Frekuensi kedua tertinggi | VERIFIED pixel exists; peran section unverified |
| Background abu terang varian | `#F1F1F1` | Frekuensi muncul tinggi | VERIFIED pixel exists; peran section unverified |
| Teks gelap / netral | `#343434` | Frekuensi muncul tinggi | VERIFIED pixel exists; peran section unverified |
| Teks / elemen gelap varian | `#2C2C2E` | Frekuensi muncul tinggi | VERIFIED pixel exists; peran section unverified |
| Teks gelap varian | `#333333` | Frekuensi muncul tinggi | VERIFIED pixel exists; peran section unverified |
| Warna non-grayscale dominan | `#BCA883` | Cluster/frekuensi pixel non-grayscale terbanyak | VERIFIED pixel exists; peran accent/sekunder unverified |
| Warna non-grayscale varian | `#BDA984` | Frekuensi muncul tinggi | VERIFIED pixel exists; peran accent/sekunder unverified |
| Warna non-grayscale varian | `#CBB68B` | Frekuensi muncul tinggi | VERIFIED pixel exists; peran accent/sekunder unverified |

**Tidak diverifikasi:** warna utama, sekunder, accent, background per-section, teks per-section, navbar, tombol, hover, focus, icon, footer; kontras WCAG aktual; tipografi.

Tipografi pada rendered Pinterest page (mis. Pin Sans) **bukan** kesimpulan tentang tipografi referensi di dalam pin. Tipografi referensi: BLOCKED.

---

## 4. Struktur Desain Yang Teridentifikasi

**Overall structure:** BLOCKED untuk kemiripan aktual. Informasi berikut hanya mencatat pemeriksaan yang dilakukan; tidak ada struktur diasumsikan.

- **Navbar:** tidak dapat diverifikasi item, posisi logo, CTA, alignment, spacing, sticky/fixed, mobile behavior, warna, atau proporsi dari pixel referensi.
- **Hero:** tidak dapat diverifikasi background, overlay, headline, supporting text, CTA, komposisi, height, alignment, spacing, atau posisi elemen.
- **Order section:** tidak dapat diverifikasi; hanya user instruction yang meminta struktur utama, bukan bukti referensi pin.
- **Feature cards:** tidak dapat diverifikasi apakah card di referensi, jumlah, susunan, image ratio, ikon, title/description style, padding, border, radius, shadow, hover, CTA; user meminta empat kartu tetapi itu bukan hasil pixel verification pin.
- **Footer:** tidak dapat diverifikasi kolom, link, logo, kontak, newsletter, copyright, spacing, warna, atau komposisi.
- **Orientation pin pertama:** aset embedded pin pertama `800x1200` (portrait), bukan screenshot landscape full-page yang dapat diperiksa; tidak ada klaim hero layout berdasarkan orientation ini.
- **Sumber content/copy:** tidak ada teks/copy di dalam referensi pin yang bisa diklaim; tidak ada testimoni/statistik/kontak fiktif dibuat.

---

## 5. Referensi Foto Kampus

- **Kecocokan persis:** BLOCKED.
- **Bukti konten kampus:** BLOCKED; tidak ada inspeksi visual; metadata judul tidak cukup.
- **Sumber asli:** tidak ditemukan / tidak terverifikasi.
- **Nama pemilik / fotografer:** tidak ditemukan / tidak terverifikasi.
- **URL unduhan resolusi tertinggi yang sah:** tidak ditemukan; URL `i.pinimg.com` embedded bukan bukti lisensi atau sumber asli. URL `originals/*.png` hanya varian Pinterest yang dapat dibaca, bukan klaim resolusi/source tertinggi.
- **Resolusi foto referensi:** tidak dapat diverifikasi untuk gambar pin secara visual; varian `originals/*.png` teknis `1223 x 688`, tetapi kecocokan konten tetap unverified.
- **Lisensi:** tidak ditemukan / tidak terverifikasi. Pexels existing tidak menjadi lisensi untuk foto Pinterest ini.
- **Attribusi:** tidak tersedia / tidak terverifikasi.
- **Penggunaan sah:** tidak boleh mengunduh/menggunakan sebagai Hero tanpa sumber + lisensi + verifikasi konten; jangan memakai gambar acak atau gambar yang mirip.

---

## 6. Bukti Visual

1. `docs/research/assets/pinterest-pin-390476230190702922-screenshot.png`  
   Screenshot halaman Pinterest pin pertama rendered headless, 1440x900. Belum diinspeksi visual oleh agent.
2. `docs/research/assets/pinterest-pin-892838694899097257-screenshot.png`  
   Screenshot halaman Pinterest pin kedua rendered headless, 1440x900. Belum diinspeksi visual oleh agent.
3. Histogram pixel terverifikasi pada `https://i.pinimg.com/originals/66/d8/b9/66d8b967907bb785450f9c4425c01da8.jpg`, `800x1200`. Kode HEX di atas berasal dari pixel counting, bukan perkiraan judul/metadata; pemetaan peran visual tetap unverified.

Tidak ada file `docs/research/assets/hero-campus` baru. Tidak ada foto kampus kandidat disimpan ke `docs/research/assets/` karena verifikasi konten/lisensi belum terpenuhi.

---

## 7. Kendala

1. **Tidak ada inspeksi visual oleh agent:** model sesi ini tidak mendukung image input; screenshot dan gambar embedded tidak bisa dilihat.
2. **Pinterest tidak memberi link sumber asli pada DOM pin:** source original website/photo, pemilik, pemotret, lisensi, atribusi, dan halaman download legal tidak dapat ditelusuri.
3. **Reverse image search belum menghasilkan verifikasi:** percobaan Google reverse image dibatasi; percobaan TinEye menolak akses (`403`); tidak ada klaim hasil reverse search.
4. **Konten pin kedua tidak dikonfirmasi kampus:** judul/metadata `Boneka seni`, `Universitas`, `Mewah`, `Estetik` tidak sama dengan verifikasi foto kampus; tidak ada penggantian dengan foto kampus acak.
5. **Aset `originals/*.jpg` pin kedua gagal diunduh:** `AccessDenied`; hanya `originals/*.png` yang berhasil dibaca teknis. Tidak ada klaim resolusi tertinggi.
6. **Referensi pertama embedded `800x1200`, bukan screenshot landing page landscape lengkap:** layout per section tidak bisa diverifikasi dari aset ini.
7. **Palette per-section dan tipografi tidak dapat diekstrak akurat** tanpa melihat pixel + konteks visual; pixel histogram hanya membuktikan warna yang ada, bukan peran/struktur.
8. **Konflik palette lama:** laporan implementasi sebelumnya memakai deep navy/muted gold/Pexels. Permintaan riset baru meminta palette dari referensi Pinterest dan menghapus asumsi palette lama; karena referensi Pinterest belum terverifikasi, palette lama tidak boleh dianggap cocok. Tidak ada perubahan kode.

---

## 8. Kebijakan Scope

- Tidak ada perubahan `frontend`, `backend`, database, CSS, React, konfigurasi, route, auth, JWT, API contract, halaman lain, logo, atau dependency.
- Tidak ada perubahan `frontend/public/images/hero-campus.jpg` Pexels.
- Tidak ada perubahan Hero/Landing Page.
- Tidak ada data, statistik, testimoni, kontak, sumber, lisensi, atau kode HEX fiktif.
- Tidak ada pengunduhan ke `frontend/public`; file sementara riset di `docs/research` + temp sistem saja.

---

## 9. Rekomendasi

**BLOCKED.** Jangan memulai redesign visual Landing Page berdasarkan riset ini.

Perlu pemilik proyek menyediakan minimal:

1. Screenshot **full-page referensi pertama** dengan resolusi memadai, disimpan lokal, termasuk navbar, hero, semua section, feature cards, footer; screenshot desktop `1440x900` paling relevan; mobile/tablet jika ingin responsive match.
2. Screenshot/file referensi kedua **yang dipastikan foto kampus yang sama**, atau file foto kampus resolusi tinggi dari sumber asli.
3. URL sumber asli + pemilik/pemotret + lisensi + atribusi yang mengizinkan penggunaan + modifikasi/crop + komersial/non-komersial sesuai konteks Thesora; jika lisensi tidak jelas, pilih alternatif dengan lisensi terverifikasi, bukan memakai pin ini.
4. Keputusan apakah judul pin `Boneka seni...` memang referensi foto kampus yang dimaksud atau link pin salah.
5. Setelah evidence tersedia, ekstrak palette HEX per elemen + tipografi + spacing + komposisi + proporsi; verifikasi foto; baru eksekusi perubahan Landing Page dalam scope.

**STOP.** Tidak ada implementasi sebelum pemilik proyek memeriksa dan menyetujui hasil riset visual. Halaman Login tidak disentuh.
