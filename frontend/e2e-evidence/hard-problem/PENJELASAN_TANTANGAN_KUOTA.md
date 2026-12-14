# Penjelasan Tantangan Kuota — Tema 5 (30% Hard Problem)

Dokumen ini menjelaskan **tantangan teknis** yang diuji: tiga mahasiswa memperebutkan **satu slot terakhir** Dosen A pada saat yang hampir bersamaan. Fokusnya bukan sekadar “kuota dibatasi 5”, tetapi **bagaimana sistem tetap benar ketika beberapa transaksi berjalan bersamaan**.

- Database uji: `thesora_hard_problem_test`
- Waktu simulasi: 2026-12-13, sekitar 09:02:16 UTC (17:02 waktu server, UTC+8)
- Mode simulasi: **API E2E satu kali**, 3 JWT asli, `threading.Barrier`, tanpa jeda buatan
- Verdict keseluruhan: **PARTIAL PASS** (lihat `FINAL_REPORT.md`)

---

## 1. Tujuan pengujian

Membuktikan bahwa Thesora:

1. Tidak pernah menetapkan **lebih dari 5** mahasiswa ke seorang dosen.
2. Tidak meninggalkan **reservasi kuota (reserved_quota)** setelah proses selesai.
3. Tidak membuat **assignment parsial** (hanya P1 atau hanya P2) atau **assignment ganda**.
4. Menghasilkan **tepat satu pemenang** ketika beberapa mahasiswa menyerbu slot terakhir.
5. Menolak mahasiswa keenam secara konsisten **setelah** slot terisi, tanpa merusak data.

---

## 2. Kondisi awal yang disiapkan

Kondisi awal dibuat dari mekanisme backend yang sah, bukan dengan mengubah `used_quota` secara manual.

| Dosen | ID | Max | Used | Reserved | Sisa |
|---|---:|---:|---:|---:|---:|
| A — Dr. H. Nurdin, S.Sos., M.Si. | 4 | 5 | 4 | 0 | **1** |
| B — Dr. Maya Lestari, S.E., M.M. | 7 | 5 | 2 | 0 | 3 |
| C — Dra. Siti Rahmawati, M.Pd. | 5 | 5 | 1 | 0 | 4 |
| D — Ir. Andi Pratama, M.Kom. | 6 | 5 | 1 | 0 | 4 |

Assignment yang sudah ada (4 buah):

| ID | Mahasiswa | P1 | P2 | Pola |
|---:|---|---:|---:|---|
| 8 | Rendra Wijaya (`2025001004`) | A | B | A+B |
| 9 | Nadia Putri Lestari (`2023001002`) | A | B | A+B |
| 10 | Salsabila Aulia (`2023001004`) | A | C | A+C |
| 11 | Fajar Maulana (`2023001005`) | A | D | A+D |

Tiga mahasiswa penguji **belum** memiliki assignment, selection, maupun submission ganda:
Dimas Kurniawan (`2022001003`), Dewi Anggraini (`2024001001`), Intan Permata Sari (`2024001003`).
Mereka sudah memiliki submission berstatus `diterima`, sehingga berhak memilih pembimbing.

> Semua kondisi awal di atas diverifikasi lewat query DB dan API sebelum simulasi
> (`before.json`, `fixture-preparation.json`).

---

## 3. Mengapa ini disebut “hard problem”?

Tanpa pengamanan, alur “cek kuota → tambah kuota” dapat mengalami **race condition**:

1. Tiga request membaca `used_quota` Dosen A = 4 (masih tersisa 1).
2. Ketiganya merasa berhak.
3. Ketiganya menulis `used_quota = 5` dan membuat assignment.
4. Hasilnya A bisa berakhir **6/5** atau memiliki **3 assignment** untuk satu slot.

Yang membuatnya lebih sulit: satu pemilihan menyentuh **dua dosen sekaligus** (P1 dan P2). Keduanya harus diperiksa dan direservasi **atomik**. Jika P1 sempat direservasi lalu P2 gagal, reservasi P1 tidak boleh tertinggal.

---

## 4. Mekanisme pengamanan di backend

Sumber utama: `backend/app/services/supervisor_selection_service.py`.

### 4.1 Validasi berlapis sebelum menyentuh kuota

`create_selection_request()` lebih dulu:

- Mengunci baris `students` dan `thesis_submissions` dengan `SELECT ... FOR UPDATE`.
- Menolak jika submission sudah `ditetapkan` atau sudah punya assignment.
- Menolak jika sudah ada selection `menunggu_peninjauan`.
- Memastikan P1 dan P2 berbeda.

### 4.2 Kunci kuota dengan urutan tetap

Fungsi `_lock_quota_rows()` menjalankan:

```sql
SELECT lecturer_quotas.*, lecturers.*
FROM lecturer_quotas
JOIN lecturers ON lecturers.id = lecturer_quotas.lecturer_id
WHERE lecturer_quotas.lecturer_id IN (p1, p2)
ORDER BY lecturer_quotas.lecturer_id ASC
FOR UPDATE;
```

Kunci `FOR UPDATE` membuat baris kuota **tidak bisa dibaca-dan-diubah** oleh transaksi lain sampai transaksi pertama selesai. Pengurutan `lecturer_id ASC` penting supaya semua transaksi mengunci dua baris dalam **urutan yang sama** (misalnya A lalu B), sehingga tidak saling menunggu dalam urutan terbalik.

### 4.3 Reservasi P1 dan P2 bersifat satu paket

```python
q1.reserved_quota += 1
q2.reserved_quota += 1
```

Setelah reservasi, sistem memvalidasi lagi `used_quota + 1 <= max_quota` untuk **kedua** dosen. Jika submission sudah `diterima`, sistem langsung:

- mengubah `reserved_quota -= 1` dan `used_quota += 1` untuk P1 dan P2,
- membuat `supervisor_assignments`,
- mengubah status selection menjadi `disetujui`,
- mengubah status submission menjadi `ditetapkan`,
- membuat notifikasi,
- lalu `commit` **sekali** di akhir.

Artinya P1 dan P2 berhasil atau gagal **bersama-sama**. Tidak ada kondisi “P1 sudah masuk, P2 belum”.

### 4.4 Rollback total saat gagal

Blok `except` memanggil `db.rollback()` untuk `SupervisorSelectionError`, `IntegrityError`, `OperationalError`, dan exception lain. Jika terjadi deadlock atau konflik kunci, **seluruh** perubahan transaksi—termasuk reservasi—dibatalkan.

---

## 5. Arti status HTTP pada pengujian ini

| Status | Arti | Apakah permanen? |
|---|---|---|
| **201 Created** | Request valid, selection dibuat, dan (karena judul sudah `diterima`) assignment langsung ditetapkan. | Ya, berhasil. |
| **409 Conflict** | Ditolak oleh aturan bisnis: kuota penuh, sudah punya assignment, atau konflik data. | Ya, perlu pilihan lain. |
| **503 Service Unavailable** | Kegagalan **sementara** saat transaksi berebut kunci (deadlock/lock conflict). Transaksi di-rollback; client diminta mencoba lagi. | **Tidak.** Bukan penolakan permanen dan bukan keberhasilan. |

Pesan 503 yang muncul: `"Proses kuota sedang sibuk. Silakan coba lagi."`

---

## 6. Kronologi simulasi (satu kali)

Tiga request dikirim dengan `threading.Barrier` agar benar-benar berangkat bersamaan. Tidak ada `sleep` buatan dan tidak ada retry otomatis di harness.

| Waktu mulai (UTC) | Mahasiswa | Selesai (UTC) | Durasi | Status | Hasil DB |
|---|---|---|---:|---:|---|
| 09:02:16.166223 | Intan `2024001003` | 09:02:16.394607 | 228,4 ms | **503** | Tidak ada selection/assignment |
| 09:02:16.166654 | Dimas `2022001003` | 09:02:16.417920 | 251,3 ms | **503** | Tidak ada selection/assignment |
| 09:02:16.166964 | Dewi `2024001001` | 09:02:16.508267 | 341,3 ms | **201** | Selection #15 + assignment #12 (A+B) |

Total durasi gelombang: **343,1 ms**. Ketiga request terbukti **saling tumpang tindih** (`all_three_requests_overlap = true`).

Pemenang: **Dewi Anggraini**, mendapat pasangan **A (Nurdin) + B (Maya)**.

---

## 7. Tabel sebelum vs sesudah

### Kuota

| Dosen | Sebelum (used/reserved) | Sesudah (used/reserved) | Perubahan |
|---|---:|---:|---|
| A (Nurdin) | 4 / 0 | **5 / 0** | +1 used |
| B (Maya) | 2 / 0 | **3 / 0** | +1 used |
| C (Siti) | 1 / 0 | 1 / 0 | tetap |
| D (Andi) | 1 / 0 | 1 / 0 | tetap |

Tidak ada `reserved_quota` yang tertinggal. Tidak ada `used_quota` yang melebihi `max_quota`.

### Assignment

| Sebelum | Sesudah |
|---|---|
| 4 assignment (#8–#11) | **5 assignment** (#8–#12) |
| 2 pola A+B, 1 A+C, 1 A+D | 3 pola A+B, 1 A+C, 1 A+D |

Assignment baru hanya **satu**, yaitu #12 untuk Dewi. Dua mahasiswa lain tidak mendapat assignment.

### Submission dan selection

- Submission Dimas (#27) dan Intan (#29) tetap berstatus **`diterima`**.
- Tidak ada baris selection baru untuk Dimas/Intan; permintaan mereka berhenti sebelum reservasi.
- Tidak ada assignment parsial, duplikat, atau assignment untuk mahasiswa yang sama.

---

## 8. Bukti tidak terjadi over-quota

Semua invariant berikut bernilai **true** (`database-verification.json`, `final-state.json`):

- `used_quota + reserved_quota <= max_quota` untuk **semua** dosen.
- `max_quota` tidak pernah berubah dari 5.
- Tidak ada kuota negatif.
- `reserved_quota = 0` untuk semua dosen setelah simulasi.
- Tidak ada `submission_id` ganda di `supervisor_assignments`.
- Tidak ada mahasiswa yang punya lebih dari satu assignment.
- Semua assignment punya P1 dan P2 yang berbeda.
- Semua submission yang punya assignment berstatus `ditetapkan` dan punya selection `disetujui`.

Query SQL pembanding juga kosong untuk:

- assignment duplikat,
- pelanggaran kuota,
- assignment tanpa P1/P2,
- assignment dengan P1 = P2.

---

## 9. Mengapa dua mahasiswa mendapat 503, bukan 409?

Ini temuan penting dan sengaja **tidak diperbaiki** dalam tugas ini (sesuai instruksi: dokumentasikan dulu, jangan ubah kode bisnis kecuali bug nyata).

Saat tiga transaksi berjalan bersamaan:

- Transaksi pemenang sudah memegang kunci baris `lecturer_quotas` A dan B, lalu hendak `INSERT` ke `supervisor_selection_requests`.
- Transaksi lain memegang **gap lock** pada index `idx_ssr_submission_status` (dari pembacaan selection dengan `FOR UPDATE`), lalu menunggu kunci `lecturer_quotas`.
- Terbentuk siklus tunggu (deadlock). InnoDB memilih satu transaksi sebagai korban dan me-rollback-nya.
- Backend memetakan `OperationalError` (deadlock/lock conflict) menjadi **503**.

`mysql-deadlock-evidence.txt` memuat cuplikan `SHOW ENGINE INNODB STATUS` yang menunjukkan deadlock tersebut. Status InnoDB hanya menyimpan deadlock terakhir, sehingga dua respons 503 dapat berasal dari jalur yang sama.

**Konsekuensi:** hasil akhirnya tetap benar (tidak over-quota, tepat satu pemenang), tetapi dua mahasiswa menerima error sementara yang **harus di-retry**. Frontend tidak melakukan retry otomatis; pengguna melihat pesan “Proses kuota sedang sibuk. Silakan coba lagi.”

---

## 10. Bukti bahwa 503 bukan “menang diam-diam”

Setelah simulasi, Dosen A sudah 5/5. Satu probe retry manual dilakukan oleh Dimas (satu kali, bukan mengulang seluruh race):

- Waktu: 2026-12-13T09:09:22 UTC
- Status: **409 Conflict**
- Pesan: `"Ditolak karena kuota penuh. Kuota Dosen pembimbing 1 sudah penuh."`
- Durasi: 19,6 ms
- Tidak ada assignment baru, tidak ada selection baru, kuota tidak berubah, `reserved_quota` tetap 0.

Artinya: request 503 sebelumnya **bukan** keberhasilan yang tersembunyi, dan slot keenam memang ditolak permanen setelah kuota penuh.

---

## 11. Perbedaan API vs UI

| Aspek | API E2E | UI |
|---|---|---|
| Simulasi konkuren 3 arah | **Dijalankan sekali** dengan 3 JWT asli | **Tidak dijalankan** (tidak ada 3 browser yang menekan tombol bersamaan) |
| Validasi pasca-simulasi | Status HTTP, respons body, query DB | **Read-only**: login 3 mahasiswa, buka halaman pembimbing, cek tampilan kuota/assignment, refresh |
| Klaim yang boleh dibuat | Race API + invariant DB terbukti | Konsistensi tampilan setelah race terbukti; race UI **tidak** diklaim |

Validasi UI read-only menunjukkan:

- **Dewi (pemenang):** melihat assignment **Nurdin–Maya** dan form terkunci.
- **Dimas & Intan (kalah):** melihat Dosen A **5/5** dan opsi A **disabled**; belum ada assignment; submission `diterima` masih terlihat.
- Data konsisten setelah refresh.

Screenshot: `ui-dewi-winner.png`, `ui-dimas-loser.png`, `ui-intan-loser.png` (dan versi `-refresh`).

---

## 12. Keterbatasan yang harus dinyatakan jujur

1. **UI concurrency tidak diuji.** Yang diuji adalah API E2E; UI hanya diverifikasi read-only setelah simulasi. Karena itu UI tidak boleh diklaim PASS untuk race condition.
2. **UI/login Kaprodi tidak dapat diuji.** Password Kaprodi tidak berhasil diverifikasi secara lokal (dua percobaan, tanpa percobaan login ke server). Validasi Kaprodi hanya dilakukan lewat token sah `app.core.security.create_access_token` untuk endpoint read-only, dan hasilnya tidak diklaim sebagai pengujian UI.
3. **Dua dari tiga request mengalami 503 sementara.** Hasil akhir benar, tetapi pengalaman pengguna di bawah kontensi masih perlu retry. Ini alasan verdict tidak penuh.
4. **`thesora_quota_test` sudah berbeda** dari validasi tugas sebelumnya sebelum tugas ini dimulai (10 assignment, A/B/C/D = 5/5/5/5). DB itu tidak diubah oleh tugas ini.

---

## 13. Kesimpulan singkat

Tantangan utamanya bukan “membatasi angka 5”, melainkan **menjaga konsistensi dua reservasi kuota dan satu assignment dalam satu transaksi yang bersaing**. Backend Thesora berhasil:

- menetapkan **tepat satu** mahasiswa ke slot terakhir,
- menolak mahasiswa keenam (via 409 setelah retry),
- tidak meninggalkan reservasi, assignment parsial, duplikasi, atau over-quota.

Namun, di bawah kontensi tiga arah, mekanisme kunci masih dapat memicu **deadlock InnoDB** yang muncul sebagai **503 sementara**. Itulah hard problem yang terdokumentasi, dan itulah dasar verdict **PARTIAL PASS**.
