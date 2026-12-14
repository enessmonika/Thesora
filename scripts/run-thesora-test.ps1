<#
.SYNOPSIS
    External runner: uji alur Thesora dengan tiga mahasiswa asli + Kaprodi.

.DESCRIPTION
    Mengoperasikan sistem Thesora yang SUDAH berjalan melalui API resmi:
    login, pengajuan judul, peninjauan Kaprodi, lalu pendaftaran dosen
    pembimbing (ID 4 dan 7) oleh ketiga mahasiswa secara bersamaan.
    Hasil diverifikasi lewat API dan database asli (thesora_db).

    Password diminta tersembunyi; tidak pernah dicetak atau disimpan.

.EXAMPLE
    cd C:\xampp\htdocs\Thesora
    .\scripts\run-thesora-test.ps1
#>
#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$ApiBaseUrl = 'http://127.0.0.1:8000',
    [string[]]$StudentNims = @('2022001005', '2024001005', '2022001010'),
    [int[]]$SupervisorIds = @(4, 7),
    [string]$ReportFile = '',
    [switch]$Yes
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Net.Http | Out-Null } catch { }
[System.Net.ServicePointManager]::DefaultConnectionLimit = 100

$ScriptRoot = $PSScriptRoot
$ProjectRoot = Split-Path -Parent $ScriptRoot
if (-not $ReportFile) { $ReportFile = Join-Path $ProjectRoot 'laporan-simulasi-daffa-dian-farhan.json' }
$BackendEnv = Join-Path $ProjectRoot 'backend\.env'
$MySqlExe = 'C:\xampp\mysql\bin\mysql.exe'

if ($StudentNims.Count -ne 3) { throw 'Butuh tepat 3 NIM mahasiswa.' }
if ($SupervisorIds.Count -ne 2 -or $SupervisorIds[0] -eq $SupervisorIds[1]) { throw 'Butuh dua ID dosen berbeda.' }

$script:HttpClient = $null
$script:Report = [ordered]@{
    generatedAt = (Get-Date).ToString('o')
    apiBaseUrl = $ApiBaseUrl
    students = @()
    requests = (New-Object System.Collections.ArrayList)
    databaseVerification = @()
    status = 'RUNNING'
}

function Write-Stage {
    param([string]$Text, [string]$Status = '')
    if ($Status) { Write-Host ("[{0}] {1}" -f $Status, $Text) -ForegroundColor $(switch ($Status) { 'PASS' { 'Green' } 'FAIL' { 'Red' } 'WARN' { 'Yellow' } default { 'Cyan' } }) }
    else { Write-Host $Text -ForegroundColor Cyan }
}

function Get-HttpClient {
    if ($null -eq $script:HttpClient) {
        $c = New-Object System.Net.Http.HttpClient
        $c.Timeout = [TimeSpan]::FromSeconds(120)
        $script:HttpClient = $c
    }
    return $script:HttpClient
}

function New-ApiTask {
    param([string]$Method, [string]$Path, $Body, [string]$Token, $Meta)
    $client = Get-HttpClient
    $m = [System.Net.Http.HttpMethod]::Get
    if ($Method -eq 'POST') { $m = [System.Net.Http.HttpMethod]::Post }
    elseif ($Method -eq 'PATCH') { $m = [System.Net.Http.HttpMethod]::Patch }
    $req = New-Object System.Net.Http.HttpRequestMessage($m, ($ApiBaseUrl.TrimEnd('/') + $Path))
    if ($Token) { $req.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $Token) }
    if ($null -ne $Body) { $req.Content = New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Depth 8 -Compress), [System.Text.Encoding]::UTF8, 'application/json') }
    return [PSCustomObject]@{ Task = $client.SendAsync($req); Meta = $Meta; StartedAt = [DateTime]::UtcNow }
}

function Receive-ApiTask {
    param($Item)
    $end = [DateTime]::UtcNow
    try {
        $resp = $Item.Task.GetAwaiter().GetResult()
        $body = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $status = [int]$resp.StatusCode
        $resp.Dispose()
    }
    catch {
        return [PSCustomObject]@{ Meta = $Item.Meta; Status = 0; Body = $_.Exception.Message; StartedAt = $Item.StartedAt; FinishedAt = $end; ElapsedMs = [Math]::Round(($end - $Item.StartedAt).TotalMilliseconds, 1) }
    }
    return [PSCustomObject]@{ Meta = $Item.Meta; Status = $status; Body = $body; StartedAt = $Item.StartedAt; FinishedAt = $end; ElapsedMs = [Math]::Round(($end - $Item.StartedAt).TotalMilliseconds, 1) }
}

function Invoke-Api {
    param([string]$Method, [string]$Path, $Body, [string]$Token, $Meta = @{})
    $item = New-ApiTask -Method $Method -Path $Path -Body $Body -Token $Token -Meta $Meta
    $result = Receive-ApiTask -Item $item
    [void]$script:Report.requests.Add([PSCustomObject]@{ path = $Path; method = $Method; status = $result.Status; elapsedMs = $result.ElapsedMs; meta = $Meta })
    return $result
}

function ConvertFrom-ApiBody {
    param([string]$Body)
    if (-not $Body) { return $null }
    try { return $Body | ConvertFrom-Json } catch { return $null }
}

function Read-HiddenSecret {
    param([string]$Prompt)
    $secure = Read-Host -AsSecureString $Prompt
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Invoke-DbQuery {
    param([string]$Sql)
    $values = @{}
    foreach ($line in Get-Content -LiteralPath $BackendEnv) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $values[$matches[1]] = $matches[2].Trim() }
    }
    $args2 = @('-h', $values['DB_HOST'], '-P', $values['DB_PORT'], '-u', $values['DB_USER'], '-N', '-B', '--default-character-set=utf8mb4', $values['DB_NAME'])
    $old = $env:MYSQL_PWD
    try {
        if ($values['DB_PASSWORD']) { $env:MYSQL_PWD = $values['DB_PASSWORD'] }
        $out = ("SET SESSION tx_read_only = 1;`n" + $Sql) | & $MySqlExe @args2 2>&1
        $code = $LASTEXITCODE
    }
    finally { $env:MYSQL_PWD = $old }
    if ($code -ne 0) { throw "mysql gagal: $($out -join ' | ')" }
    return @($out | ForEach-Object { "$_" })
}

function Test-Overlap {
    param($A, $B)
    return ([Math]::Max($A.StartedAt.Ticks, $B.StartedAt.Ticks) -lt [Math]::Min($A.FinishedAt.Ticks, $B.FinishedAt.Ticks))
}

# ---------------------------------------------------------------------------
# 1. Preflight
# ---------------------------------------------------------------------------
Write-Stage 'THESORA EXTERNAL AUTOMATION RUNNER'
Write-Stage 'Memeriksa backend dan database asli...'
$health = Invoke-Api -Method 'GET' -Path '/health/db' -Body $null -Token ''
if ($health.Status -ne 200) { throw "Backend tidak sehat (HTTP $($health.Status))." }
$healthDb = [string](ConvertFrom-ApiBody $health.Body).database
if ($healthDb -eq 'thesora_db') { Write-Stage "Backend aktif pada database asli: $healthDb" 'PASS' }
else { Write-Stage "Backend memakai '$healthDb', bukan thesora_db. Hentikan." 'FAIL'; exit 2 }

$dbLine = [string]((Invoke-DbQuery 'SELECT DATABASE(), @@port;') | Select-Object -First 1); $dbInfo = $dbLine.Trim() -split '\s+'
if ($dbInfo[0] -ne 'thesora_db') { Write-Stage "mysql menunjuk '$($dbInfo[0])'. Hentikan." 'FAIL'; exit 2 }
Write-Stage "mysql: $($dbInfo[0]) @ 127.0.0.1:$($dbInfo[1])" 'PASS'

$studentRows = @(Invoke-DbQuery ("SELECT student_number, full_name FROM students WHERE student_number IN ('" + ($StudentNims -join "','") + "') ORDER BY student_number;"))
if ($studentRows.Count -ne 3) { throw "Hanya $($studentRows.Count) dari 3 NIM ditemukan di database." }
foreach ($row in $studentRows) { Write-Stage ("Mahasiswa ditemukan: " + ($row -replace "`t", ' | ')) 'PASS' }

# ---------------------------------------------------------------------------
# 2. Kredensial & login
# ---------------------------------------------------------------------------
Write-Stage 'Login (password diminta tersembunyi, tidak dicetak)...'
$studentSecrets = @{}
foreach ($row in $studentRows) {
    $nim = ($row -split "`t")[0]
    $studentSecrets[$nim] = Read-HiddenSecret "Password mahasiswa $nim"
}
$kaprodiIdentifier = Read-Host 'NIP Kaprodi'
$kaprodiPassword = Read-HiddenSecret "Password Kaprodi $kaprodiIdentifier"

$studentTokens = @{}
foreach ($row in $studentRows) {
    $nim = ($row -split "`t")[0]
    $login = Invoke-Api -Method 'POST' -Path '/api/auth/login' -Body @{ identifier = $nim; password = $studentSecrets[$nim] } -Token ''
    if ($login.Status -ne 200) { Write-Stage "Login $nim gagal (HTTP $($login.Status))." 'FAIL'; throw "Login mahasiswa $nim gagal." }
    $studentTokens[$nim] = [string](ConvertFrom-ApiBody $login.Body).access_token
    Write-Stage "Login $nim berhasil" 'PASS'
}
$kaprodiLogin = Invoke-Api -Method 'POST' -Path '/api/auth/login' -Body @{ identifier = $kaprodiIdentifier; password = $kaprodiPassword } -Token ''
if ($kaprodiLogin.Status -ne 200) { throw "Login Kaprodi gagal (HTTP $($kaprodiLogin.Status))." }
$kaprodiToken = [string](ConvertFrom-ApiBody $kaprodiLogin.Body).access_token
Write-Stage 'Login Kaprodi berhasil' 'PASS'

# ---------------------------------------------------------------------------
# 3. Pengajuan judul & peninjauan Kaprodi
# ---------------------------------------------------------------------------
$submissionByNim = @{}
foreach ($row in $studentRows) {
    $nim = ($row -split "`t")[0]
    $my = Invoke-Api -Method 'GET' -Path '/api/thesis-submissions/my' -Body $null -Token $studentTokens[$nim]
    $existing = @((ConvertFrom-ApiBody $my.Body) | Where-Object { $_.status -in @('menunggu_peninjauan', 'diterima', 'ditetapkan') }) | Select-Object -First 1
    if ($existing) {
        $submissionByNim[$nim] = [int]$existing.id
        Write-Stage "Pengajuan aktif $nim sudah ada (#$($existing.id), $($existing.status)); tidak ditimpa." 'WARN'
        continue
    }
    $submit = Invoke-Api -Method 'POST' -Path '/api/thesis-submissions' -Body @{
        title = "Uji otomasi $nim - alur akademik Thesora"
        research_background = 'Pengujian otomasi runner eksternal.'
        research_problem = 'Validasi alur pengajuan dan penetapan pembimbing.'
        research_objectives = 'Menguji sistem asli.'
        research_method = 'API resmi Thesora.'
    } -Token $studentTokens[$nim]
    if ($submit.Status -eq 201) {
        $submissionByNim[$nim] = [int](ConvertFrom-ApiBody $submit.Body).id
        Write-Stage "Pengajuan judul $nim dibuat (#$($submissionByNim[$nim]))" 'PASS'
    }
    else { Write-Stage "Pengajuan $nim gagal (HTTP $($submit.Status)): $($submit.Body)" 'FAIL' }
}

foreach ($nim in $submissionByNim.Keys) {
    $submissionId = $submissionByNim[$nim]
    $statusRow = (Invoke-DbQuery "SELECT status FROM thesis_submissions WHERE id=$submissionId;")[0]
    if ($statusRow -eq 'menunggu_peninjauan') {
        $approve = Invoke-Api -Method 'PATCH' -Path "/api/kaprodi/thesis-submissions/$submissionId/status" -Body @{ status = 'diterima' } -Token $kaprodiToken
        Write-Stage "Kaprodi memproses $nim (#$submissionId): HTTP $($approve.Status)" $(if ($approve.Status -ge 200 -and $approve.Status -lt 300) { 'PASS' } else { 'FAIL' })
    }
    else { Write-Stage "Pengajuan $nim (#$submissionId) sudah berstatus $statusRow; tidak diubah." 'WARN' }
}

# ---------------------------------------------------------------------------
# 4. Pendaftaran dosen secara bersamaan
# ---------------------------------------------------------------------------
Write-Stage ("Mengirim pendaftaran dosen ID {0} dan {1} secara bersamaan untuk {2} mahasiswa..." -f $SupervisorIds[0], $SupervisorIds[1], $submissionByNim.Count)
$tasks = foreach ($nim in $submissionByNim.Keys) {
    New-ApiTask -Method 'POST' -Path '/api/mahasiswa/supervisor-registrations' `
        -Body @{ supervisor_1_id = $SupervisorIds[0]; supervisor_2_id = $SupervisorIds[1] } `
        -Token $studentTokens[$nim] -Meta @{ nim = $nim; submissionId = $submissionByNim[$nim] }
}
$raceResults = @($tasks | ForEach-Object { Receive-ApiTask -Item $_ })
foreach ($r in $raceResults) {
    Write-Stage ("{0}: HTTP {1} ({2} ms) {3}" -f $r.Meta.nim, $r.Status, $r.ElapsedMs, [string]$r.Body) $(if ($r.Status -ge 200 -and $r.Status -lt 300) { 'PASS' } elseif ($r.Status -eq 409) { 'WARN' } else { 'FAIL' })
    [void]$script:Report.requests.Add([PSCustomObject]@{ path = '/api/mahasiswa/supervisor-registrations'; method = 'POST'; status = $r.Status; elapsedMs = $r.ElapsedMs; meta = $r.Meta })
}
$overlapPairs = @(
    [PSCustomObject]@{ i = 0; j = 1 }, [PSCustomObject]@{ i = 0; j = 2 }, [PSCustomObject]@{ i = 1; j = 2 }
)
$overlaps = @($overlapPairs | Where-Object { $_.i -lt $raceResults.Count -and $_.j -lt $raceResults.Count } | ForEach-Object { Test-Overlap -A $raceResults[$_.i] -B $raceResults[$_.j] })
Write-Stage ("Overlap pairwise: {0}" -f ($overlaps -join ', ')) $(if (@($overlaps | Where-Object { -not $_ }).Count -eq 0) { 'PASS' } else { 'WARN' })

$successCount = @($raceResults | Where-Object { $_.Status -ge 200 -and $_.Status -lt 300 }).Count
$conflictCount = @($raceResults | Where-Object { $_.Status -eq 409 }).Count
$serverErrorCount = @($raceResults | Where-Object { $_.Status -ge 500 -or $_.Status -eq 0 }).Count

# ---------------------------------------------------------------------------
# 5. Verifikasi database
# ---------------------------------------------------------------------------
Write-Stage 'Memverifikasi kuota dan assignment di database asli...'
$supList = $SupervisorIds -join ','
$quotaRows = @(Invoke-DbQuery "SELECT lecturer_id,max_quota,used_quota,reserved_quota,(SELECT COUNT(*) FROM supervisor_assignments sa WHERE sa.supervisor_1_id=q.lecturer_id OR sa.supervisor_2_id=q.lecturer_id) FROM lecturer_quotas q WHERE lecturer_id IN ($supList) ORDER BY lecturer_id;")
$subList = (@($submissionByNim.Values) -join ',')
$assignmentRows = @(Invoke-DbQuery "SELECT submission_id,COUNT(*) FROM supervisor_assignments WHERE submission_id IN ($subList) GROUP BY submission_id;")
$dupRows = @(Invoke-DbQuery "SELECT submission_id,COUNT(*) FROM supervisor_assignments WHERE submission_id IN ($subList) GROUP BY submission_id HAVING COUNT(*)>1;")
$overbooked = @($quotaRows | Where-Object { $p = $_ -split "`t"; ([int]$p[2] + [int]$p[3]) -gt [int]$p[1] })

$script:Report.databaseVerification = @(
    [PSCustomObject]@{ name = 'kuota_dosen'; rows = $quotaRows }
    [PSCustomObject]@{ name = 'assignment_per_submission'; rows = $assignmentRows }
    [PSCustomObject]@{ name = 'assignment_ganda'; pass = ($dupRows.Count -eq 0); rows = $dupRows }
    [PSCustomObject]@{ name = 'overbooking'; pass = ($overbooked.Count -eq 0); rows = $overbooked }
)
foreach ($row in $quotaRows) { Write-Stage ("Kuota: lecturer,max,used,reserved,assignments = $row") 'INFO' }
Write-Stage ("Assignment tersimpan: {0}" -f $assignmentRows.Count) 'PASS'
Write-Stage ("Assignment ganda: {0}" -f $dupRows.Count) $(if ($dupRows.Count -eq 0) { 'PASS' } else { 'FAIL' })
Write-Stage ("Kuota terlampaui: {0}" -f $overbooked.Count) $(if ($overbooked.Count -eq 0) { 'PASS' } else { 'FAIL' })

$script:Report.students = @($studentRows | ForEach-Object {
    $p = $_ -split "`t"
    [PSCustomObject]@{ nim = $p[0]; name = $p[1]; submissionId = $submissionByNim[$p[0]] }
})
$script:Report.summary = [PSCustomObject]@{
    studentsProcessed = $submissionByNim.Count
    raceRequests = $raceResults.Count
    raceSuccess = $successCount
    raceConflicts = $conflictCount
    raceServerErrors = $serverErrorCount
    allOverlap = (@($overlaps | Where-Object { -not $_ }).Count -eq 0)
    quotaOverbooked = ($overbooked.Count -gt 0)
    duplicateAssignments = ($dupRows.Count -gt 0)
}
$script:Report.status = if ($serverErrorCount -eq 0 -and $overbooked.Count -eq 0 -and $dupRows.Count -eq 0) { 'PASS' } else { 'FAIL' }
[System.IO.File]::WriteAllText($ReportFile, ($script:Report | ConvertTo-Json -Depth 10), (New-Object System.Text.UTF8Encoding($false)))
Write-Stage "Laporan: $ReportFile" 'PASS'

if ($script:HttpClient) { $script:HttpClient.Dispose() }
if ($script:Report.status -eq 'PASS') { Write-Stage 'SELESAI: transaksi terverifikasi di database asli.' 'PASS'; exit 0 }
Write-Stage 'SELESAI DENGAN KEGAGALAN: periksa laporan.' 'FAIL'
exit 1
