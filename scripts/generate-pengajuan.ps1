<#
.SYNOPSIS
    Generate daftar mahasiswa yang belum mengajukan judul (read-only).

.DESCRIPTION
    Membaca thesora_db (dari backend/.env) secara read-only, mengidentifikasi
    mahasiswa aktif yang belum memiliki submission, dan menulis laporan
    JSON/CSV/MD ke scripts/reports/. Versi sebelumnya diarsipkan dengan
    timestamp sebelum ditimpa. Tidak membuat submission apa pun.
#>
#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$DbHost = '',
    [int]$DbPort = 0,
    [string]$DbName = '',
    [string]$DbUser = '',
    [string]$DbPassword = '',
    [string]$MySqlExe = 'C:\xampp\mysql\bin\mysql.exe',
    [switch]$NoBrowser
)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ScriptRoot = $PSScriptRoot
$ProjectRoot = Split-Path -Parent $ScriptRoot
$ReportDir = Join-Path $ScriptRoot 'reports'
New-Item -ItemType Directory -Path $ReportDir -Force | Out-Null

# --- Target database dari backend/.env (password tidak pernah dicetak) ---
$envValues = @{}
$envPath = Join-Path $ProjectRoot 'backend\.env'
foreach ($line in Get-Content -LiteralPath $envPath) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $envValues[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'") }
}
function Get-Setting([string]$Name, [string]$Override, [string]$Default) {
    if ($Override) { return $Override }
    $proc = [Environment]::GetEnvironmentVariable($Name)
    if ($proc) { return $proc }
    if ($envValues.ContainsKey($Name) -and $envValues[$Name]) { return $envValues[$Name] }
    return $Default
}
$target = [PSCustomObject]@{
    host = Get-Setting 'DB_HOST' $DbHost '127.0.0.1'
    port = if ($DbPort -gt 0) { $DbPort } else { [int](Get-Setting 'DB_PORT' '' '3314') }
    db = Get-Setting 'DB_NAME' $DbName 'thesora_db'
    user = Get-Setting 'DB_USER' $DbUser 'root'
    password = Get-Setting 'DB_PASSWORD' $DbPassword ''
}
if ($target.db -ne 'thesora_db') { throw "Target database '$($target.db)' bukan thesora_db. Dibatalkan." }
if (-not (Test-Path -LiteralPath $MySqlExe)) { throw "mysql.exe tidak ditemukan: $MySqlExe" }
Write-Host "[generate-pengajuan] Database: $($target.db) @ $($target.host):$($target.port) (read-only)"
Write-Host '[generate-pengajuan] Memeriksa koneksi dan membaca mahasiswa...'

$sql = @'
SET SESSION tx_read_only = 1;
SELECT s.student_number, s.full_name, IFNULL(s.study_program, ''),
  IFNULL(s.faculty, ''),
  (SELECT COUNT(*) FROM thesis_submissions ts WHERE ts.student_id = s.id) AS submission_count,
  IFNULL((SELECT GROUP_CONCAT(ts2.status ORDER BY ts2.id) FROM thesis_submissions ts2 WHERE ts2.student_id = s.id), '') AS submission_statuses,
  IFNULL((SELECT GROUP_CONCAT(ts3.title ORDER BY ts3.id SEPARATOR ' | ') FROM thesis_submissions ts3 WHERE ts3.student_id = s.id), '') AS titles,
  (SELECT COUNT(*) FROM supervisor_selection_requests sr WHERE sr.student_id = s.id) AS selection_count,
  IFNULL((SELECT GROUP_CONCAT(sr2.status ORDER BY sr2.id) FROM supervisor_selection_requests sr2 WHERE sr2.student_id = s.id), '') AS selection_statuses,
  (SELECT COUNT(*) FROM supervisor_assignments sa JOIN thesis_submissions ts4 ON ts4.id = sa.submission_id WHERE ts4.student_id = s.id) AS assignment_count
FROM students s
JOIN users u ON u.id = s.user_id
WHERE u.is_active = 1
ORDER BY s.student_number;
'@
$mysqlArgs = @('-h', $target.host, '-P', "$($target.port)", '-u', $target.user, '-N', '-B', '--default-character-set=utf8mb4', $target.db)
$oldPwd = $env:MYSQL_PWD
try {
    if ($target.password) { $env:MYSQL_PWD = $target.password }
    $output = $sql | & $MySqlExe @mysqlArgs 2>&1
    $exitCode = $LASTEXITCODE
}
finally { $env:MYSQL_PWD = $oldPwd }
if ($exitCode -ne 0) { throw "mysql gagal (exit $exitCode): $($output -join ' | ')" }

$rows = @()
$no = 0
foreach ($line in @($output)) {
    if (-not $line) { continue }
    $p = $line -split "`t"
    if ($p.Count -lt 10) { continue }
    $no++
    $submissionCount = [int]$p[4]
    $assignmentCount = [int]$p[9]
    $title = if ($p[6]) { $p[6] } else { 'BELUM DIISI' }
    $unified = if ($assignmentCount -gt 0) { 'PEMBIMBING DITETAPKAN' }
        elseif ($p[8] -match 'perlu_perbaikan' -or $p[5] -match 'ditolak') { 'DITOLAK' }
        elseif ($p[8] -match 'disetujui' -or $p[5] -match 'diterima') { 'DISETUJUI' }
        elseif ($p[5] -match 'menunggu_peninjauan' -or $p[8] -match 'menunggu_peninjauan') { 'MENUNGGU PERSETUJUAN' }
        elseif ($submissionCount -eq 0) { 'BELUM MENGAJUKAN' }
        else { 'BELUM ADA PEMBIMBING' }
    $rows += [PSCustomObject]@{
        nomor = $no
        nim = $p[0]
        nama = $p[1]
        program_studi = $p[2]
        fakultas = $p[3]
        status_pengajuan = if ($submissionCount -gt 0) { 'SUDAH MENGAJUKAN' } else { 'BELUM MENGAJUKAN' }
        status_submission = if ($p[5]) { $p[5] } else { 'BELUM ADA' }
        judul = $title
        status_persetujuan_kaprodi = if ($p[5] -match 'diterima|ditetapkan') { 'DISETUJUI' } elseif ($p[5] -match 'ditolak') { 'DITOLAK' } elseif ($p[5] -match 'menunggu_peninjauan') { 'MENUNGGU PENINJAUAN' } else { 'BELUM DIPROSES' }
        status_selection = if ($p[8]) { $p[8] } else { 'BELUM ADA' }
        status_pembimbing = if ($assignmentCount -gt 0) { 'SUDAH DITETAPKAN' } else { 'BELUM DITETAPKAN' }
        status_terpadu = $unified
        jumlah_submission = $submissionCount
        jumlah_assignment = $assignmentCount
    }
}

$belum = @($rows | Where-Object { $_.status_pengajuan -eq 'BELUM MENGAJUKAN' })
$sudah = @($rows | Where-Object { $_.status_pengajuan -eq 'SUDAH MENGAJUKAN' })
$dupNims = @($rows | Group-Object nim | Where-Object { $_.Count -gt 1 } | ForEach-Object { $_.Name })
$incomplete = @($rows | Where-Object { -not $_.nim -or -not $_.nama })
$summary = [PSCustomObject]@{
    generatedAt = (Get-Date).ToString('o')
    database = $target.db
    totalMahasiswaAktif = $rows.Count
    sudahMemilikiSubmission = $sudah.Count
    belumMemilikiSubmission = $belum.Count
    memilikiAssignment = @($rows | Where-Object { $_.jumlah_assignment -gt 0 }).Count
    dataDuplikat = $dupNims.Count
    dataTidakLengkap = $incomplete.Count
}

# Arsipkan versi sebelumnya (jangan timpa tanpa cadangan).
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$archiveDir = Join-Path $ReportDir 'archive'
$baseNames = @('daftar-mahasiswa-belum-mengajukan.json', 'daftar-mahasiswa-belum-mengajukan.csv', 'daftar-mahasiswa-belum-mengajukan.md')
foreach ($name in $baseNames) {
    $existing = Join-Path $ReportDir $name
    if (Test-Path -LiteralPath $existing) {
        New-Item -ItemType Directory -Path $archiveDir -Force | Out-Null
        $archived = Join-Path $archiveDir ('{0}-{1}{2}' -f [IO.Path]::GetFileNameWithoutExtension($name), $stamp, [IO.Path]::GetExtension($name))
        Copy-Item -LiteralPath $existing -Destination $archived -Force
    }
}

$enc = New-Object System.Text.UTF8Encoding($false)

# Riwayat sinkronisasi (append-only, idempotent: hanya mencatat hasil baca read-only).
$syncLine = '{0} db={1} aktif={2} sudah={3} belum={4} assignment={5} duplikat={6} tidak_lengkap={7}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $target.db, $summary.totalMahasiswaAktif, $summary.sudahMemilikiSubmission, $summary.belumMemilikiSubmission, $summary.memilikiAssignment, $summary.dataDuplikat, $summary.dataTidakLengkap
[IO.File]::AppendAllText((Join-Path $ReportDir 'sinkronisasi.log'), $syncLine + "`r`n", $enc)

$payload = [PSCustomObject]@{ summary = $summary; daftar_belum_mengajukan = $belum; seluruh_mahasiswa = $rows }
[IO.File]::WriteAllText((Join-Path $ReportDir $baseNames[0]), ($payload | ConvertTo-Json -Depth 6), $enc)

$csvLines = New-Object System.Collections.ArrayList
[void]$csvLines.Add('Nomor,NIM,Nama,Program Studi,Fakultas,Status Pengajuan,Status Submission,Status Persetujuan Kaprodi,Status Penetapan Pembimbing,Judul')
$csvNo = 0
foreach ($r in $belum) {
    $csvNo++
    $vals = @($csvNo, $r.nim, $r.nama, $r.program_studi, $r.fakultas, $r.status_pengajuan, $r.status_submission, $r.status_persetujuan_kaprodi, $r.status_pembimbing, $r.judul) |
        ForEach-Object { '"' + ([string]$_ -replace '"', '""') + '"' }
    [void]$csvLines.Add(($vals -join ','))
}
[IO.File]::WriteAllText((Join-Path $ReportDir $baseNames[1]), (($csvLines -join "`r`n") + "`r`n"), $enc)

$md = New-Object System.Collections.ArrayList
[void]$md.Add('# Daftar Mahasiswa Belum Mengajukan Judul')
[void]$md.Add('')
[void]$md.Add("Dihasilkan: $($summary.generatedAt) | Database: $($target.db) (read-only)")
[void]$md.Add('')
[void]$md.Add("Total mahasiswa aktif: $($summary.totalMahasiswaAktif) | Sudah memiliki submission: $($summary.sudahMemilikiSubmission) | Belum memiliki submission: $($summary.belumMemilikiSubmission) | Memiliki assignment: $($summary.memilikiAssignment) | Duplikat: $($summary.dataDuplikat) | Tidak lengkap: $($summary.dataTidakLengkap)")
[void]$md.Add('')
[void]$md.Add('| No | NIM | Nama | Program Studi | Status Pengajuan | Status Submission | Persetujuan Kaprodi | Penetapan Pembimbing | Judul |')
[void]$md.Add('|---|---|---|---|---|---|---|---|---|')
$mdNo = 0
foreach ($r in $belum) {
    $mdNo++
    $line = '| {0} | {1} | {2} | {3} | {4} | {5} | {6} | {7} | {8} |' -f $mdNo, $r.nim, $r.nama, $r.program_studi, $r.status_pengajuan, $r.status_submission, $r.status_persetujuan_kaprodi, $r.status_pembimbing, $r.judul
    [void]$md.Add($line)
}
[IO.File]::WriteAllText((Join-Path $ReportDir $baseNames[2]), (($md -join "`r`n") + "`r`n"), $enc)

Write-Host ''
Write-Host 'THESORA AUTO-GENERATE'

# --- Verifikasi API & website (tanpa kredensial; endpoint terproteksi harus 401) ---
$apiStatus = 'TIDAK TERSEDIA'
$websiteStatus = 'TIDAK TERSEDIA'
$apiDetail = 'backend tidak merespons'
try {
    $health = Invoke-RestMethod 'http://127.0.0.1:8000/health/db' -TimeoutSec 5
    if ($health.database -eq $target.db) { $apiStatus = 'VERIFIED'; $apiDetail = "health/db=$($health.database)" }
    else { $apiDetail = "health/db=$($health.database)" }
}
catch { $apiDetail = $_.Exception.Message }
try {
    $page = Invoke-WebRequest 'http://127.0.0.1:8000/kaprodi/monitoring' -UseBasicParsing -TimeoutSec 10
    if ($page.StatusCode -eq 200) { $websiteStatus = 'VERIFIED' }
}
catch { $websiteStatus = 'TIDAK TERSEDIA' }

Write-Host ("Database             : CONNECTED ({0})" -f $target.db)
Write-Host ("Mahasiswa aktif      : {0}" -f $summary.totalMahasiswaAktif)
Write-Host ("Sudah mengajukan     : {0}" -f $summary.sudahMemilikiSubmission)
Write-Host ("Belum mengajukan     : {0}" -f $summary.belumMemilikiSubmission)
Write-Host ("Assignment           : {0}" -f $summary.memilikiAssignment)
Write-Host ("Duplikasi            : {0}" -f $summary.dataDuplikat)
Write-Host 'Laporan              : GENERATED'
Write-Host ("API                  : {0} ({1})" -f $apiStatus, $apiDetail)
Write-Host ("Website              : {0} (http://127.0.0.1:8000/kaprodi/monitoring)" -f $websiteStatus)
$finalStatus = if ($apiStatus -eq 'VERIFIED' -and $websiteStatus -eq 'VERIFIED') { 'GENERATED + VERIFIED' } else { 'GENERATED (website/API belum terverifikasi)' }
Write-Host ("Status               : {0}" -f $finalStatus)
if ($websiteStatus -eq 'VERIFIED') {
    Write-Host 'Website              : http://127.0.0.1:8000/kaprodi/monitoring'
    if (-not $NoBrowser) {
        try {
            Start-Process 'http://127.0.0.1:8000/kaprodi/monitoring'
            Write-Host '[generate-pengajuan] Browser dibuka pada halaman monitoring Kaprodi.'
        }
        catch {
            Write-Host "[generate-pengajuan] Browser tidak dapat dibuka otomatis: $($_.Exception.Message). Buka manual: http://127.0.0.1:8000/kaprodi/monitoring"
        }
    }
}
else {
    Write-Host '[generate-pengajuan] Website tidak terverifikasi; browser tidak dibuka. Jalankan backend terlebih dahulu (python -m uvicorn ... --port 8000).'
}
Write-Host "[generate-pengajuan] Total mahasiswa aktif      : $($summary.totalMahasiswaAktif)"
Write-Host "[generate-pengajuan] Sudah memiliki submission   : $($summary.sudahMemilikiSubmission)"
Write-Host "[generate-pengajuan] Belum memiliki submission   : $($summary.belumMemilikiSubmission)"
Write-Host "[generate-pengajuan] Memiliki assignment         : $($summary.memilikiAssignment)"
Write-Host "[generate-pengajuan] Data duplikat (NIM sama)    : $($summary.dataDuplikat)"
Write-Host "[generate-pengajuan] Data tidak lengkap          : $($summary.dataTidakLengkap)"
Write-Host "[generate-pengajuan] Hasil: $(Join-Path $ReportDir $baseNames[0])"
Write-Host "[generate-pengajuan]        $(Join-Path $ReportDir $baseNames[1])"
Write-Host "[generate-pengajuan]        $(Join-Path $ReportDir $baseNames[2])"
