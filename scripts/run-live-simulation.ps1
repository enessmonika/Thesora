<#
.SYNOPSIS
    Entry point simulasi Thesora: LIVE (UI asli + DB uji) atau REAL DATA (DB asli).

.DESCRIPTION
    Mode:
      Live (default) - satu terminal: backend/frontend lokal, fixture sintetis
                       terisolasi, simulasi tiga request bersamaan, laporan.
                       Dikelola oleh scripts/run-hard-problem.ps1 -Mode Live.
      CheckOnly      - pemeriksaan read-only untuk mode Live.
      RealData       - memakai database ASLI yang dikonfigurasi backend/.env
                       (bukan database uji). Audit read-only ditampilkan lebih
                       dulu. Perubahan data asli HANYA dilakukan jika:
                         - parameter -ConfirmRealData diberikan,
                         - 3 NIM (-StudentNims) dan 2 dosen (-Supervisor1Id/-Supervisor2Id),
                         - frasa konfirmasi 'UBAH DATA ASLI' diketik,
                         - password ketiga akun dimasukkan (tidak pernah dicetak),
                         - backend yang berjalan memang terhubung ke database asli.

    Tidak memakai Python/Bash/Playwright/Selenium/browser automation.

.EXAMPLE
    cd C:\xampp\htdocs\Thesora
    .\scripts\run-live-simulation.ps1

.EXAMPLE
    .\scripts\run-live-simulation.ps1 -Mode RealData -AuditOnly

.EXAMPLE
    .\scripts\run-live-simulation.ps1 -Mode RealData -ConfirmRealData `
        -StudentNims '2022...','2024...','2024...' -Supervisor1Id 4 -Supervisor2Id 7
#>
#requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Live', 'CheckOnly', 'RealData')]
    [string]$Mode = 'Live',

    [switch]$Yes,
    [switch]$NoBrowser,

    # Password akun sintetis (mode Live). Tidak pernah dicetak.
    [string]$SyntheticPassword = 'ExtremeTestOnly!2026',

    [int]$TimeoutSeconds = 90,

    [string]$ApiBaseUrl = 'http://127.0.0.1:8000',
    [string]$FrontendUrl = 'http://localhost:3000',

    [string]$DbHost = '127.0.0.1',
    [int]$DbPort = 3314,
    [string]$DbUser = 'root',
    [string]$DbPassword = '',
    [string]$DbName = 'thesora_hard_problem_test',

    [string]$MySqlExe = 'C:\xampp\mysql\bin\mysql.exe',

    # --- Mode RealData -----------------------------------------------------
    [switch]$AuditOnly,
    [switch]$ConfirmRealData,
    [string[]]$StudentNims = @(),
    [int]$Supervisor1Id = 0,
    [int]$Supervisor2Id = 0
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Net.Http | Out-Null } catch { }
[System.Net.ServicePointManager]::DefaultConnectionLimit = 1000
[System.Net.ServicePointManager]::Expect100Continue = $false

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Runner = Join-Path $PSScriptRoot 'run-hard-problem.ps1'
$OutputDir = Join-Path $PSScriptRoot 'extreme-challenge-output'
$SummaryFile = Join-Path $OutputDir 'hard-problem-summary.txt'
$ResultsFile = Join-Path $OutputDir 'hard-problem-results.json'
$ErrorsFile = Join-Path $OutputDir 'hard-problem-errors.txt'
$LiveViewFile = Join-Path $OutputDir 'hard-problem-live-view.txt'
$RealSummaryFile = Join-Path $OutputDir 'real-data-summary.txt'
$RealResultsFile = Join-Path $OutputDir 'real-data-results.json'
$RealErrorsFile = Join-Path $OutputDir 'real-data-errors.txt'

$script:HttpClient = $null
$script:RealErrors = New-Object System.Collections.ArrayList

# ---------------------------------------------------------------------------
# Util
# ---------------------------------------------------------------------------
function Write-TextFile {
    param([string]$Path, [string]$Text)
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function Add-RealError {
    param([string]$Message)
    [void]$script:RealErrors.Add(('{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message))
}

# ---------------------------------------------------------------------------
# Database asli (read-only; password tidak pernah dicetak)
# ---------------------------------------------------------------------------
function Read-BackendEnv {
    $path = Join-Path $ProjectRoot 'backend\.env'
    $values = @{}
    if (Test-Path -LiteralPath $path) {
        foreach ($line in Get-Content -LiteralPath $path) {
            if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
                $values[$matches[1]] = $matches[2].Trim()
            }
        }
    }
    return $values
}

function Get-DbSetting {
    param($EnvValues, [string]$Name, [string]$Default)
    $processValue = [Environment]::GetEnvironmentVariable($Name)
    if ($processValue) { return $processValue }
    if ($EnvValues.ContainsKey($Name) -and $EnvValues[$Name]) {
        return $EnvValues[$Name].Trim('"').Trim("'")
    }
    return $Default
}

function Get-RealDbTarget {
    $envValues = Read-BackendEnv
    return [PSCustomObject]@{
        host     = Get-DbSetting -EnvValues $envValues -Name 'DB_HOST' -Default '127.0.0.1'
        port     = [int](Get-DbSetting -EnvValues $envValues -Name 'DB_PORT' -Default '3314')
        db       = Get-DbSetting -EnvValues $envValues -Name 'DB_NAME' -Default 'thesora_db'
        user     = Get-DbSetting -EnvValues $envValues -Name 'DB_USER' -Default 'root'
        password = Get-DbSetting -EnvValues $envValues -Name 'DB_PASSWORD' -Default ''
    }
}

function Invoke-DbQuery {
    param($Target, [string]$Sql)
    if (-not (Test-Path -LiteralPath $MySqlExe)) { throw "mysql.exe tidak ditemukan: $MySqlExe" }
    $mysqlArgs = @('-h', $Target.host, '-P', "$($Target.port)", '-u', $Target.user, '-N', '-B', '--default-character-set=utf8mb4', $Target.db)
    $oldPwd = $env:MYSQL_PWD
    try {
        if ($Target.password) { $env:MYSQL_PWD = $Target.password }
        # Guard: sesi ini read-only; mode RealData tidak pernah menulis lewat SQL.
        $output = ("SET SESSION tx_read_only = 1;`n" + $Sql) | & $MySqlExe @mysqlArgs 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally { $env:MYSQL_PWD = $oldPwd }
    if ($exitCode -ne 0) { throw "mysql gagal (exit $exitCode): $($output -join ' | ')" }
    return @($output | ForEach-Object { "$_" })
}

function Get-RealDataAudit {
    param($Target)
    $info = (@(Invoke-DbQuery -Target $Target -Sql 'SELECT DATABASE(), @@port, VERSION();')[0]) -split "`t"
    $students = [int](@(Invoke-DbQuery -Target $Target -Sql 'SELECT COUNT(*) FROM students;')[0])
    $lecturers = [int](@(Invoke-DbQuery -Target $Target -Sql 'SELECT COUNT(*) FROM lecturers;')[0])
    $quotas = @(Invoke-DbQuery -Target $Target -Sql @'
SELECT q.lecturer_id, l.lecturer_number, l.full_name, q.max_quota, q.used_quota, q.reserved_quota
FROM lecturer_quotas q JOIN lecturers l ON l.id = q.lecturer_id
ORDER BY q.lecturer_id;
'@)
    $candidates = @(Invoke-DbQuery -Target $Target -Sql @'
SELECT s.student_number, ts.id, ts.status
FROM students s
JOIN thesis_submissions ts ON ts.student_id = s.id
WHERE ts.status = 'diterima'
  AND NOT EXISTS (SELECT 1 FROM supervisor_assignments sa WHERE sa.submission_id = ts.id)
  AND NOT EXISTS (SELECT 1 FROM supervisor_selection_requests sr WHERE sr.submission_id = ts.id AND sr.status = 'menunggu_peninjauan')
ORDER BY ts.id;
'@)
    return [PSCustomObject]@{
        database = $info[0]; port = [int]$info[1]; version = $info[2]
        students = $students; lecturers = $lecturers
        quotas = $quotas; candidates = $candidates
    }
}

function Show-RealDataAudit {
    param($Audit, $Target)
    Write-Host ''
    Write-Host '[REALDATA] Audit database asli (read-only)' -ForegroundColor Cyan
    Write-Host ("  Database target  : {0} @ {1}:{2} (MariaDB {3})" -f $Audit.database, $Target.host, $Target.port, $Audit.version)
    Write-Host ("  Jumlah mahasiswa : {0}" -f $Audit.students)
    Write-Host ("  Jumlah dosen     : {0}" -f $Audit.lecturers)
    Write-Host '  Kuota dosen:'
    foreach ($row in $Audit.quotas) {
        $p = $row -split "`t"
        $remaining = [Math]::Max(0, [int]$p[3] - [int]$p[4] - [int]$p[5])
        Write-Host ("    id={0} NIP={1} {2} max={3} used={4} reserved={5} sisa={6}" -f $p[0], $p[1], $p[2], $p[3], $p[4], $p[5], $remaining)
    }
    Write-Host '  Data mahasiswa yang akan digunakan:'
    if ($StudentNims.Count -eq 0) {
        Write-Host ('    (belum dipilih) Kandidat siap: {0} mahasiswa (pengajuan diterima, tanpa assignment/selection aktif).' -f $Audit.candidates.Count)
        foreach ($row in @($Audit.candidates | Select-Object -First 10)) {
            $p = $row -split "`t"
            Write-Host ("      NIM {0} | submission #{1} | {2}" -f $p[0], $p[1], $p[2])
        }
        if ($Audit.candidates.Count -gt 10) { Write-Host '      ... (daftar lengkap ditampilkan saat NIM dipilih)' }
    }
    else {
        foreach ($nim in $StudentNims) {
            $match = @($Audit.candidates | Where-Object { ($_ -split "`t")[0] -eq $nim })
            if ($match.Count -gt 0) { Write-Host ("    NIM {0} | submission #{1} | siap" -f $nim, (($match[0] -split "`t")[1])) }
            else { Write-Host ("    NIM {0} | TIDAK memenuhi syarat kandidat" -f $nim) -ForegroundColor Yellow }
        }
    }
}

function Show-RealDataPlan {
    param($Audit)
    Write-Host ''
    Write-Host '[REALDATA] Perubahan database yang AKAN terjadi (hanya setelah konfirmasi):' -ForegroundColor Yellow
    Write-Host '  - 3 request POST /api/mahasiswa/supervisor-registrations dari 3 mahasiswa ASLI terpilih.'
    Write-Host '  - Jika tersisa tepat 1 slot pada pasangan dosen: 1 assignment baru + 2 x HTTP 409.'
    Write-Host '  - used_quota kedua dosen target bertambah 1 (permanen sampai diubah manual).'
    Write-Host '  - Status submission pemenang berubah menjadi ditetapkan; dua lainnya tetap.'
    Write-Host '  - Notifikasi baru untuk mahasiswa dan Kaprodi.'
    Write-Host '  - TIDAK ada penghapusan data, reset database, atau perubahan pada mahasiswa lain.'
}

# ---------------------------------------------------------------------------
# HTTP (PowerShell 5.1 + .NET HttpClient)
# ---------------------------------------------------------------------------
function Get-HttpClient {
    if ($null -eq $script:HttpClient) {
        $client = New-Object System.Net.Http.HttpClient
        $client.Timeout = [TimeSpan]::FromSeconds(120)
        $script:HttpClient = $client
    }
    return $script:HttpClient
}

function Close-HttpClient {
    if ($null -ne $script:HttpClient) { $script:HttpClient.Dispose(); $script:HttpClient = $null }
}

function New-ApiTask {
    param([string]$Method, [string]$Path, $Body, [string]$Token, $Meta)
    $client = Get-HttpClient
    $methodObj = [System.Net.Http.HttpMethod]::Get
    if ($Method -eq 'POST') { $methodObj = [System.Net.Http.HttpMethod]::Post }
    $request = New-Object System.Net.Http.HttpRequestMessage($methodObj, ($ApiBaseUrl.TrimEnd('/') + $Path))
    if ($Token) { $request.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $Token) }
    if ($null -ne $Body) {
        $json = $Body | ConvertTo-Json -Depth 8 -Compress
        $request.Content = New-Object System.Net.Http.StringContent($json, [System.Text.Encoding]::UTF8, 'application/json')
    }
    return [PSCustomObject]@{ Task = $client.SendAsync($request); Meta = $Meta; StartedAt = [DateTime]::UtcNow }
}

function Receive-ApiTask {
    param($Item)
    $finished = [DateTime]::UtcNow
    try {
        $response = $Item.Task.GetAwaiter().GetResult()
        $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $status = [int]$response.StatusCode
        $response.Dispose()
    }
    catch {
        return [PSCustomObject]@{ Meta = $Item.Meta; Status = 0; Body = $_.Exception.Message; StartedAt = $Item.StartedAt; FinishedAt = $finished; ElapsedMs = [Math]::Round(($finished - $Item.StartedAt).TotalMilliseconds, 1) }
    }
    return [PSCustomObject]@{ Meta = $Item.Meta; Status = $status; Body = $body; StartedAt = $Item.StartedAt; FinishedAt = $finished; ElapsedMs = [Math]::Round(($finished - $Item.StartedAt).TotalMilliseconds, 1) }
}

function Invoke-ApiSync {
    param([string]$Method, [string]$Path, $Body, [string]$Token, $Meta)
    $item = New-ApiTask -Method $Method -Path $Path -Body $Body -Token $Token -Meta $Meta
    return Receive-ApiTask -Item $item
}

function ConvertFrom-ApiBody {
    param([string]$Body)
    if (-not $Body) { return $null }
    try { return $Body | ConvertFrom-Json } catch { return $null }
}

# ---------------------------------------------------------------------------
# REAL DATA mode
# ---------------------------------------------------------------------------
function Get-SelectedRealStudents {
    param($Target, [string[]]$Nims)
    $quoted = @($Nims | ForEach-Object { "'" + ($_ -replace "'", "''") + "'" }) -join ','
    $rows = @(Invoke-DbQuery -Target $Target -Sql @"
SELECT s.student_number, s.full_name, ts.id, ts.status
FROM students s
JOIN thesis_submissions ts ON ts.student_id = s.id
WHERE s.student_number IN ($quoted)
  AND ts.status = 'diterima'
  AND NOT EXISTS (SELECT 1 FROM supervisor_assignments sa WHERE sa.submission_id = ts.id)
  AND NOT EXISTS (SELECT 1 FROM supervisor_selection_requests sr WHERE sr.submission_id = ts.id AND sr.status = 'menunggu_peninjauan')
ORDER BY s.student_number;
"@)
    return @($rows | ForEach-Object {
        $p = $_ -split "`t"
        [PSCustomObject]@{ nim = $p[0]; name = $p[1]; submissionId = [int]$p[2]; status = $p[3] }
    })
}

function Invoke-RealDataMode {
    Write-Host '================================================' -ForegroundColor White
    Write-Host ' THESORA REAL DATA MODE' -ForegroundColor White
    Write-Host '================================================' -ForegroundColor White

    if ($ApiBaseUrl -notmatch '^http://(127\.0\.0\.1|localhost):\d+$') { throw "ApiBaseUrl bukan server lokal: $ApiBaseUrl" }

    $target = Get-RealDbTarget
    if ($target.db -eq 'thesora_quota_test' -or $target.db.EndsWith('_test')) {
        throw "Mode RealData membutuhkan database asli; '$($target.db)' adalah database uji."
    }
    Write-Host ("[REALDATA] Database target: {0} @ {1}:{2} (password tidak dicetak)" -f $target.db, $target.host, $target.port)

    $audit = Get-RealDataAudit -Target $target
    Show-RealDataAudit -Audit $audit -Target $target
    Show-RealDataPlan -Audit $audit

    $results = [ordered]@{
        generatedAt = (Get-Date).ToString('o')
        mode = 'RealData'
        status = 'AUDIT_ONLY'
        database = $audit.database
        counts = [PSCustomObject]@{ students = $audit.students; lecturers = $audit.lecturers }
        quotasBefore = @($audit.quotas)
        candidateCount = $audit.candidates.Count
    }

    if ($AuditOnly) {
        Write-Host ''
        Write-Host '[REALDATA] AuditOnly: tidak ada perubahan database.' -ForegroundColor Green
        Write-RealDataReports -Results $results
        return 0
    }
    if (-not $ConfirmRealData) {
        Write-Host ''
        Write-Host '[REALDATA] Belum ada perubahan. Untuk melanjutkan: -ConfirmRealData -StudentNims <3 NIM> -Supervisor1Id <id> -Supervisor2Id <id>.' -ForegroundColor Yellow
        Write-RealDataReports -Results $results
        return 0
    }

    if ($StudentNims.Count -ne 3) { throw 'Isi -StudentNims dengan tepat 3 NIM.' }
    if ($Supervisor1Id -le 0 -or $Supervisor2Id -le 0 -or $Supervisor1Id -eq $Supervisor2Id) { throw 'Isi -Supervisor1Id dan -Supervisor2Id dengan dua dosen berbeda.' }

    $selected = @(Get-SelectedRealStudents -Target $target -Nims $StudentNims)
    if ($selected.Count -ne 3) {
        throw "Ditemukan $($selected.Count) mahasiswa valid dari 3 NIM (butuh tepat 3: pengajuan diterima, tanpa assignment/selection aktif)."
    }
    Write-Host ''
    Write-Host '[REALDATA] Mahasiswa terpilih:'
    foreach ($s in $selected) { Write-Host ("  NIM {0} | {1} | submission #{2} | {3}" -f $s.nim, $s.name, $s.submissionId, $s.status) }

    $pairQuotaBefore = @(Invoke-DbQuery -Target $target -Sql "SELECT lecturer_id,max_quota,used_quota,reserved_quota FROM lecturer_quotas WHERE lecturer_id IN ($Supervisor1Id,$Supervisor2Id) ORDER BY lecturer_id;")
    if ($pairQuotaBefore.Count -ne 2) { throw "Kuota dosen $Supervisor1Id/$Supervisor2Id tidak lengkap." }
    Write-Host '[REALDATA] Kuota dosen target (sebelum):'
    foreach ($row in $pairQuotaBefore) { Write-Host "  lecturer,max,used,reserved = $row" }

    $phrase = Read-Host "Ketik 'UBAH DATA ASLI' untuk mengubah data pada $($target.db)"
    if ($phrase -ne 'UBAH DATA ASLI') { Write-Host '[REALDATA] Dibatalkan.'; Write-RealDataReports -Results $results; return 0 }

    # Password asli diminta interaktif; tidak pernah dicetak atau disimpan.
    $credentials = @{}
    foreach ($s in $selected) {
        $secure = Read-Host -AsSecureString "Password akun $($s.nim)"
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
        if (-not $plain) { throw "Password kosong untuk $($s.nim); dibatalkan." }
        $credentials[$s.nim] = $plain
    }

    # Backend HARUS sudah menunjuk database asli; runner tidak mengubah koneksi otomatis.
    $health = Invoke-ApiSync -Method 'GET' -Path '/health/db' -Body $null -Token '' -Meta @{}
    $backendDb = if ($health.Status -eq 200) { [string](ConvertFrom-ApiBody $health.Body).database } else { $null }
    if ($backendDb -ne $target.db) {
        throw "Backend di $ApiBaseUrl memakai database '$backendDb', bukan '$($target.db)'. RealData tidak mengubah koneksi backend otomatis; jalankan backend dengan konfigurasi database asli lalu ulangi."
    }

    $tokens = @{}
    foreach ($s in $selected) {
        $login = Invoke-ApiSync -Method 'POST' -Path '/api/auth/login' -Body @{ identifier = $s.nim; password = $credentials[$s.nim] } -Token '' -Meta @{ nim = $s.nim }
        if ($login.Status -eq 429) { throw 'Login dibatasi rate limit (HTTP 429).' }
        if ($login.Status -ne 200) { throw "Login $($s.nim) gagal (HTTP $($login.Status))." }
        $tokens[$s.nim] = [string](ConvertFrom-ApiBody $login.Body).access_token
    }

    Write-Host '[REALDATA] Mengirim 3 permintaan bersamaan...' -ForegroundColor Cyan
    $tasks = foreach ($s in $selected) {
        New-ApiTask -Method 'POST' -Path '/api/mahasiswa/supervisor-registrations' `
            -Body @{ supervisor_1_id = $Supervisor1Id; supervisor_2_id = $Supervisor2Id } `
            -Token $tokens[$s.nim] -Meta @{ nim = $s.nim; submissionId = $s.submissionId }
    }
    $httpResults = @($tasks | ForEach-Object { Receive-ApiTask -Item $_ })
    foreach ($r in $httpResults) {
        Write-Host ("  NIM {0}: HTTP {1} ({2} ms) {3}" -f $r.Meta.nim, $r.Status, $r.ElapsedMs, [string]$r.Body)
    }

    $subIds = ($selected | ForEach-Object { $_.submissionId }) -join ','
    $pairQuotaAfter = @(Invoke-DbQuery -Target $target -Sql "SELECT lecturer_id,max_quota,used_quota,reserved_quota FROM lecturer_quotas WHERE lecturer_id IN ($Supervisor1Id,$Supervisor2Id) ORDER BY lecturer_id;")
    $assignments = @(Invoke-DbQuery -Target $target -Sql "SELECT submission_id,COUNT(*) FROM supervisor_assignments WHERE submission_id IN ($subIds) GROUP BY submission_id;")
    $statuses = @(Invoke-DbQuery -Target $target -Sql "SELECT id,status FROM thesis_submissions WHERE id IN ($subIds) ORDER BY id;")
    $overbooked = @($pairQuotaAfter | Where-Object { $p = $_ -split "`t"; ([int]$p[2] + [int]$p[3]) -gt [int]$p[1] })
    $reservedLeft = [int](@($pairQuotaAfter | ForEach-Object { [int](($_ -split "`t")[3]) } | Measure-Object -Sum).Sum)
    $successes = @($httpResults | Where-Object { $_.Status -ge 200 -and $_.Status -lt 300 })
    $conflicts = @($httpResults | Where-Object { $_.Status -eq 409 })
    $serverErrors = @($httpResults | Where-Object { $_.Status -ge 500 -or $_.Status -eq 0 })

    $checks = @(
        [PSCustomObject]@{ name = 'http.tanpa_5xx'; pass = ($serverErrors.Count -eq 0); actual = $serverErrors.Count },
        [PSCustomObject]@{ name = 'http.jumlah_tercatat'; pass = ($httpResults.Count -eq 3); actual = $httpResults.Count },
        [PSCustomObject]@{ name = 'http.sukses_atau_409'; pass = (($successes.Count + $conflicts.Count) -eq 3); actual = "2xx=$($successes.Count) 409=$($conflicts.Count)" },
        [PSCustomObject]@{ name = 'db.tidak_overbooking'; pass = ($overbooked.Count -eq 0); actual = $overbooked.Count },
        [PSCustomObject]@{ name = 'db.tidak_ada_reservasi_tergantung'; pass = ($reservedLeft -eq 0); actual = $reservedLeft },
        [PSCustomObject]@{ name = 'db.assignment_tidak_ganda'; pass = (@($assignments | Where-Object { [int](($_ -split "`t")[1]) -gt 1 }).Count -eq 0); actual = $assignments.Count },
        [PSCustomObject]@{ name = 'db.assignment_sesuai_sukses'; pass = ($assignments.Count -eq $successes.Count); actual = "assignments=$($assignments.Count) success=$($successes.Count)" }
    )
    foreach ($c in $checks) {
        Write-Host ("  [VERIFY] {0,-36} {1} (actual={2})" -f $c.name, $(if ($c.pass) { 'PASS' } else { 'FAIL' }), $c.actual) -ForegroundColor $(if ($c.pass) { 'Green' } else { 'Red' })
    }

    $failed = @($checks | Where-Object { -not $_.pass })
    $results['status'] = if ($failed.Count -eq 0) { 'PASS' } else { 'FAIL' }
    $results['selectedStudents'] = @($selected | ForEach-Object { [PSCustomObject]@{ nim = $_.nim; name = $_.name; submissionId = $_.submissionId } })
    $results['supervisors'] = @($Supervisor1Id, $Supervisor2Id)
    $results['quotasBefore'] = $pairQuotaBefore
    $results['quotasAfter'] = $pairQuotaAfter
    $results['http'] = @($httpResults | ForEach-Object { [PSCustomObject]@{ nim = $_.Meta.nim; status = $_.Status; elapsedMs = $_.ElapsedMs; startedAt = $_.StartedAt.ToString('o'); finishedAt = $_.FinishedAt.ToString('o'); body = $_.Body } })
    $results['verification'] = $checks
    Write-RealDataReports -Results $results

    if (-not $NoBrowser) {
        try { Start-Process $FrontendUrl; Write-Host "[REALDATA] Browser dibuka: $FrontendUrl" -ForegroundColor Cyan } catch { }
    }
    if ($failed.Count -gt 0) { return 1 }
    return 0
}

function Write-RealDataReports {
    param($Results)
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    Write-TextFile -Path $RealResultsFile -Text ($Results | ConvertTo-Json -Depth 10)

    $lines = New-Object System.Collections.ArrayList
    [void]$lines.Add('Thesora Real Data Mode - summary')
    [void]$lines.Add("Generated : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    [void]$lines.Add("Status    : $($Results['status'])")
    [void]$lines.Add("Database  : $($Results['database']) (database asli)")
    if ($Results['counts']) {
        [void]$lines.Add("Mahasiswa : $($Results['counts'].students) | Dosen: $($Results['counts'].lecturers)")
    }
    [void]$lines.Add("Kandidat  : $($Results['candidateCount'])")
    [void]$lines.Add('')
    if ($Results.Contains('selectedStudents')) {
        [void]$lines.Add('Mahasiswa terpilih:')
        foreach ($s in $Results['selectedStudents']) { [void]$lines.Add(('  NIM {0} | {1} | submission #{2}' -f $s.nim, $s.name, $s.submissionId)) }
        [void]$lines.Add('')
        [void]$lines.Add('Kuota sebelum:')
        foreach ($row in $Results['quotasBefore']) { [void]$lines.Add("  $row") }
        [void]$lines.Add('Kuota sesudah:')
        foreach ($row in $Results['quotasAfter']) { [void]$lines.Add("  $row") }
        [void]$lines.Add('')
        [void]$lines.Add('HTTP:')
        foreach ($h in $Results['http']) { [void]$lines.Add(('  NIM {0}: HTTP {1} in {2} ms' -f $h.nim, $h.status, $h.elapsedMs)) }
        [void]$lines.Add('')
        [void]$lines.Add('Verifikasi:')
        foreach ($v in $Results['verification']) { [void]$lines.Add(('  [{0}] {1} actual={2}' -f $(if ($v.pass) { 'PASS' } else { 'FAIL' }), $v.name, $v.actual)) }
    }
    else {
        [void]$lines.Add('Tidak ada transaksi. Audit read-only saja.')
        [void]$lines.Add('Kuota dosen (read-only):')
        foreach ($row in $Results['quotasBefore']) { [void]$lines.Add("  $row") }
    }
    Write-TextFile -Path $RealSummaryFile -Text ($lines -join "`r`n")

    if ($script:RealErrors.Count -eq 0) { Write-TextFile -Path $RealErrorsFile -Text "Tidak ada error tercatat.`r`n" }
    else { Write-TextFile -Path $RealErrorsFile -Text (($script:RealErrors -join "`r`n") + "`r`n") }
}

# ---------------------------------------------------------------------------
# Dispatch
# ---------------------------------------------------------------------------
if ($Mode -eq 'RealData') {
    $exitCode = 1
    try { $exitCode = Invoke-RealDataMode }
    catch {
        Add-RealError "FATAL $($_.Exception.Message)"
        Write-Host "[REALDATA][ERROR] $($_.Exception.Message)" -ForegroundColor Red
        try { Write-RealDataReports -Results ([ordered]@{ generatedAt = (Get-Date).ToString('o'); mode = 'RealData'; status = 'ERROR'; database = $null; counts = $null; quotasBefore = @(); candidateCount = 0 }) } catch { }
        $exitCode = 1
    }
    finally { Close-HttpClient }
    exit $exitCode
}

if (-not (Test-Path -LiteralPath $Runner)) {
    throw "Runner tidak ditemukan: $Runner"
}
if ($DbName -in @('thesora_db', 'thesora_quota_test') -or -not $DbName.EndsWith('_test')) {
    throw "Database '$DbName' bukan database uji. Script menolak menyentuh database produksi pada mode $Mode."
}

Write-Host '================================================' -ForegroundColor White
Write-Host ' THESORA ONE-TERMINAL LIVE SIMULATION' -ForegroundColor White
Write-Host '================================================' -ForegroundColor White
Write-Host (" Mode      : {0}" -f $Mode)
Write-Host (" Frontend  : {0}" -f $FrontendUrl)
Write-Host (" Backend   : {0}" -f $ApiBaseUrl)
Write-Host (" Database  : {0} (UJI, bukan produksi)" -f $DbName)
Write-Host ''

$runnerArgs = @{
    Mode            = $Mode
    ApiBaseUrl      = $ApiBaseUrl
    FrontendUrl     = $FrontendUrl
    DbHost          = $DbHost
    DbPort          = $DbPort
    DbUser          = $DbUser
    DbPassword      = $DbPassword
    DbName          = $DbName
    TimeoutSeconds  = $TimeoutSeconds
    SyntheticPassword = $SyntheticPassword
}
if ($Yes) { $runnerArgs['Yes'] = $true }

& $Runner @runnerArgs
$runnerExit = $LASTEXITCODE

if ($Mode -eq 'Live') {
    if (-not $NoBrowser -and $runnerExit -ne 2) {
        try {
            Start-Process $FrontendUrl
            Write-Host "[LIVE] Browser dibuka menuju $FrontendUrl" -ForegroundColor Cyan
        }
        catch {
            Write-Host "[LIVE] Browser tidak dapat dibuka otomatis: $($_.Exception.Message)" -ForegroundColor Yellow
        }
    }

    Write-Host ''
    Write-Host '================================================' -ForegroundColor White
    Write-Host ' LIVE VIEW' -ForegroundColor White
    Write-Host '================================================' -ForegroundColor White
    Write-Host (" Website        : {0}" -f $FrontendUrl)
    Write-Host (" Login          : NIM mahasiswa sintetis / NIP Kaprodi sintetis")
    Write-Host (" Password       : nilai parameter -SyntheticPassword (tidak dicetak)")
    Write-Host (" Panduan akun   : {0}" -f $LiveViewFile)
    Write-Host (" Laporan        : {0}" -f $SummaryFile)
    Write-Host ("                  {0}" -f $ResultsFile)
    Write-Host ("                  {0}" -f $ErrorsFile)
    Write-Host ' Server tetap berjalan agar website dapat diperiksa.'
    Write-Host ' Bersihkan data sintetis setelah selesai: .\scripts\run-hard-problem.ps1 -Mode Cleanup'
}

exit $runnerExit
