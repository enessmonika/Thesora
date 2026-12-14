# Panduan Uji Konkurensi Manual — Tiga Terminal PowerShell

Status dokumen: **PANDUAN** — restore state awal sudah dijalankan dan diverifikasi pada 2026-12-13; simulasi race tiga terminal belum dijalankan.
Dokumen ini disusun dari source code aktual Thesora. Perubahan kode aplikasi tidak dilakukan.

Tujuan:mereproduksi secara manual skenario **tiga mahasiswa memperebutkan slot terakhir Dosen Pembimbing 1 (Dosen A)** pada endpoint pengajuan pasangan dosen pembimbing.

> **Peringatan keamanan**
> - Jangan mengetik password atau JWT ke dalam dokumen, tiket, atau log.
> - Blok perintah di bawah menyimpan JWT hanya di variabel memori PowerShell dan tidak pernah mencetaknya.
> - Jangan menjalankan blok restore kecuali Anda benar-benar ingin mengulang race dari state awal. Restore bersifat **destruktif untuk `thesora_hard_problem_test`**.

---

## 1. Ringkasan audit source code

| Item | Temuan | Sumber |
|---|---|---|
| Endpoint pengajuan pasangan pembimbing | `POST /api/mahasiswa/supervisor-registrations` | `backend/app/api/routes/mahasiswa_supervisors.py:55` |
| Autentikasi | `POST /api/auth/login`, body `{"identifier": "<NIM>", "password": "<password>"}`; respons berisi `access_token` bertipe bearer | `backend/app/api/routes/auth.py:44`, `backend/app/schemas/auth.py:8` |
| Schema body | `SupervisorAssignmentCreate`: hanya `supervisor_1_id` dan `supervisor_2_id`, keduanya `int > 0`, wajib berbeda, `extra="forbid"` | `backend/app/schemas/supervisor_assignment.py:10` |
| Bentuk respons sukses | `201 Created`, schema `SupervisorSelectionRequestResponse` (`id`, `submission_id`, `student_id`, `supervisor_1_id`, `supervisor_2_id`, `status`, `requested_at`, `reviewed_at`, `reviewed_by_user_id`, `review_notes`, `submission`, `supervisor_1`, `supervisor_2`) | `backend/app/api/routes/mahasiswa_supervisors.py:55`, `backend/app/schemas/supervisor_selection.py:28` |
| Prasyarat judul | Submission terbaru harus ada dan berstatus `diterima` atau `menunggu_peninjauan`. `ditolak`/`ditetapkan` ditolak. Tanpa submission → `409` "Belum ada pengajuan judul. Ajukan judul terlebih dahulu." | `backend/app/services/supervisor_selection_service.py:76-89` |
| Auto-assignment | Jika status submission `diterima`, endpoint **langsung** mengubah reservasi menjadi `used_quota`, membuat `supervisor_assignments`, dan mengubah submission menjadi `ditetapkan` dalam satu transaksi. Respons `201` dengan `status = "disetujui"`. | `backend/app/services/supervisor_selection_service.py:155-226` |
| Hanya menyimpan pilihan | Jika status submission `menunggu_peninjauan`, endpoint hanya menyimpan selection berstatus `menunggu_peninjauan` dan menaikkan `reserved_quota`; belum ada assignment. | `backend/app/services/supervisor_selection_service.py:115-153` |
| Kuota penuh | `409` dengan detail `Ditolak karena kuota penuh. Kuota Dosen pembimbing 1 sudah penuh.` (atau `... pembimbing 2 ...`) | `backend/app/services/supervisor_selection_service.py:50-55`, `backend/app/api/routes/mahasiswa_supervisors.py:74-78` |
| Lock sementara / deadlock | `503` dengan detail `Proses kuota sedang sibuk. Silakan coba lagi.` | `backend/app/services/supervisor_selection_service.py:240-245` |
| Locking | Baris `students`, `thesis_submissions`, `supervisor_selection_requests`, `supervisor_assignments`, dan `lecturer_quotas` di-`SELECT ... FOR UPDATE`; kuota dikunci berurutan berdasarkan `lecturer_quota.lecturer_id ASC` | `backend/app/services/supervisor_selection_service.py:34-47, 69-116` |
| Endpoint verifikasi | `GET /api/mahasiswa/lecturers`, `GET /api/mahasiswa/supervisor-assignment`, `GET /api/mahasiswa/supervisor-selection`, `GET /api/thesis-submissions/my` | `backend/app/api/routes/mahasiswa_supervisors.py:35,110,146`, `backend/app/api/routes/thesis_submissions.py:70` |
| Cek DB aktif | `GET /health/db` mengembalikan `{"status":"healthy","database":"<nama_db>"}` | `backend/main.py:171` |
| Pemilihan DB | `DB_NAME` dibaca dari environment; `load_dotenv()` **tidak override** nilai proses. Set `$env:DB_NAME` sebelum Uvicorn. | `backend/app/core/config.py:16,39` |
| Rate limit login | 5 percobaan / 15 menit per IP+identifier; 30 / 15 menit per IP. Login sekali per terminal. | `backend/app/core/config.py:43-50`, `backend/app/api/routes/auth.py:45,54` |
| `must_change_password` | Tidak memblokir endpoint biasa; token tetap dapat dipakai. | `backend/app/api/dependencies.py:119-125` |

Catatan: ID dosen pada payload adalah **`lecturers.id`**, bukan `users.id`.

---

## 2. State yang diperlukan dan state saat ini

### 2.1 State awal yang diperlukan untuk race slot terakhir

Untuk memperebutkan slot terakhir Dosen A (id `4`), database uji harus berada pada state **sebelum simulasi**, yaitu isi `backup-before-simulation.sql`:

| Dosen | id | max | used | reserved | sisa |
|---|---:|---:|---:|---:|---:|
| Dr. H. Nurdin, S.Sos., M.Si. (A) | 4 | 5 | 4 | 0 | **1** |
| Dra. Siti Rahmawati, M.Pd. (C) | 5 | 5 | 1 | 0 | 4 |
| Ir. Andi Pratama, M.Kom. (D) | 6 | 5 | 1 | 0 | 4 |
| Dr. Maya Lestari, S.E., M.M. (B) | 7 | 5 | 2 | 0 | 3 |

Tiga submission uji pada backup tersebut:

| Mahasiswa | NIM | student_id | submission_id | status sebelum race |
|---|---|---:|---:|---|
| Dimas Kurniawan | `2022001003` | 14 | 27 | `diterima`, belum punya assignment |
| Dewi Anggraini | `2024001001` | 8 | 28 | `diterima`, belum punya assignment |
| Intan Permata Sari | `2024001003` | 10 | 29 | `diterima`, belum punya assignment |

Assignment yang sudah ada di backup: #8–#11. Belum ada selection request untuk submission 27/28/29.

### 2.2 State pasca-simulasi (kondisi sebelum restore ulang)

| Dosen | id | used | reserved | sisa |
|---|---:|---:|---:|---:|
| A | 4 | 5 | 0 | 0 |
| B | 7 | 3 | 0 | 2 |
| C | 5 | 1 | 0 | 4 |
| D | 6 | 1 | 0 | 4 |

Submission: #27 Dimas `diterima` tanpa assignment, #28 Dewi `ditetapkan` dengan assignment #12, #29 Intan `diterima` tanpa assignment.

**Konsekuensi:** tanpa restore, ketiga POST akan langsung mendapat `409` karena Dosen A sudah 5/5. Untuk benar-benar menguji race, lakukan restore state awal lebih dulu (langkah 4), lalu ulangi.

> **Status 2026-12-13:** restore ke state awal sudah dilakukan dan diverifikasi. Database saat ini berada pada kondisi **2.1** (A=4/5, B=2/5, C=1/5, D=1/5), siap untuk race manual.

---

## 3. Prasyarat operasional

1. MariaDB XAMPP berjalan di `127.0.0.1:3314`.
2. Tidak ada proses Uvicorn lain yang memakai port `8000`.
3. Tiga jendela **PowerShell** terpisah sudah dibuka.
4. Jalankan semua perintah dari `C:\xampp\htdocs\Thesora` atau path absolut yang tertera.
5. **Jangan pernah** mengarahkan `DB_NAME` ke `thesora_db` untuk pengujian ini.

---

## 4. Restore state awal — DESTRUKTIF, jalankan hanya jika ingin mengulang race

> **Berhenti dan baca dulu.**
> Perintah ini menghapus dan membuat ulang seluruh tabel di database `thesora_hard_problem_test` dari dump. Semua assignment/selection hasil simulasi sebelumnya di DB uji akan hilang. Database `thesora_db` **tidak boleh** disentuh. Backup `thesora_quota_test` dan backup lama juga tidak boleh dihapus.

Urutan yang aman:

1. Hentikan server Uvicorn jika sedang berjalan (`Ctrl+C` di terminal server).
2. Jalankan restore.
3. Baru jalankan server pada langkah 5.

Perintah restore (tervalidasi pada 2026-12-13):

```powershell
$python = 'C:\xampp\htdocs\Thesora\backend\.venv\Scripts\python.exe'
$mysql  = 'C:\xampp\mysql\bin\mysql.exe'
$backup = 'C:\xampp\htdocs\Thesora\frontend\e2e-evidence\hard-problem\backup-before-simulation.sql'

# File backup tersimpan sebagai UTF-16 LE dengan BOM, sehingga TIDAK boleh
# diarahkan langsung ke mysql.exe. Decode ke UTF-8 lalu alirkan via stdin.
& $python -c "import subprocess,sys,pathlib; data=pathlib.Path(sys.argv[1]).read_text(encoding='utf-16').encode('utf-8'); r=subprocess.run([sys.argv[2],'-h','127.0.0.1','-P','3314','-u','root','thesora_hard_problem_test'],input=data,capture_output=True); print(r.stderr.decode('utf-8','replace')); raise SystemExit(r.returncode)" $backup $mysql
if ($LASTEXITCODE -ne 0) { throw "Restore gagal (exit $LASTEXITCODE)." }
Write-Host 'Restore selesai. Lanjutkan ke verifikasi read-only.'
```

Dump sudah berisi `CREATE DATABASE`/`USE thesora_hard_problem_test`; argumen database di atas adalah pengaman tambahan. Ini tetap hanya menyentuh `thesora_hard_problem_test`.

Verifikasi read-only setelah restore (opsional, tidak mengubah data):

```powershell
& C:\xampp\mysql\bin\mysql.exe -h 127.0.0.1 -P 3314 -u root -N -e @"
SELECT DATABASE();
SELECT l.id, l.full_name, q.max_quota, q.used_quota, q.reserved_quota
FROM thesora_hard_problem_test.lecturers l
JOIN thesora_hard_problem_test.lecturer_quotas q ON q.lecturer_id = l.id
ORDER BY l.id;
SELECT ts.id, s.student_number, ts.status, sa.id AS assignment_id
FROM thesora_hard_problem_test.thesis_submissions ts
JOIN thesora_hard_problem_test.students s ON s.id = ts.student_id
LEFT JOIN thesora_hard_problem_test.supervisor_assignments sa ON sa.submission_id = ts.id
WHERE ts.id IN (27,28,29)
ORDER BY ts.id;
"@
```

Hasil yang diharapkan: Dosen 4 `used=4, reserved=0`; submission 27/28/29 `diterima` dengan `assignment_id` NULL.

---

## 5. Jalankan server dengan database `thesora_hard_problem_test`

Buka terminal server (terminal keempat, bukan salah satu dari tiga terminal mahasiswa).

```powershell
$env:DB_NAME = 'thesora_hard_problem_test'
cd C:\xampp\htdocs\Thesora\backend

# Preflight: pastikan proses membaca DB target, bukan nilai dari backend/.env.
.\.venv\Scripts\python.exe -c "from app.core.config import settings; print('EFFECTIVE_DB', settings.db_host, settings.db_port, settings.db_name); raise SystemExit(0 if settings.db_name == 'thesora_hard_problem_test' else 1)"
if ($LASTEXITCODE -ne 0) { throw 'Preflight gagal: DB_NAME bukan thesora_hard_problem_test.' }

.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Di terminal lain, verifikasi database yang benar-benar dipakai:

```powershell
Invoke-RestMethod -Method Get -Uri 'http://127.0.0.1:8000/health/db' | ConvertTo-Json
```

Wajib menampilkan:

```json
{
  "status": "healthy",
  "database": "thesora_hard_problem_test"
}
```

Jika `database` bukan `thesora_hard_problem_test`, **hentikan** dan jangan lanjut.

---

## 6. Persiapan barrier tiga terminal

Barrier membuat ketiga POST ditembakkan pada waktu yang hampir bersamaan, bukan berurutan.

Jalankan **sekali** di PowerShell mana pun sebelum menjalankan tiga blok terminal (membersihkan sisa barrier lama):

```powershell
Remove-Item -Recurse -Force (Join-Path $env:TEMP 'thesora-manual-race') -ErrorAction SilentlyContinue
```

Cara kerja barrier di setiap blok:

1. Setiap terminal menulis file `<nama>.ready` di `$env:TEMP\thesora-manual-race`.
2. Semua terminal menunggu sampai ada tiga file `*.ready`.
3. Salah satu terminal menulis waktu tembak (`go.at`) sekitar 3 detik ke depan.
4. Ketiga terminal menunggu sampai waktu tembak yang sama, lalu mengirim POST.

Jika satu terminal terlambat masuk, terminal lain akan menunggu. Tidak ada batas waktu pada loop; batalkan dengan `Ctrl+C` bila perlu.

**Ulangi perintah pembersihan barrier di atas sebelum setiap pengulangan race.** Jika `go.at` lama masih ada, terminal dapat menembak lebih awal dari yang diharapkan.

---

## 7. Blok perintah per mahasiswa

Setiap blok berdiri sendiri: login aman, cek prasyarat, barrier, POST bertimed, lalu verifikasi GET. Password diminta lewat `Read-Host -AsSecureString` dan JWT tidak pernah dicetak.

### Terminal 1 — Dimas (`2022001003`)

```powershell
$ErrorActionPreference = 'Stop'
$base  = 'http://127.0.0.1:8000'
$who   = 'dimas'
$nim   = '2022001003'
$label = 'Dimas Kurniawan'

function Invoke-Captured {
    param([string]$Method, [string]$Uri, [hashtable]$Headers, $Body)
    $p = @{ Method = $Method; Uri = $Uri }
    if ($Headers) { $p.Headers = $Headers }
    if ($null -ne $Body) { $p.Body = $Body; $p.ContentType = 'application/json; charset=utf-8' }
    if ($PSVersionTable.PSVersion.Major -ge 7) { $p.SkipHttpErrorCheck = $true } else { $p.UseBasicParsing = $true }
    try {
        $r = Invoke-WebRequest @p
        [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $r.Content }
    } catch {
        $status = 0
        if ($_.Exception.Response) { try { $status = [int]$_.Exception.Response.StatusCode } catch { } }
        $text = $null
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $text = $_.ErrorDetails.Message }
        elseif ($_.Exception.Response) {
            try {
                $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
                $text = $reader.ReadToEnd()
            } catch { }
        }
        [pscustomobject]@{ Status = $status; Body = $text }
    }
}

# --- Login aman (password tidak ditampilkan, token tidak dicetak) ---
$secure = Read-Host -AsSecureString "Password $label ($nim)"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$loginBody = [Text.Encoding]::UTF8.GetBytes((@{ identifier = $nim; password = $plain } | ConvertTo-Json -Compress))
$login = Invoke-Captured -Method Post -Uri "$base/api/auth/login" -Body $loginBody
Remove-Variable plain, loginBody, secure
if ($login.Status -ne 200) { throw "Login gagal (HTTP $($login.Status)): $($login.Body)" }
$loginJson = $login.Body | ConvertFrom-Json
$token = $loginJson.access_token
$headers = @{ Authorization = "Bearer $token" }
Write-Host ("Login OK: {0} | role={1} | must_change_password={2}" -f $loginJson.user.name, $loginJson.user.role, $loginJson.must_change_password)

# --- Cek prasyarat (GET, read-only) ---
$lec = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/lecturers" -Headers $headers).Body | ConvertFrom-Json
Write-Host "`nKuota dosen target saat ini:"
$lec | Where-Object { $_.id -in 4, 7 } |
    Select-Object id, full_name, max_quota, used_quota, reserved_quota, remaining_quota, is_available |
    Format-Table -AutoSize | Out-String -Width 200 | Write-Host

$subs = (Invoke-Captured -Method Get -Uri "$base/api/thesis-submissions/my" -Headers $headers).Body | ConvertFrom-Json
$latestSub = $subs | Select-Object -First 1
Write-Host ("Submission terbaru: id={0} status={1}" -f $latestSub.id, $latestSub.status)
if ($latestSub.status -ne 'diterima') { Write-Warning "Status bukan 'diterima'; endpoint hanya auto-assign untuk status 'diterima'." }

# --- Barrier ---
$barrierDir = Join-Path $env:TEMP 'thesora-manual-race'
$readyFile  = Join-Path $barrierDir "$who.ready"
$goFile     = Join-Path $barrierDir 'go.at'
New-Item -ItemType Directory -Force -Path $barrierDir | Out-Null
Remove-Item $readyFile -ErrorAction SilentlyContinue
New-Item -ItemType File -Path $readyFile | Out-Null
Write-Host "`n[$who] siap; menunggu 3 terminal..."
while (@(Get-ChildItem -Path $barrierDir -Filter '*.ready' -ErrorAction SilentlyContinue).Count -lt 3) { Start-Sleep -Milliseconds 100 }
if (-not (Test-Path $goFile)) {
    Set-Content -Path $goFile -Value ([DateTime]::UtcNow.AddSeconds(3).Ticks) -NoNewline
}
$raw = $null
while (-not ($raw = Get-Content -Path $goFile -Raw -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 20 }
$fireAt = [DateTime]::new([long]$raw, [DateTimeKind]::Utc)
while ([DateTime]::UtcNow -lt $fireAt) { }
Write-Host "[$who] MENEMBAK POST..."

# --- POST bertimed ---
$payload = '{"supervisor_1_id":4,"supervisor_2_id":7}'
$sw = [Diagnostics.Stopwatch]::StartNew()
$post = Invoke-Captured -Method Post -Uri "$base/api/mahasiswa/supervisor-registrations" -Headers $headers -Body $payload
$sw.Stop()
Write-Host ("`n[{0}] HTTP {1} dalam {2} ms" -f $who, $post.Status, $sw.ElapsedMilliseconds)
Write-Host "Body respons:"
Write-Host $post.Body

# --- Verifikasi GET setelah POST ---
Start-Sleep -Milliseconds 300
$assignment = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/supervisor-assignment" -Headers $headers).Body | ConvertFrom-Json
$selection  = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/supervisor-selection" -Headers $headers).Body | ConvertFrom-Json
$lecAfter   = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/lecturers" -Headers $headers).Body | ConvertFrom-Json

Write-Host "`nAssignment milik ${label}:"
if ($null -eq $assignment) { Write-Host '  (null — belum ada penetapan)' }
else { $assignment | Select-Object submission_id, submission_status, title, assigned_at, supervisor_1, supervisor_2 | Format-List | Out-String -Width 200 | Write-Host }

Write-Host "Selection terakhir milik ${label}:"
if ($null -eq $selection) { Write-Host '  (null — belum ada selection)' }
else { $selection | Select-Object id, submission_id, submission_status, status, requested_at, review_notes | Format-List | Out-String -Width 200 | Write-Host }

Write-Host "Kuota dosen target setelah POST:"
$lecAfter | Where-Object { $_.id -in 4, 7 } |
    Select-Object id, full_name, used_quota, reserved_quota, remaining_quota |
    Format-Table -AutoSize | Out-String -Width 200 | Write-Host

Remove-Variable token, login, loginJson, headers
```

### Terminal 2 — Dewi (`2024001001`)

```powershell
$ErrorActionPreference = 'Stop'
$base  = 'http://127.0.0.1:8000'
$who   = 'dewi'
$nim   = '2024001001'
$label = 'Dewi Anggraini'

function Invoke-Captured {
    param([string]$Method, [string]$Uri, [hashtable]$Headers, $Body)
    $p = @{ Method = $Method; Uri = $Uri }
    if ($Headers) { $p.Headers = $Headers }
    if ($null -ne $Body) { $p.Body = $Body; $p.ContentType = 'application/json; charset=utf-8' }
    if ($PSVersionTable.PSVersion.Major -ge 7) { $p.SkipHttpErrorCheck = $true } else { $p.UseBasicParsing = $true }
    try {
        $r = Invoke-WebRequest @p
        [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $r.Content }
    } catch {
        $status = 0
        if ($_.Exception.Response) { try { $status = [int]$_.Exception.Response.StatusCode } catch { } }
        $text = $null
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $text = $_.ErrorDetails.Message }
        elseif ($_.Exception.Response) {
            try {
                $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
                $text = $reader.ReadToEnd()
            } catch { }
        }
        [pscustomobject]@{ Status = $status; Body = $text }
    }
}

# --- Login aman (password tidak ditampilkan, token tidak dicetak) ---
$secure = Read-Host -AsSecureString "Password $label ($nim)"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$loginBody = [Text.Encoding]::UTF8.GetBytes((@{ identifier = $nim; password = $plain } | ConvertTo-Json -Compress))
$login = Invoke-Captured -Method Post -Uri "$base/api/auth/login" -Body $loginBody
Remove-Variable plain, loginBody, secure
if ($login.Status -ne 200) { throw "Login gagal (HTTP $($login.Status)): $($login.Body)" }
$loginJson = $login.Body | ConvertFrom-Json
$token = $loginJson.access_token
$headers = @{ Authorization = "Bearer $token" }
Write-Host ("Login OK: {0} | role={1} | must_change_password={2}" -f $loginJson.user.name, $loginJson.user.role, $loginJson.must_change_password)

# --- Cek prasyarat (GET, read-only) ---
$lec = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/lecturers" -Headers $headers).Body | ConvertFrom-Json
Write-Host "`nKuota dosen target saat ini:"
$lec | Where-Object { $_.id -in 4, 7 } |
    Select-Object id, full_name, max_quota, used_quota, reserved_quota, remaining_quota, is_available |
    Format-Table -AutoSize | Out-String -Width 200 | Write-Host

$subs = (Invoke-Captured -Method Get -Uri "$base/api/thesis-submissions/my" -Headers $headers).Body | ConvertFrom-Json
$latestSub = $subs | Select-Object -First 1
Write-Host ("Submission terbaru: id={0} status={1}" -f $latestSub.id, $latestSub.status)
if ($latestSub.status -ne 'diterima') { Write-Warning "Status bukan 'diterima'; endpoint hanya auto-assign untuk status 'diterima'." }

# --- Barrier ---
$barrierDir = Join-Path $env:TEMP 'thesora-manual-race'
$readyFile  = Join-Path $barrierDir "$who.ready"
$goFile     = Join-Path $barrierDir 'go.at'
New-Item -ItemType Directory -Force -Path $barrierDir | Out-Null
Remove-Item $readyFile -ErrorAction SilentlyContinue
New-Item -ItemType File -Path $readyFile | Out-Null
Write-Host "`n[$who] siap; menunggu 3 terminal..."
while (@(Get-ChildItem -Path $barrierDir -Filter '*.ready' -ErrorAction SilentlyContinue).Count -lt 3) { Start-Sleep -Milliseconds 100 }
if (-not (Test-Path $goFile)) {
    Set-Content -Path $goFile -Value ([DateTime]::UtcNow.AddSeconds(3).Ticks) -NoNewline
}
$raw = $null
while (-not ($raw = Get-Content -Path $goFile -Raw -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 20 }
$fireAt = [DateTime]::new([long]$raw, [DateTimeKind]::Utc)
while ([DateTime]::UtcNow -lt $fireAt) { }
Write-Host "[$who] MENEMBAK POST..."

# --- POST bertimed ---
$payload = '{"supervisor_1_id":4,"supervisor_2_id":7}'
$sw = [Diagnostics.Stopwatch]::StartNew()
$post = Invoke-Captured -Method Post -Uri "$base/api/mahasiswa/supervisor-registrations" -Headers $headers -Body $payload
$sw.Stop()
Write-Host ("`n[{0}] HTTP {1} dalam {2} ms" -f $who, $post.Status, $sw.ElapsedMilliseconds)
Write-Host "Body respons:"
Write-Host $post.Body

# --- Verifikasi GET setelah POST ---
Start-Sleep -Milliseconds 300
$assignment = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/supervisor-assignment" -Headers $headers).Body | ConvertFrom-Json
$selection  = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/supervisor-selection" -Headers $headers).Body | ConvertFrom-Json
$lecAfter   = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/lecturers" -Headers $headers).Body | ConvertFrom-Json

Write-Host "`nAssignment milik ${label}:"
if ($null -eq $assignment) { Write-Host '  (null — belum ada penetapan)' }
else { $assignment | Select-Object submission_id, submission_status, title, assigned_at, supervisor_1, supervisor_2 | Format-List | Out-String -Width 200 | Write-Host }

Write-Host "Selection terakhir milik ${label}:"
if ($null -eq $selection) { Write-Host '  (null — belum ada selection)' }
else { $selection | Select-Object id, submission_id, submission_status, status, requested_at, review_notes | Format-List | Out-String -Width 200 | Write-Host }

Write-Host "Kuota dosen target setelah POST:"
$lecAfter | Where-Object { $_.id -in 4, 7 } |
    Select-Object id, full_name, used_quota, reserved_quota, remaining_quota |
    Format-Table -AutoSize | Out-String -Width 200 | Write-Host

Remove-Variable token, login, loginJson, headers
```

### Terminal 3 — Intan (`2024001003`)

```powershell
$ErrorActionPreference = 'Stop'
$base  = 'http://127.0.0.1:8000'
$who   = 'intan'
$nim   = '2024001003'
$label = 'Intan Permata Sari'

function Invoke-Captured {
    param([string]$Method, [string]$Uri, [hashtable]$Headers, $Body)
    $p = @{ Method = $Method; Uri = $Uri }
    if ($Headers) { $p.Headers = $Headers }
    if ($null -ne $Body) { $p.Body = $Body; $p.ContentType = 'application/json; charset=utf-8' }
    if ($PSVersionTable.PSVersion.Major -ge 7) { $p.SkipHttpErrorCheck = $true } else { $p.UseBasicParsing = $true }
    try {
        $r = Invoke-WebRequest @p
        [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $r.Content }
    } catch {
        $status = 0
        if ($_.Exception.Response) { try { $status = [int]$_.Exception.Response.StatusCode } catch { } }
        $text = $null
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $text = $_.ErrorDetails.Message }
        elseif ($_.Exception.Response) {
            try {
                $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
                $text = $reader.ReadToEnd()
            } catch { }
        }
        [pscustomobject]@{ Status = $status; Body = $text }
    }
}

# --- Login aman (password tidak ditampilkan, token tidak dicetak) ---
$secure = Read-Host -AsSecureString "Password $label ($nim)"
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$loginBody = [Text.Encoding]::UTF8.GetBytes((@{ identifier = $nim; password = $plain } | ConvertTo-Json -Compress))
$login = Invoke-Captured -Method Post -Uri "$base/api/auth/login" -Body $loginBody
Remove-Variable plain, loginBody, secure
if ($login.Status -ne 200) { throw "Login gagal (HTTP $($login.Status)): $($login.Body)" }
$loginJson = $login.Body | ConvertFrom-Json
$token = $loginJson.access_token
$headers = @{ Authorization = "Bearer $token" }
Write-Host ("Login OK: {0} | role={1} | must_change_password={2}" -f $loginJson.user.name, $loginJson.user.role, $loginJson.must_change_password)

# --- Cek prasyarat (GET, read-only) ---
$lec = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/lecturers" -Headers $headers).Body | ConvertFrom-Json
Write-Host "`nKuota dosen target saat ini:"
$lec | Where-Object { $_.id -in 4, 7 } |
    Select-Object id, full_name, max_quota, used_quota, reserved_quota, remaining_quota, is_available |
    Format-Table -AutoSize | Out-String -Width 200 | Write-Host

$subs = (Invoke-Captured -Method Get -Uri "$base/api/thesis-submissions/my" -Headers $headers).Body | ConvertFrom-Json
$latestSub = $subs | Select-Object -First 1
Write-Host ("Submission terbaru: id={0} status={1}" -f $latestSub.id, $latestSub.status)
if ($latestSub.status -ne 'diterima') { Write-Warning "Status bukan 'diterima'; endpoint hanya auto-assign untuk status 'diterima'." }

# --- Barrier ---
$barrierDir = Join-Path $env:TEMP 'thesora-manual-race'
$readyFile  = Join-Path $barrierDir "$who.ready"
$goFile     = Join-Path $barrierDir 'go.at'
New-Item -ItemType Directory -Force -Path $barrierDir | Out-Null
Remove-Item $readyFile -ErrorAction SilentlyContinue
New-Item -ItemType File -Path $readyFile | Out-Null
Write-Host "`n[$who] siap; menunggu 3 terminal..."
while (@(Get-ChildItem -Path $barrierDir -Filter '*.ready' -ErrorAction SilentlyContinue).Count -lt 3) { Start-Sleep -Milliseconds 100 }
if (-not (Test-Path $goFile)) {
    Set-Content -Path $goFile -Value ([DateTime]::UtcNow.AddSeconds(3).Ticks) -NoNewline
}
$raw = $null
while (-not ($raw = Get-Content -Path $goFile -Raw -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 20 }
$fireAt = [DateTime]::new([long]$raw, [DateTimeKind]::Utc)
while ([DateTime]::UtcNow -lt $fireAt) { }
Write-Host "[$who] MENEMBAK POST..."

# --- POST bertimed ---
$payload = '{"supervisor_1_id":4,"supervisor_2_id":7}'
$sw = [Diagnostics.Stopwatch]::StartNew()
$post = Invoke-Captured -Method Post -Uri "$base/api/mahasiswa/supervisor-registrations" -Headers $headers -Body $payload
$sw.Stop()
Write-Host ("`n[{0}] HTTP {1} dalam {2} ms" -f $who, $post.Status, $sw.ElapsedMilliseconds)
Write-Host "Body respons:"
Write-Host $post.Body

# --- Verifikasi GET setelah POST ---
Start-Sleep -Milliseconds 300
$assignment = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/supervisor-assignment" -Headers $headers).Body | ConvertFrom-Json
$selection  = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/supervisor-selection" -Headers $headers).Body | ConvertFrom-Json
$lecAfter   = (Invoke-Captured -Method Get -Uri "$base/api/mahasiswa/lecturers" -Headers $headers).Body | ConvertFrom-Json

Write-Host "`nAssignment milik ${label}:"
if ($null -eq $assignment) { Write-Host '  (null — belum ada penetapan)' }
else { $assignment | Select-Object submission_id, submission_status, title, assigned_at, supervisor_1, supervisor_2 | Format-List | Out-String -Width 200 | Write-Host }

Write-Host "Selection terakhir milik ${label}:"
if ($null -eq $selection) { Write-Host '  (null — belum ada selection)' }
else { $selection | Select-Object id, submission_id, submission_status, status, requested_at, review_notes | Format-List | Out-String -Width 200 | Write-Host }

Write-Host "Kuota dosen target setelah POST:"
$lecAfter | Where-Object { $_.id -in 4, 7 } |
    Select-Object id, full_name, used_quota, reserved_quota, remaining_quota |
    Format-Table -AutoSize | Out-String -Width 200 | Write-Host

Remove-Variable token, login, loginJson, headers
```

---

## 8. Cara membaca hasil

### 8.1 Hasil yang benar

Ketiga POST menargetkan pasangan yang sama: `{"supervisor_1_id":4,"supervisor_2_id":7}`.

Karena Dosen A hanya punya **satu** slot tersisa dan Dosen B masih longgar, hasil yang diharapkan:

- **Tepat satu** terminal mendapat `HTTP 201` dengan `status = "disetujui"`, dan `GET /api/mahasiswa/supervisor-assignment` untuk mahasiswa tersebut mengembalikan assignment (bukan `null`).
- **Dua** terminal lain mendapat `HTTP 409` dengan detail yang mengandung `Ditolak karena kuota penuh. Kuota Dosen pembimbing 1 sudah penuh.` — atau `HTTP 503` lebih dulu, yang setelah di-retry sekali menjadi `409` (lihat 8.2).
- Tidak boleh ada dua assignment baru yang memakai Dosen A pada slot terakhir.
- `used_quota` Dosen A naik dari 4 menjadi **5** (tidak lebih), `reserved_quota` kembali **0**.
- Submission pemenang berubah menjadi `ditetapkan`; submission dua pecundang tetap `diterima`.

Pemenang bisa berbeda-beda setiap kali race dijalankan; itu normal dan justru menunjukkan first-come, first-served berbasis lock.

### 8.2 Jika muncul `HTTP 503`

`503` dengan `Proses kuota sedang sibuk. Silakan coba lagi.` berarti transaksi kalah lock/deadlock dan di-rollback penuh, **bukan** tanda kuota penuh. Karena rollback, tidak boleh ada `reserved_quota` yang menggantung akibat 503. Langkah yang benar:

1. Panggil `GET /api/mahasiswa/supervisor-assignment` untuk mahasiswa tersebut.
2. Jika masih `null`, ulangi **satu kali** POST yang sama.
3. Jika setelah pemenang commit slot sudah habis, retry akan menghasilkan `409` kuota penuh — ini hasil yang valid, bukan kegagalan uji.

Jangan melakukan retry berulang-ulang; itu dapat menyamarkan perilaku race dan membebani rate limit login bila Anda mengulang login.

### 8.3 Jika semua mendapat `409`

Periksa `GET /api/mahasiswa/lecturers`: jika Dosen A sudah `used_quota=5`, berarti state awal belum di-restore. Ulangi dari langkah 4 (restore) atau ganti skenario ke pasangan dosen yang masih memiliki slot.

### 8.4 Jika muncul `409` "Pilihan pembimbing Anda sudah dikirim..."

Artinya mahasiswa tersebut sudah memiliki selection berstatus `menunggu_peninjauan`. Jangan POST ulang; periksa `GET /api/mahasiswa/supervisor-selection`.

### 8.5 Jika muncul `409` terkait status judul

- `Pengajuan judul Anda ditolak...` → status submission `ditolak`.
- `Pembimbing sudah ditetapkan untuk pengajuan ini.` → submission sudah `ditetapkan` atau sudah ada assignment.
- `Belum ada pengajuan judul...` → tidak ada submission.

Semua ini berarti prasyarat judul tidak terpenuhi, bukan masalah konkurensi.

---

## 9. Verifikasi akhir

### 9.1 Verifikasi via API (per mahasiswa)

Jalankan di terminal masing-masing **sebelum** menghapus variabel (blok di atas sudah melakukannya otomatis), atau login ulang:

- `GET /api/mahasiswa/supervisor-assignment` → objek assignment atau `null`.
- `GET /api/mahasiswa/supervisor-selection` → selection terakhir beserta `status`, `review_notes`, `supervisor_1`, `supervisor_2`.
- `GET /api/mahasiswa/lecturers` → `used_quota`, `reserved_quota`, `remaining_quota` Dosen 4 dan 7.
- `GET /api/thesis-submissions/my` → status submission terbaru (`ditetapkan` untuk pemenang).

Bentuk field respons mengikuti schema:
- Assignment: `submission_id`, `submission_status`, `title`, `submitted_at`, `supervisor_1 {id, full_name, nip, lecturer_number}`, `supervisor_2 {...}`, `assigned_at`.
- Selection: `id`, `submission_id`, `submission_status`, `title`, `status`, `requested_at`, `reviewed_at`, `review_notes`, `supervisor_1 {...}`, `supervisor_2 {...}`.
- Lecturer option: `id`, `lecturer_number`, `full_name`, `email`, `is_active`, `max_quota`, `used_quota`, `reserved_quota`, `remaining_quota`, `is_available`.

### 9.2 Verifikasi via database (read-only)

```powershell
& C:\xampp\mysql\bin\mysql.exe -h 127.0.0.1 -P 3314 -u root -N -e @"
SELECT DATABASE();
SELECT q.lecturer_id, q.max_quota, q.used_quota, q.reserved_quota
FROM thesora_hard_problem_test.lecturer_quotas q
WHERE q.lecturer_id IN (4,7) ORDER BY q.lecturer_id;
SELECT sa.id, ts.id AS submission_id, s.student_number, sa.supervisor_1_id, sa.supervisor_2_id, sa.assigned_at
FROM thesora_hard_problem_test.supervisor_assignments sa
JOIN thesora_hard_problem_test.thesis_submissions ts ON ts.id = sa.submission_id
JOIN thesora_hard_problem_test.students s ON s.id = ts.student_id
WHERE ts.id IN (27,28,29) ORDER BY sa.id;
SELECT ts.id, s.student_number, ts.status
FROM thesora_hard_problem_test.thesis_submissions ts
JOIN thesora_hard_problem_test.students s ON s.id = ts.student_id
WHERE ts.id IN (27,28,29) ORDER BY ts.id;
"@
```

Kriteria lulus:

- Tepat **satu** baris baru di `supervisor_assignments` untuk submission 27/28/29 (assignment #12 atau id berikutnya), dengan `supervisor_1_id=4` dan `supervisor_2_id=7`.
- `lecturer_quotas` Dosen 4: `used_quota=5`, `reserved_quota=0`.
- Submission pemenang `ditetapkan`; dua lainnya `diterima`.
- Tidak ada `reserved_quota` yang tersisa menggantung pada Dosen 4/7.

---

## 10. Setelah pengujian

1. Hentikan server Uvicorn (`Ctrl+C`).
2. Jangan menghapus `thesora_hard_problem_test`, `thesora_quota_test`, atau file backup.
3. Jika ingin mengembalikan state pasca-simulasi yang tercatat di `FINAL_REPORT.md`, restore kembali `after.json`/backup yang sesuai **hanya jika** Anda memahami konsekuensinya; jangan menyentuh `thesora_db`.
4. Hapus barrier sementara bila perlu:

```powershell
Remove-Item -Recurse -Force (Join-Path $env:TEMP 'thesora-manual-race') -ErrorAction SilentlyContinue
```

5. Hapus variabel sensitif di terminal yang masih terbuka:

```powershell
Remove-Variable token, login, loginJson, headers, plain -ErrorAction SilentlyContinue
```

---

## 11. Checklist singkat

- [ ] Server dihentikan sebelum restore.
- [ ] Restore hanya ke `thesora_hard_problem_test`; `thesora_db` tidak disentuh.
- [ ] `GET /health/db` menunjukkan `thesora_hard_problem_test`.
- [ ] State awal: Dosen 4 `used=4`, submission 27/28/29 `diterima`, tanpa assignment.
- [ ] Tiga terminal login sekali, tanpa mencetak password/JWT.
- [ ] Barrier menunjukkan tiga file `*.ready` sebelum tembakan.
- [ ] Hasil: satu `201`, dua `409` (atau `503` yang di-retry sekali lalu `409`).
- [ ] Assignment baru hanya satu; Dosen 4 `used=5`, `reserved=0`.
- [ ] Tidak ada password atau JWT yang tersimpan di laporan/log.
