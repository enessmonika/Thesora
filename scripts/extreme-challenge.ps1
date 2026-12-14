<#
.SYNOPSIS
    Extreme Challenge Thesora - dua perintah pada database ASLI.

.DESCRIPTION
    Mode:
      Start     - memakai database asli (default dari backend/.env, biasanya
                  thesora_db) dan frontend yang aktif. Jika backend port 8000
                  teridentifikasi sebagai backend project ini tetapi memakai
                  database uji, proses itu dihentikan lalu dijalankan ulang
                  dengan backend/.env. Seluruh mahasiswa/dosen diambil dari DB.
                  Runner TIDAK meminta password mahasiswa: login hanya lewat API
                  resmi dan, bila kredensial operator tersedia, -CredentialsFile.
                  Tanpa mekanisme autentikasi yang sah, script berhenti dengan
                  hambatan spesifik (tidak memalsukan hasil).
      Cleanup   - menghapus HANYA transaksi yang tercatat di manifest run.
                  Membuat backup database lebih dulu, lalu mengembalikan kuota
                  berdasarkan sisa assignment yang benar.
      CheckOnly - pemeriksaan read-only tanpa mengubah data.

    Kredensial (JSON, tidak pernah dicetak):
      {
        "kaprodi": { "identifier": "<NIP>", "password": "<password>" },
        "students": [ { "nim": "<NIM>", "password": "<password>" }, ... ]
      }

    Batasan: PowerShell 5.1, mysql.exe XAMPP untuk database, API backend asli,
    tanpa Python/Playwright/Selenium/browser automation, tanpa terminal kedua.

.EXAMPLE
    .\scripts\extreme-challenge.ps1 -Mode CheckOnly

.EXAMPLE
    .\scripts\extreme-challenge.ps1 -Mode Start -CredentialsFile .\scripts\extreme-credentials.json

.EXAMPLE
    .\scripts\extreme-challenge.ps1 -Mode Cleanup
#>
#requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('CheckOnly', 'Start', 'Cleanup')]
    [string]$Mode = 'CheckOnly',

    [string]$CredentialsFile = '',

    # Sumber autentikasi Kaprodi resmi selain CredentialsFile (opsional).
    # Token harus berasal dari login resmi; runner tidak pernah memforge token.
    [string]$KaprodiIdentifier = '',
    [string]$KaprodiPassword = '',
    [string]$KaprodiTokenFile = '',

    # Memakai delegasi test-only (memerlukan THESORA_TEST_DELEGATION=true pada
    # server lokal); kredensial Kaprodi tetap wajib.
    [switch]$UseTestDelegation,

    [string]$ApiBaseUrl = 'http://127.0.0.1:8000',
    # Single-server: frontend React disajikan FastAPI pada port 8000.
    [string]$FrontendUrl = 'http://127.0.0.1:8000',

    # Kosong = ambil dari backend/.env (database yang memang dipakai backend).
    [string]$DbHost = '',
    [int]$DbPort = 0,
    [string]$DbUser = '',
    [string]$DbPassword = '',
    [string]$DbName = '',

    [string]$MySqlExe = 'C:\xampp\mysql\bin\mysql.exe',
    [string]$OutputDir = '',
    [switch]$Force
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Net.Http | Out-Null } catch { }
[System.Net.ServicePointManager]::DefaultConnectionLimit = 1000
[System.Net.ServicePointManager]::Expect100Continue = $false

$ScriptRoot = $PSScriptRoot
$ProjectRoot = Split-Path -Parent $ScriptRoot
if (-not $OutputDir) { $OutputDir = Join-Path $ScriptRoot 'extreme-challenge-output' }
$ManifestFile = Join-Path $OutputDir 'extreme-real-manifest.json'
$SummaryFile = Join-Path $OutputDir 'extreme-challenge-summary.txt'
$ResultsFile = Join-Path $OutputDir 'extreme-challenge-results.json'
$ErrorsFile = Join-Path $OutputDir 'extreme-challenge-errors.txt'
$LockFile = Join-Path $OutputDir '.extreme-challenge.lock'

$script:HttpClient = $null
$script:Errors = New-Object System.Collections.ArrayList
$script:DbTarget = $null

# ---------------------------------------------------------------------------
# Util
# ---------------------------------------------------------------------------
function Write-TextFile {
    param([string]$Path, [string]$Text)
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function Add-Err {
    param([string]$Message)
    [void]$script:Errors.Add(('{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message))
}

function Write-Step {
    param([string]$Text, [string]$Status = '')
    $line = if ($Status) { '[{0}] {1}' -f $Status, $Text } else { $Text }
    $color = switch ($Status) { 'PASS' { 'Green' } 'FAIL' { 'Red' } 'WARN' { 'Yellow' } default { 'Gray' } }
    Write-Host $line -ForegroundColor $color
}

# ---------------------------------------------------------------------------
# Database target dari backend/.env (password tidak pernah dicetak)
# ---------------------------------------------------------------------------
function Read-BackendEnv {
    $path = Join-Path $ProjectRoot 'backend\.env'
    $values = @{}
    if (Test-Path -LiteralPath $path) {
        foreach ($line in Get-Content -LiteralPath $path) {
            if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $values[$matches[1]] = $matches[2].Trim() }
        }
    }
    return $values
}

function Get-DbSetting {
    param($EnvValues, [string]$Name, [string]$Default)
    $processValue = [Environment]::GetEnvironmentVariable($Name)
    if ($processValue) { return $processValue }
    if ($EnvValues.ContainsKey($Name) -and $EnvValues[$Name]) { return $EnvValues[$Name].Trim('"').Trim("'") }
    return $Default
}

function Get-DbTarget {
    $envValues = Read-BackendEnv
    $target = [PSCustomObject]@{
        host     = if ($DbHost) { $DbHost } else { Get-DbSetting -EnvValues $envValues -Name 'DB_HOST' -Default '127.0.0.1' }
        port     = if ($DbPort -gt 0) { $DbPort } else { [int](Get-DbSetting -EnvValues $envValues -Name 'DB_PORT' -Default '3314') }
        db       = if ($DbName) { $DbName } else { Get-DbSetting -EnvValues $envValues -Name 'DB_NAME' -Default 'thesora_db' }
        user     = if ($DbUser) { $DbUser } else { Get-DbSetting -EnvValues $envValues -Name 'DB_USER' -Default 'root' }
        password = if ($DbPassword) { $DbPassword } else { Get-DbSetting -EnvValues $envValues -Name 'DB_PASSWORD' -Default '' }
    }
    if ($target.db -eq 'thesora_quota_test' -or $target.db.EndsWith('_test')) {
        throw "Mode extreme challenge real-data menolak database uji '$($target.db)'. Gunakan database asli."
    }
    return $target
}

function Invoke-DbQuery {
    param([string]$Sql, [switch]$ReadOnly)
    $target = $script:DbTarget
    $mysqlArgs = @('-h', $target.host, '-P', "$($target.port)", '-u', $target.user, '-N', '-B', '--default-character-set=utf8mb4', $target.db)
    $oldPwd = $env:MYSQL_PWD
    try {
        if ($target.password) { $env:MYSQL_PWD = $target.password }
        $prefix = if ($ReadOnly) { "SET SESSION tx_read_only = 1;`n" } else { '' }
        $output = ($prefix + $Sql) | & $MySqlExe @mysqlArgs 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally { $env:MYSQL_PWD = $oldPwd }
    if ($exitCode -ne 0) { throw "mysql gagal (exit $exitCode): $($output -join ' | ')" }
    return @($output | ForEach-Object { "$_" })
}

function Get-MasterSnapshot {
    $rows = Invoke-DbQuery -ReadOnly -Sql @'
SELECT 'count.students', COUNT(*) FROM students;
SELECT 'count.lecturers', COUNT(*) FROM lecturers;
SELECT 'count.users', COUNT(*) FROM users;
SELECT 'max_quota', lecturer_id, max_quota FROM lecturer_quotas ORDER BY lecturer_id;
CHECKSUM TABLE students, lecturers, users;
'@
    return @($rows)
}

function Get-QuotaSnapshot {
    return @(Invoke-DbQuery -ReadOnly -Sql @'
SELECT q.lecturer_id, q.max_quota, q.used_quota, q.reserved_quota,
  (SELECT COUNT(*) FROM supervisor_assignments sa WHERE sa.supervisor_1_id=q.lecturer_id OR sa.supervisor_2_id=q.lecturer_id) AS actual_assignments
FROM lecturer_quotas q ORDER BY q.lecturer_id;
'@)
}

function Test-DbInvariants {
    $problems = @()
    foreach ($row in Get-QuotaSnapshot) {
        $p = $row -split "`t"
        if (([int]$p[2] + [int]$p[3]) -gt [int]$p[1]) { $problems += "lecturer=$($p[0]) melebihi kuota ($($p[2])+$($p[3])>$($p[1]))" }
        if ([int]$p[2] -ne [int]$p[4]) { $problems += "lecturer=$($p[0]) used=$($p[2]) assignments=$($p[4])" }
    }
    $reserved = [int](@(Invoke-DbQuery -ReadOnly -Sql 'SELECT COALESCE(SUM(reserved_quota),0) FROM lecturer_quotas;')[0])
    if ($reserved -ne 0) { $problems += "reserved_quota total=$reserved (harus 0 setelah transaksi selesai)" }
    $dup = @(Invoke-DbQuery -ReadOnly -Sql 'SELECT submission_id,COUNT(*) FROM supervisor_assignments GROUP BY submission_id HAVING COUNT(*)>1;')
    if ($dup.Count -gt 0) { $problems += "assignment ganda: $($dup -join '; ')" }
    return @($problems)
}

# ---------------------------------------------------------------------------
# HTTP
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
    param([string]$Phase, [string]$Method, [string]$Path, $Body, [string]$Token, $Meta)
    $client = Get-HttpClient
    $methodObj = [System.Net.Http.HttpMethod]::Get
    if ($Method -eq 'POST') { $methodObj = [System.Net.Http.HttpMethod]::Post }
    elseif ($Method -eq 'PATCH') { $methodObj = [System.Net.Http.HttpMethod]::Patch }
    $request = New-Object System.Net.Http.HttpRequestMessage($methodObj, ($ApiBaseUrl.TrimEnd('/') + $Path))
    if ($Token) { $request.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $Token) }
    if ($null -ne $Body) {
        $json = $Body | ConvertTo-Json -Depth 8 -Compress
        $request.Content = New-Object System.Net.Http.StringContent($json, [System.Text.Encoding]::UTF8, 'application/json')
    }
    return [PSCustomObject]@{ Phase = $Phase; Task = $client.SendAsync($request); Meta = $Meta; StartedAt = [DateTime]::UtcNow }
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
        return [PSCustomObject]@{ Phase = $Item.Phase; Meta = $Item.Meta; Status = 0; Body = $_.Exception.Message; StartedAt = $Item.StartedAt; FinishedAt = $finished; ElapsedMs = [Math]::Round(($finished - $Item.StartedAt).TotalMilliseconds, 1) }
    }
    return [PSCustomObject]@{ Phase = $Item.Phase; Meta = $Item.Meta; Status = $status; Body = $body; StartedAt = $Item.StartedAt; FinishedAt = $finished; ElapsedMs = [Math]::Round(($finished - $Item.StartedAt).TotalMilliseconds, 1) }
}

function Invoke-ApiSync {
    param([string]$Phase, [string]$Method, [string]$Path, $Body, [string]$Token, $Meta)
    $item = New-ApiTask -Phase $Phase -Method $Method -Path $Path -Body $Body -Token $Token -Meta $Meta
    return Receive-ApiTask -Item $item
}

function ConvertFrom-ApiBody {
    param([string]$Body)
    if (-not $Body) { return $null }
    try { return $Body | ConvertFrom-Json } catch { return $null }
}

function Test-Overlap {
    param($A, $B)
    return ([Math]::Max($A.StartedAt.Ticks, $B.StartedAt.Ticks) -lt [Math]::Min($A.FinishedAt.Ticks, $B.FinishedAt.Ticks))
}

# ---------------------------------------------------------------------------
# Backend process (identifikasi ketat, hanya proses project ini)
# ---------------------------------------------------------------------------
function Get-BackendListener {
    return Get-NetTCPConnection -LocalPort ([int]([Uri]$ApiBaseUrl).Port) -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Get-ProcessIdentity {
    param([int]$ProcessId)
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction SilentlyContinue
    if (-not $proc) { return $null }
    return [PSCustomObject]@{
        pid = [int]$proc.ProcessId; name = [string]$proc.Name
        commandLine = [string]$proc.CommandLine; startTime = ([DateTime]$proc.CreationDate).ToString('o')
    }
}

function Wait-BackendHealth {
    param([int]$TimeoutSeconds = 90)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $last = 'belum ada respons'
    while ((Get-Date) -lt $deadline) {
        try { $health = Invoke-RestMethod -Uri "$($ApiBaseUrl.TrimEnd('/'))/health/db" -TimeoutSec 3 }
        catch { $last = $_.Exception.Message; Start-Sleep -Milliseconds 750; continue }
        return $health
    }
    throw "Backend tidak siap dalam $TimeoutSeconds detik: $last"
}

function Ensure-RealBackend {
    $port = [int]([Uri]$ApiBaseUrl).Port
    $BackendDir = Join-Path $ProjectRoot 'backend'
    $listener = Get-BackendListener
    if ($listener) {
        $identity = Get-ProcessIdentity -ProcessId $listener.OwningProcess
        if (-not $identity -or $identity.commandLine -notlike "*$BackendDir*" -or $identity.commandLine -notmatch 'uvicorn') {
            throw "Proses pada port $port bukan backend Thesora project ini; tidak dihentikan otomatis."
        }
        $activeDb = $null
        try { $activeDb = [string](Invoke-RestMethod -Uri "$($ApiBaseUrl.TrimEnd('/'))/health/db" -TimeoutSec 5).database } catch { }
        if ($activeDb -eq $script:DbTarget.db) {
            Write-Step -Text ("Backend PID {0} sudah memakai {1}" -f $identity.pid, $activeDb) -Status 'PASS'
            return $identity
        }
        Write-Step -Text ("Backend PID {0} memakai '{1}', bukan '{2}'. Menghentikan proses yang teridentifikasi..." -f $identity.pid, $activeDb, $script:DbTarget.db) -Status 'WARN'
        Stop-Process -Id $identity.pid -Force
        $deadline = (Get-Date).AddSeconds(20)
        while ((Get-Date) -lt $deadline -and (Get-BackendListener)) { Start-Sleep -Milliseconds 500 }
        if (Get-BackendListener) { throw "Port $port masih dipakai setelah PID $($identity.pid) dihentikan; backend baru tidak dijalankan." }
    }

    $python = Join-Path $BackendDir '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) { throw "Python backend tidak ditemukan: $python" }
    $logDir = Join-Path $OutputDir 'logs'
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $logOut = Join-Path $logDir "real-backend-$stamp-out.log"
    $logErr = Join-Path $logDir "real-backend-$stamp-err.log"

    Write-Step -Text ("Menjalankan backend dengan backend/.env (database asli) di port $port...")
    $wrapper = Start-Process -FilePath $python -ArgumentList @('-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', "$port") `
        -WorkingDirectory $BackendDir -RedirectStandardOutput $logOut -RedirectStandardError $logErr -WindowStyle Hidden -PassThru
    try { $health = Wait-BackendHealth }
    catch { throw "$($_.Exception.Message)`n  stdout: $((Get-Content -LiteralPath $logOut -Tail 12 -ErrorAction SilentlyContinue) -join ' | ')`n  stderr: $((Get-Content -LiteralPath $logErr -Tail 12 -ErrorAction SilentlyContinue) -join ' | ')" }
    if ([string]$health.database -ne $script:DbTarget.db) {
        throw "Backend baru memakai '$($health.database)', bukan '$($script:DbTarget.db)'."
    }
    Write-Step -Text ("Backend dijalankan (PID {0}) dengan database {1}" -f $wrapper.Id, $health.database) -Status 'PASS'
    return (Get-ProcessIdentity -ProcessId $wrapper.Id)
}

# ---------------------------------------------------------------------------
# Lock
# ---------------------------------------------------------------------------
function Enter-RunLock {
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    for ($attempt = 0; $attempt -lt 2; $attempt++) {
        try {
            $stream = [System.IO.File]::Open($LockFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
            $writer = New-Object System.IO.StreamWriter($stream)
            $writer.WriteLine("pid=$PID started=$(Get-Date -Format o)")
            $writer.Flush()
            return [PSCustomObject]@{ Stream = $stream; Writer = $writer; Path = $LockFile }
        }
        catch {
            $info = if (Test-Path -LiteralPath $LockFile) { Get-Content -LiteralPath $LockFile -Raw } else { '(tidak terbaca)' }
            if ($attempt -eq 0) {
                # Lock basi (proses lama mati) dibersihkan hanya jika file tidak sedang dipegang proses lain.
                try {
                    $probe = [System.IO.File]::Open($LockFile, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
                    $probe.Dispose()
                    Remove-Item -LiteralPath $LockFile -Force
                    continue
                }
                catch { }
            }
            throw "Lock simulasi lain aktif: $info. Hentikan proses itu atau hapus '$LockFile' bila sudah pasti tidak berjalan."
        }
    }
    throw 'Tidak dapat memperoleh lock simulasi.'
}

function Exit-RunLock {
    param($Lock)
    if ($null -eq $Lock) { return }
    try { $Lock.Writer.Dispose(); $Lock.Stream.Dispose() } catch { }
    Remove-Item -LiteralPath $Lock.Path -Force -ErrorAction SilentlyContinue
}

# ---------------------------------------------------------------------------
# Manifest
# ---------------------------------------------------------------------------
function Load-Manifest {
    if (-not (Test-Path -LiteralPath $ManifestFile)) { return $null }
    return Get-Content -LiteralPath $ManifestFile -Raw | ConvertFrom-Json
}

function Save-Manifest {
    param($Manifest)
    $now = (Get-Date).ToString('o')
    # Manifest berasal dari PSCustomObject; properti updatedAt ditambahkan
    # secara kompatibel jika belum ada (PS 5.1 + StrictMode).
    if ($Manifest.PSObject.Properties['updatedAt']) {
        $Manifest.updatedAt = $now
    }
    else {
        $Manifest | Add-Member -NotePropertyName updatedAt -NotePropertyValue $now
    }
    Write-TextFile -Path $ManifestFile -Text ($Manifest | ConvertTo-Json -Depth 10)
}

# ---------------------------------------------------------------------------
# Reports
# ---------------------------------------------------------------------------
function Get-PropValue {
    param($Object, [string]$Name, $Default = $null)
    if ($null -eq $Object) { return $Default }
    $prop = $Object.PSObject.Properties[$Name]
    if ($prop) { return $prop.Value }
    return $Default
}

function Save-Reports {
    param($Report)
    Write-TextFile -Path $ResultsFile -Text ($Report | ConvertTo-Json -Depth 12)

    $lines = New-Object System.Collections.ArrayList
    [void]$lines.Add('Thesora Extreme Challenge - real data mode')
    [void]$lines.Add("Generated : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    [void]$lines.Add("Mode      : $(Get-PropValue -Object $Report -Name 'mode')")
    [void]$lines.Add("Status    : $(Get-PropValue -Object $Report -Name 'status')")
    [void]$lines.Add("Database  : $(Get-PropValue -Object $Report -Name 'database')")
    [void]$lines.Add("API       : $ApiBaseUrl")
    [void]$lines.Add("Frontend  : $FrontendUrl")
    $manifestId = Get-PropValue -Object $Report -Name 'manifestId'
    if ($manifestId) { [void]$lines.Add("Manifest  : $manifestId") }
    [void]$lines.Add('')
    foreach ($section in @('checks', 'phases', 'verification')) {
        $items = Get-PropValue -Object $Report -Name $section
        if ($null -eq $items) { continue }
        [void]$lines.Add("== $section ==")
        foreach ($item in @($items)) {
            $name = Get-PropValue -Object $item -Name 'name'
            if (-not $name) { $name = Get-PropValue -Object $item -Name 'phase' -Default 'item' }
            $status = Get-PropValue -Object $item -Name 'status'
            if (-not $status) {
                $pass = Get-PropValue -Object $item -Name 'pass'
                $status = if ($pass -eq $true) { 'PASS' } elseif ($pass -eq $false) { 'FAIL' } else { '' }
            }
            $detail = @(Get-PropValue -Object $item -Name 'detail' -Default @())
            [void]$lines.Add(('  [{0}] {1} {2}' -f $status, $name, ($detail -join '; ')))
        }
        [void]$lines.Add('')
    }
    Write-TextFile -Path $SummaryFile -Text ($lines -join "`r`n")

    if ($script:Errors.Count -eq 0) { Write-TextFile -Path $ErrorsFile -Text "Tidak ada error tercatat.`r`n" }
    else { Write-TextFile -Path $ErrorsFile -Text (($script:Errors -join "`r`n") + "`r`n") }
}

# ---------------------------------------------------------------------------
# CheckOnly (read-only)
# ---------------------------------------------------------------------------
function Invoke-CheckOnly {
    $checks = New-Object System.Collections.ArrayList
    function Add-ReadyCheck {
        param([string]$Name, [string]$Status, [string]$Detail = '')
        [void]$checks.Add([PSCustomObject]@{ name = $Name; status = $Status; detail = $Detail })
        Write-Step -Text ("{0} - {1}" -f $Name, $Detail) -Status $Status
    }

    Add-ReadyCheck 'PowerShell' $(if ($PSVersionTable.PSVersion.Major -eq 5 -and $PSVersionTable.PSVersion.Minor -ge 1) { 'PASS' } else { 'FAIL' }) ("versi " + $PSVersionTable.PSVersion)
    Add-ReadyCheck 'mysql.exe' $(if (Test-Path -LiteralPath $MySqlExe) { 'PASS' } else { 'FAIL' }) $MySqlExe

    $script:DbTarget = Get-DbTarget
    Add-ReadyCheck 'Database target' 'PASS' ("{0} @ {1}:{2} (dari backend/.env, bukan database uji)" -f $script:DbTarget.db, $script:DbTarget.host, $script:DbTarget.port)

    try {
        $snapshot = Get-MasterSnapshot
        $studentCount = @($snapshot | Where-Object { $_ -like 'count.students*' })[0] -split "`t"
        $lecturerCount = @($snapshot | Where-Object { $_ -like 'count.lecturers*' })[0] -split "`t"
        $userCount = @($snapshot | Where-Object { $_ -like 'count.users*' })[0] -split "`t"
        Add-ReadyCheck 'Data master' 'PASS' ("mahasiswa={0} dosen={1} akun={2}" -f $studentCount[1], $lecturerCount[1], $userCount[1])
    }
    catch {
        Add-ReadyCheck 'Data master' 'FAIL' $_.Exception.Message
    }

    $quotaProblems = @()
    try { $quotaProblems = @(Test-DbInvariants) } catch { $quotaProblems = @($_.Exception.Message) }
    Add-ReadyCheck 'Kuota & assignment konsisten' $(if ($quotaProblems.Count -eq 0) { 'PASS' } else { 'FAIL' }) $(if ($quotaProblems.Count) { $quotaProblems -join '; ' } else { 'tanpa overbooking/reservasi menggantung' })

    $health = Invoke-ApiSync -Phase 'check' -Method 'GET' -Path '/health/db' -Body $null -Token '' -Meta @{}
    $backendDb = if ($health.Status -eq 200) { [string](ConvertFrom-ApiBody $health.Body).database } else { $null }
    Add-ReadyCheck 'Backend' $(if ($health.Status -eq 200) { 'PASS' } else { 'FAIL' }) $(if ($health.Status -eq 200) { "$ApiBaseUrl HTTP 200" } else { "tidak merespons (status $($health.Status))" })
    Add-ReadyCheck 'Backend memakai database asli' $(if ($backendDb -eq $script:DbTarget.db) { 'PASS' } else { 'FAIL' }) ("aktif='{0}', target='{1}'" -f $backendDb, $script:DbTarget.db)

    try {
        $fe = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 5
        Add-ReadyCheck 'Frontend' $(if ($fe.StatusCode -eq 200) { 'PASS' } else { 'FAIL' }) ("$FrontendUrl HTTP $($fe.StatusCode)")
    }
    catch { Add-ReadyCheck 'Frontend' 'FAIL' "$FrontendUrl tidak merespons" }

    $hasKaprodiAuth = ($KaprodiTokenFile -and (Test-Path -LiteralPath $KaprodiTokenFile)) -or ($KaprodiIdentifier -and $KaprodiPassword) -or ($CredentialsFile -and (Test-Path -LiteralPath $CredentialsFile))
    if ($UseTestDelegation) {
        Add-ReadyCheck 'Autentikasi (delegasi)' $(if ($hasKaprodiAuth) { 'PASS' } else { 'FAIL' }) $(if ($hasKaprodiAuth) { 'sumber autentikasi Kaprodi tersedia' } else { 'tidak ada sesi/token/kredensial Kaprodi sah; runner tidak meminta password mahasiswa dan tidak memforge token' })
    }
    else {
        $bdRow = @(Invoke-DbQuery -ReadOnly -Sql 'SELECT COUNT(*), SUM(date_of_birth IS NOT NULL) FROM students;')[0] -split "`t"
        $bdOk = ([int]$bdRow[0] -eq [int]$bdRow[1])
        Add-ReadyCheck 'Autentikasi mahasiswa asli' $(if ($bdOk -or ($CredentialsFile -and (Test-Path -LiteralPath $CredentialsFile))) { 'PASS' } else { 'FAIL' }) ("password tanggal lahir: {0} dari {1} mahasiswa; Kaprodi: {2}" -f $bdRow[1], $bdRow[0], $(if ($hasKaprodiAuth) { 'tersedia' } else { 'belum tersedia (butuh input tersembunyi saat runtime)' }))
    }

    $lockActive = $false
    if (Test-Path -LiteralPath $LockFile) {
        try {
            $probe = [System.IO.File]::Open($LockFile, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
            $probe.Dispose(); Remove-Item -LiteralPath $LockFile -Force
        }
        catch { $lockActive = $true }
    }
    Add-ReadyCheck 'Lock simulasi' $(if ($lockActive) { 'FAIL' } else { 'PASS' }) $(if ($lockActive) { 'ada proses lain memegang lock' } else { 'tidak ada proses simulasi lain' })

    $manifest = Load-Manifest
    Add-ReadyCheck 'Manifest run sebelumnya' $(if ($manifest) { 'FAIL' } else { 'PASS' }) $(if ($manifest) { "ada manifest $($manifest.runId); jalankan -Mode Cleanup sebelum Start baru" } else { 'tidak ada transaksi simulasi tertinggal' })

    $failed = @($checks | Where-Object { $_.status -eq 'FAIL' })
    Save-Reports -Report ([PSCustomObject]@{
        generatedAt = (Get-Date).ToString('o')
        mode = 'CheckOnly'
        status = if ($failed.Count -eq 0) { 'PASS' } else { 'FAIL' }
        database = $script:DbTarget.db
        checks = @($checks)
    })
    if ($failed.Count -gt 0) {
        Write-Host ''
        Write-Host '[CHECKONLY] Hambatan spesifik:' -ForegroundColor Red
        foreach ($f in $failed) { Write-Host "  - $($f.name): $($f.detail)" -ForegroundColor Red }
        return 2
    }
    Write-Host ''
    Write-Host '[CHECKONLY] Semua prasyarat siap.' -ForegroundColor Green
    return 0
}

# ---------------------------------------------------------------------------
# Start (real data)
# ---------------------------------------------------------------------------
function Get-AllStudents {
    return @(Invoke-DbQuery -ReadOnly -Sql 'SELECT id, user_id, student_number, full_name FROM students ORDER BY id;' | ForEach-Object {
        $p = $_ -split "`t"
        # Validasi sumber: baris tidak lengkap/NIM kosong tidak boleh menjadi key $null.
        if ($p.Count -lt 4 -or -not $p[2]) {
            throw "Baris mahasiswa tidak valid dari database ('$($_)'); NIM tidak boleh kosong."
        }
        [PSCustomObject]@{ id = [int]$p[0]; userId = [int]$p[1]; nim = $p[2]; name = $p[3] }
    })
}

function Read-Credentials {
    param([string[]]$RequiredNims, [int]$RequiredKaprodi, [hashtable]$FallbackPasswords = @{})

    # Normalisasi: subexpression/pipeline dapat menghasilkan $null atau skalar
    # (array unrolling), sehingga .Count tidak selalu tersedia di PowerShell 5.1.
    if ($null -eq $RequiredNims) { $RequiredNims = @() }
    else { $RequiredNims = @($RequiredNims) }

    $duplicateNims = @($RequiredNims | Group-Object | Where-Object { $_.Count -gt 1 } | ForEach-Object { $_.Name })
    if ($duplicateNims.Count -gt 0) {
        throw "Read-Credentials: NIM duplikat pada input: $($duplicateNims -join ', ')."
    }

    $result = [PSCustomObject]@{ students = @{}; kaprodiIdentifier = ''; kaprodiPassword = ''; kaprodiToken = ''; problems = @() }

    if ($CredentialsFile) {
        if (-not (Test-Path -LiteralPath $CredentialsFile)) {
            $result.problems += "Hambatan autentikasi: file kredensial tidak ditemukan ($CredentialsFile)."
        }
        else {
            try { $data = Get-Content -LiteralPath $CredentialsFile -Raw | ConvertFrom-Json }
            catch { $data = $null; $result.problems += 'Hambatan autentikasi: file kredensial bukan JSON yang valid.' }
            if ($data) {
                if ($data.PSObject.Properties.Name -contains 'kaprodi' -and $data.kaprodi) {
                    $result.kaprodiIdentifier = [string]$data.kaprodi.identifier
                    $result.kaprodiPassword = [string]$data.kaprodi.password
                }
                $provided = @{}
                if ($data.PSObject.Properties.Name -contains 'students') {
                    foreach ($entry in @($data.students)) {
                        if ($entry.nim -and $entry.password) { $provided[[string]$entry.nim] = [string]$entry.password }
                    }
                }
                foreach ($nim in $RequiredNims) {
                    if ($provided.ContainsKey($nim)) { $result.students[$nim] = $provided[$nim] }
                }
            }
        }
    }

    # Fallback resmi: password tanggal lahir dari database (bila belum ada di file).
    foreach ($nim in $RequiredNims) {
        if (-not $result.students.ContainsKey($nim) -and $FallbackPasswords.ContainsKey($nim)) {
            $result.students[$nim] = $FallbackPasswords[$nim]
        }
    }

    # Sumber autentikasi Kaprodi resmi lain (parameter atau file sesi/JWT).
    if ($KaprodiIdentifier) { $result.kaprodiIdentifier = $KaprodiIdentifier }
    if ($KaprodiPassword) { $result.kaprodiPassword = $KaprodiPassword }
    if ($KaprodiIdentifier -and -not $result.kaprodiPassword -and -not $KaprodiTokenFile -and [Environment]::UserInteractive) {
        $secure = Read-Host -AsSecureString "Password Kaprodi ($KaprodiIdentifier)"
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { $result.kaprodiPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    }
    if ($KaprodiTokenFile) {
        if (Test-Path -LiteralPath $KaprodiTokenFile) {
            $token = (Get-Content -LiteralPath $KaprodiTokenFile -Raw).Trim()
            if ($token) { $result.kaprodiToken = $token }
            else { $result.problems += "File token Kaprodi kosong: $KaprodiTokenFile" }
        }
        else { $result.problems += "File token Kaprodi tidak ditemukan: $KaprodiTokenFile" }
    }

    if ($RequiredKaprodi -and -not $result.kaprodiToken -and (-not $result.kaprodiIdentifier -or -not $result.kaprodiPassword)) {
        if (-not $CredentialsFile -and -not $KaprodiTokenFile -and -not $KaprodiIdentifier) {
            $result.problems += 'Hambatan autentikasi: belum ada sesi Kaprodi sah. Runner menerima -CredentialsFile, -KaprodiIdentifier/-KaprodiPassword, atau -KaprodiTokenFile (JWT dari login resmi). Token tidak diforge.'
        }
        else {
            $result.problems += 'Hambatan autentikasi: kredensial/token Kaprodi tidak lengkap (dibutuhkan untuk persetujuan judul).'
        }
    }
    $missing = @()
    for ($index = 0; $index -lt $RequiredNims.Count; $index++) {
        $nim = $RequiredNims[$index]
        if ($null -eq $nim -or ([string]$nim).Trim() -eq '') {
            throw "Read-Credentials: RequiredNims[$index] bernilai null/kosong (sumber: daftar NIM mahasiswa dari database/parameter). Proses dihentikan; data wajib tidak dibuang diam-diam."
        }
        if (-not $result.students.ContainsKey([string]$nim)) { $missing += [string]$nim }
    }
    if ($missing.Count -gt 0) {
        $result.problems += ("Hambatan autentikasi: password untuk {0} mahasiswa belum tersedia." -f $missing.Count)
    }
    return $result
}

function Invoke-Start {
    $script:DbTarget = Get-DbTarget
    Write-Step -Text ("Database target: {0} @ {1}:{2}" -f $script:DbTarget.db, $script:DbTarget.host, $script:DbTarget.port)
    $lock = Enter-RunLock
    try {
        $report = [ordered]@{
            generatedAt = (Get-Date).ToString('o'); mode = 'Start'; status = 'RUNNING'
            database = $script:DbTarget.db; manifestId = $null
            checks = @(); phases = @(); verification = @()
        }

        $null = Ensure-RealBackend
        $health = Invoke-ApiSync -Phase 'health' -Method 'GET' -Path '/health/db' -Body $null -Token '' -Meta @{}
        $backendDb = if ($health.Status -eq 200) { [string](ConvertFrom-ApiBody $health.Body).database } else { $null }
        if ($backendDb -ne $script:DbTarget.db) {
            $report.status = 'BLOCKED'
            $report.checks = @([PSCustomObject]@{ name = 'Backend database'; status = 'FAIL'; detail = @("aktif='$backendDb', target='$($script:DbTarget.db)'.") })
            Save-Reports -Report ([PSCustomObject]$report)
            Write-Host "[START] HAMBATAN: backend memakai '$backendDb', bukan '$($script:DbTarget.db)'." -ForegroundColor Red
            return 2
        }

        try {
            $fe = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 5
            $frontendOk = $fe.StatusCode -eq 200
        }
        catch { $frontendOk = $false }
        if (-not $frontendOk) {
            $report.status = 'BLOCKED'
            $report.checks = @([PSCustomObject]@{ name = 'Frontend'; status = 'FAIL'; detail = @("$FrontendUrl tidak merespons") })
            Save-Reports -Report ([PSCustomObject]$report)
            Write-Host "[START] HAMBATAN: frontend $FrontendUrl tidak merespons. Tidak ada proses yang dihentikan otomatis." -ForegroundColor Red
            return 2
        }
        Write-Step -Text ("Frontend aktif: {0}" -f $FrontendUrl) -Status 'PASS'

        $students = Get-AllStudents
        Write-Step -Text ("Mahasiswa asli: {0}" -f $students.Count)

        # Password mahasiswa = tanggal lahir (YYYYMMDD) sesuai mekanisme resmi
        # create_kaprodi_student; diambil dari database, tidak dicetak.
        $birthdatePasswords = @{}
        if (-not $UseTestDelegation) {
            foreach ($row in @(Invoke-DbQuery -ReadOnly -Sql "SELECT student_number, DATE_FORMAT(date_of_birth,'%Y%m%d') FROM students WHERE date_of_birth IS NOT NULL;")) {
                $p = $row -split "`t"
                if ($p.Count -ge 2 -and $p[1]) { $birthdatePasswords[$p[0]] = $p[1] }
            }
            Write-Step -Text ("Password tanggal lahir tersedia: {0} dari {1} mahasiswa" -f $birthdatePasswords.Count, $students.Count)
        }
            $invalidStudentRows = @($students | Where-Object { -not $_.nim })
            if ($invalidStudentRows.Count -gt 0) {
                throw ("Data mahasiswa tanpa NIM: id={0}. Periksa database; proses dihentikan." -f (($invalidStudentRows | ForEach-Object { $_.id }) -join ','))
            }
            $requiredNims = @($students | ForEach-Object { [string]$_.nim })
        $credentials = Read-Credentials -RequiredNims $(if ($UseTestDelegation) { @() } else { $requiredNims }) -RequiredKaprodi 1 -FallbackPasswords $birthdatePasswords
        if ($credentials.problems.Count -gt 0) {
            $report.status = 'BLOCKED'
            $report.checks = @($credentials.problems | ForEach-Object { [PSCustomObject]@{ name = 'Autentikasi'; status = 'FAIL'; detail = @($_) } })
            Save-Reports -Report ([PSCustomObject]$report)
            Write-Host ''
            Write-Host '[START] HAMBATAN SPESIFIK:' -ForegroundColor Red
            foreach ($problem in $credentials.problems) { Write-Host "  - $problem" -ForegroundColor Red }
            return 2
        }

        if ((Load-Manifest) -and -not $Force) {
            Write-Host '[START] HAMBATAN: manifest run sebelumnya masih ada. Jalankan -Mode Cleanup lebih dulu agar transaksi lama tidak tertimpa.' -ForegroundColor Red
            return 2
        }

        $baselineMaster = @(Get-MasterSnapshot)
        $baselineQuota = @(Get-QuotaSnapshot)
        $runId = 'EXT-RUN-{0}' -f (Get-Date -Format 'yyyyMMddHHmmss')
        $manifest = [PSCustomObject]@{
            runId = $runId; startedAt = (Get-Date).ToString('o'); finishedAt = $null; updatedAt = (Get-Date).ToString('o'); database = $script:DbTarget.db
            participantNims = $requiredNims; createdSubmissionIds = @(); approvedSubmissionIds = @()
            notificationIds = @(); masterBaseline = $baselineMaster; quotaBaseline = $baselineQuota
        }
        Save-Manifest -Manifest $manifest
        $report.manifestId = $runId

        # Fase 1: login mahasiswa (paralel) ATAU delegasi Kaprodi test-only.
        $tokens = @{}
        $loginResults = @()
        $kaprodiToken = ''
        if ($UseTestDelegation) {
            if ($credentials.kaprodiToken) {
                $kaprodiToken = [string]$credentials.kaprodiToken
                $report.phases += [PSCustomObject]@{ phase = 'login'; total = 0; success = 1; mode = 'test-delegation (token sesi resmi)' }
            }
            else {
                $kaprodiLogin = Invoke-ApiSync -Phase 'kaprodiLogin' -Method 'POST' -Path '/api/auth/login' -Body @{ identifier = $credentials.kaprodiIdentifier; password = $credentials.kaprodiPassword } -Token '' -Meta @{}
                if ($kaprodiLogin.Status -ne 200) {
                    $report.status = 'BLOCKED'
                    $report.checks = @([PSCustomObject]@{ name = 'Login Kaprodi'; status = 'FAIL'; detail = @("HTTP $($kaprodiLogin.Status)") })
                    Save-Reports -Report ([PSCustomObject]$report)
                    return 2
                }
                $kaprodiToken = [string](ConvertFrom-ApiBody $kaprodiLogin.Body).access_token
                $report.phases += [PSCustomObject]@{ phase = 'login'; total = 1; success = 1; mode = 'test-delegation' }
            }
        }
        else {
            $loginTasks = foreach ($student in $students) {
                New-ApiTask -Phase 'login' -Method 'POST' -Path '/api/auth/login' `
                    -Body @{ identifier = $student.nim; password = $credentials.students[$student.nim] } -Token '' `
                    -Meta @{ nim = $student.nim; studentId = $student.id }
            }
            $loginResults = @($loginTasks | ForEach-Object { Receive-ApiTask -Item $_ })
            foreach ($r in $loginResults) {
                if ($r.Status -eq 200) { $parsed = ConvertFrom-ApiBody $r.Body; if ($parsed -and $parsed.access_token) { $tokens[$r.Meta.nim] = [string]$parsed.access_token } }
            }
            $rateLimited = @($loginResults | Where-Object { $_.Status -eq 429 }).Count
            $unauthorized = @($loginResults | Where-Object { $_.Status -eq 401 }).Count
            $report.phases += [PSCustomObject]@{ phase = 'login'; total = $loginResults.Count; success = $tokens.Count; rateLimited429 = $rateLimited; unauthorized401 = $unauthorized }
            if ($rateLimited -gt 0) {
                $report.status = 'BLOCKED'
                $report.checks = @([PSCustomObject]@{ name = 'Rate limit login'; status = 'FAIL'; detail = @("$rateLimited login kena HTTP 429. Naikkan LOGIN_RATE_LIMIT_PER_IP untuk jendela uji atau ulangi setelah jendela 15 menit.") })
                Save-Reports -Report ([PSCustomObject]$report)
                Write-Host "[START] HAMBATAN: $rateLimited login mahasiswa kena HTTP 429 (rate limit per IP, bukan salah password). Gunakan -UseTestDelegation (satu login Kaprodi) atau restart backend uji dengan LOGIN_RATE_LIMIT_PER_IP lebih tinggi." -ForegroundColor Red
                return 2
            }
            if ($tokens.Count -eq 0) {
                $report.status = 'BLOCKED'
                $report.checks = @([PSCustomObject]@{ name = 'Login'; status = 'FAIL'; detail = @('Tidak ada login berhasil; periksa kredensial (401).') })
                Save-Reports -Report ([PSCustomObject]$report)
                Write-Host '[START] HAMBATAN: tidak ada login mahasiswa yang berhasil (HTTP 401). Periksa akun yang gagal pada laporan.' -ForegroundColor Red
                return 2
            }
        }

        # Fase 2: pengajuan judul paralel (token mahasiswa atau delegasi Kaprodi test-only).
        $submitTasks = foreach ($student in $students) {
            $titleBody = @{
                title = "EXTREME $($student.nim) - Uji konkurensi judul"
                research_background = 'Latar belakang simulasi extreme challenge.'
                research_problem = 'Rumusan masalah simulasi extreme challenge.'
                research_objectives = 'Tujuan simulasi extreme challenge.'
                research_method = 'Metode simulasi extreme challenge.'
            }
            if ($UseTestDelegation) {
                New-ApiTask -Phase 'submitTitle' -Method 'POST' -Path "/api/test-delegation/mahasiswa/$($student.nim)/thesis-submissions" -Body $titleBody -Token $kaprodiToken -Meta @{ nim = $student.nim; studentId = $student.id }
            }
            else {
                if (-not $tokens.ContainsKey($student.nim)) { continue }
                New-ApiTask -Phase 'submitTitle' -Method 'POST' -Path '/api/thesis-submissions' -Body $titleBody -Token $tokens[$student.nim] -Meta @{ nim = $student.nim; studentId = $student.id }
            }
        }
        $submitResults = @($submitTasks | ForEach-Object { Receive-ApiTask -Item $_ })
        $submissionByNim = @{}
        foreach ($r in $submitResults) {
            if ($r.Status -eq 201) {
                $parsed = ConvertFrom-ApiBody $r.Body
                if ($parsed -and $parsed.id) {
                    $submissionByNim[$r.Meta.nim] = [int]$parsed.id
                    # Catat SETIAP ID segera setelah dibuat (persisten sebelum fase berikutnya),
                    # agar kegagalan di tengah fase tidak menghilangkan provenance transaksi.
                    if (@($manifest.createdSubmissionIds) -notcontains [int]$parsed.id) {
                        $manifest.createdSubmissionIds = @(@($manifest.createdSubmissionIds) + @([int]$parsed.id))
                    }
                    Save-Manifest -Manifest $manifest
                }
            }
        }
        $report.phases += [PSCustomObject]@{ phase = 'submitTitle'; total = $submitResults.Count; success = $submissionByNim.Count; conflict409 = @($submitResults | Where-Object { $_.Status -eq 409 }).Count; server5xx = @($submitResults | Where-Object { $_.Status -ge 500 -or $_.Status -eq 0 }).Count }

        # Fase 3: persetujuan Kaprodi memakai token Kaprodi yang sah.
        if (-not $kaprodiToken) {
            $kaprodiLogin = Invoke-ApiSync -Phase 'kaprodiLogin' -Method 'POST' -Path '/api/auth/login' -Body @{ identifier = $credentials.kaprodiIdentifier; password = $credentials.kaprodiPassword } -Token '' -Meta @{}
            if ($kaprodiLogin.Status -ne 200) {
                $report.status = 'BLOCKED'
                $report.checks = @([PSCustomObject]@{ name = 'Login Kaprodi'; status = 'FAIL'; detail = @("HTTP $($kaprodiLogin.Status)") })
                Save-Reports -Report ([PSCustomObject]$report)
                Write-Host "[START] HAMBATAN: login Kaprodi gagal (HTTP $($kaprodiLogin.Status)). Periksa NIP/password; tidak ada token yang dibuat." -ForegroundColor Red
                return 2
            }
            $kaprodiToken = [string](ConvertFrom-ApiBody $kaprodiLogin.Body).access_token
        }
        $approved = @()
        foreach ($nim in $submissionByNim.Keys) {
            $submissionId = $submissionByNim[$nim]
            $r = Invoke-ApiSync -Phase 'approveTitle' -Method 'PATCH' -Path "/api/kaprodi/thesis-submissions/$submissionId/status" -Body @{ status = 'diterima' } -Token $kaprodiToken -Meta @{ nim = $nim; submissionId = $submissionId }
            if ($r.Status -ge 200 -and $r.Status -lt 300) {
                $approved += $submissionId
                if (@($manifest.approvedSubmissionIds) -notcontains $submissionId) {
                    $manifest.approvedSubmissionIds = @(@($manifest.approvedSubmissionIds) + @($submissionId))
                }
                Save-Manifest -Manifest $manifest
            }
        }
        $report.phases += [PSCustomObject]@{ phase = 'approveTitle'; total = $submissionByNim.Count; success = $approved.Count }

        # Fase 4: pendaftaran pembimbing paralel (bagian konkurensi).
        $lecturerRows = @(Invoke-DbQuery -ReadOnly -Sql 'SELECT lecturer_id FROM lecturer_quotas ORDER BY lecturer_id;' | ForEach-Object { [int]($_ -split "`t")[0] })
        if ($lecturerRows.Count -lt 2) { throw 'Minimal dua dosen diperlukan untuk pendaftaran pembimbing.' }
        $registerTasks = foreach ($student in $students) {
            if (-not $submissionByNim.ContainsKey($student.nim)) { continue }
            $first = $lecturerRows[(Get-Random -Minimum 0 -Maximum $lecturerRows.Count)]
            $rest = @($lecturerRows | Where-Object { $_ -ne $first })
            $second = $rest[(Get-Random -Minimum 0 -Maximum $rest.Count)]
            $registerPath = if ($UseTestDelegation) { "/api/test-delegation/mahasiswa/$($student.nim)/supervisor-registrations" } else { '/api/mahasiswa/supervisor-registrations' }
            $registerToken = if ($UseTestDelegation) { $kaprodiToken } else { $tokens[$student.nim] }
            New-ApiTask -Phase 'registerSupervisors' -Method 'POST' -Path $registerPath `
                -Body @{ supervisor_1_id = $first; supervisor_2_id = $second } -Token $registerToken `
                -Meta @{ nim = $student.nim; submissionId = $submissionByNim[$student.nim]; supervisor1 = $first; supervisor2 = $second }
        }
        $registerResults = @($registerTasks | ForEach-Object { Receive-ApiTask -Item $_ })
        $registerStats = [PSCustomObject]@{
            phase = 'registerSupervisors'; total = $registerResults.Count
            success2xx = @($registerResults | Where-Object { $_.Status -ge 200 -and $_.Status -lt 300 }).Count
            conflict409 = @($registerResults | Where-Object { $_.Status -eq 409 }).Count
            server5xx = @($registerResults | Where-Object { $_.Status -ge 500 -or $_.Status -eq 0 }).Count
            other = @($registerResults | Where-Object { $_.Status -ne 0 -and $_.Status -lt 500 -and -not ($_.Status -ge 200 -and $_.Status -lt 300) -and $_.Status -ne 409 }).Count
            avgMs = if ($registerResults.Count) { [Math]::Round(($registerResults | Measure-Object -Property ElapsedMs -Average).Average, 1) } else { 0 }
            maxMs = if ($registerResults.Count) { [Math]::Round(($registerResults | Measure-Object -Property ElapsedMs -Maximum).Maximum, 1) } else { 0 }
        }
        $report.phases += $registerStats
        foreach ($r in $registerResults) {
            if ($r.Status -eq 0 -or $r.Status -ge 500 -or $r.Status -eq 401) {
                Add-Err -Message ("{0} nim={1} status={2} body={3}" -f $r.Phase, $r.Meta.nim, $r.Status, ([string]$r.Body).Substring(0, [Math]::Min(300, ([string]$r.Body).Length)))
            }
        }

        # Catat notifikasi milik run ini (id eksak) untuk cleanup.
        $notificationRows = @(Invoke-DbQuery -ReadOnly -Sql @"
SELECT id FROM notifications WHERE created_at >= '$(([DateTime]$manifest.startedAt).ToString('yyyy-MM-dd HH:mm:ss'))' ORDER BY id;
"@)
        $manifest.notificationIds = @($notificationRows | ForEach-Object { [int](($_ -split "`t")[0]) })
        $manifest.finishedAt = (Get-Date).ToString('o')
        Save-Manifest -Manifest $manifest

        # Verifikasi akhir.
        $invariantProblems = @(Test-DbInvariants)
        $masterAfter = @(Get-MasterSnapshot)
        $masterSame = (($masterAfter -join "`n") -eq ($baselineMaster -join "`n"))
        $subIds = if ($manifest.createdSubmissionIds.Count) { $manifest.createdSubmissionIds -join ',' } else { '0' }
        $assignmentCount = [int](@(Invoke-DbQuery -ReadOnly -Sql "SELECT COUNT(*) FROM supervisor_assignments WHERE submission_id IN ($subIds);")[0])

        # Bukti bahwa halaman monitoring frontend (/kaprodi/monitoring) mendapat data dari API asli.
        $subIdArray = @($manifest.createdSubmissionIds)
        $expectedSelections = [int](@(Invoke-DbQuery -ReadOnly -Sql "SELECT COUNT(*) FROM supervisor_selection_requests WHERE submission_id IN ($subIds);")[0])
        $monitoring = Invoke-ApiSync -Phase 'monitoring' -Method 'GET' -Path '/api/kaprodi/supervisor-selection-requests' -Token $kaprodiToken -Meta @{}
        $monitoringItems = @()
        if ($monitoring.Status -eq 200) {
            $monitoringItems = @((ConvertFrom-ApiBody $monitoring.Body) | Where-Object { $subIdArray -contains [int]$_.submission_id })
        }
        $monitoringOk = ($monitoring.Status -eq 200) -and ($monitoringItems.Count -ge $expectedSelections)

        $report.verification = @(
            [PSCustomObject]@{ name = 'tanpa_overbooking_atau_assignment_ganda'; pass = ($invariantProblems.Count -eq 0); detail = @($invariantProblems) }
            [PSCustomObject]@{ name = 'data_master_tidak_berubah'; pass = $masterSame; detail = @(if ($masterSame) { 'checksum identik' } else { 'BERUBAH' }) }
            [PSCustomObject]@{ name = 'assignment_sesuai_sukses'; pass = ($assignmentCount -eq $registerStats.success2xx); detail = @("assignments=$assignmentCount success2xx=$($registerStats.success2xx)") }
            [PSCustomObject]@{ name = 'tanpa_http_5xx'; pass = ($registerStats.server5xx -eq 0); detail = @("5xx=$($registerStats.server5xx)") }
            [PSCustomObject]@{ name = 'request_benar_benar_dikirim'; pass = ($registerResults.Count -gt 0); detail = @("total_register=$($registerResults.Count); submit=$($submitResults.Count)") }
            [PSCustomObject]@{ name = 'monitoring_api_menampilkan_hasil'; pass = $monitoringOk; detail = @("api=$($monitoringItems.Count) db=$expectedSelections http=$($monitoring.Status)") }
        )
        $failedVerify = @($report.verification | Where-Object { -not $_.pass })
        $report.status = if ($failedVerify.Count -eq 0) { 'PASS' } else { 'FAIL' }
        Save-Reports -Report ([PSCustomObject]$report)
        Write-Host ''
        Write-Host ("[START] Hasil: {0} (2xx={1}, 409={2}, 5xx={3})" -f $report.status, $registerStats.success2xx, $registerStats.conflict409, $registerStats.server5xx) -ForegroundColor $(if ($report.status -eq 'PASS') { 'Green' } else { 'Red' })
        if ($failedVerify.Count -gt 0) { return 1 }
        return 0
    }
    finally { Exit-RunLock -Lock $lock; Close-HttpClient }
}

# ---------------------------------------------------------------------------
# Cleanup (manifest-driven)
# ---------------------------------------------------------------------------
function Invoke-Cleanup {
    $script:DbTarget = Get-DbTarget
    $manifest = Load-Manifest
    if ($null -eq $manifest) {
        Write-Host '[CLEANUP] Tidak ada manifest run simulasi; tidak ada yang dihapus.' -ForegroundColor Yellow
        return 0
    }
    if ($manifest.database -ne $script:DbTarget.db) {
        throw "Manifest milik database '$($manifest.database)', bukan '$($script:DbTarget.db)'. Cleanup dihentikan."
    }

    $lock = Enter-RunLock
    try {
        Write-Step -Text ("Manifest {0} (mulai {1}, selesai {2})" -f $manifest.runId, $manifest.startedAt, $manifest.finishedAt)
        $subIds = @($manifest.createdSubmissionIds)
        $subList = if ($subIds.Count) { $subIds -join ',' } else { '0' }
        $notifIds = @($manifest.notificationIds)
        $notifList = if ($notifIds.Count) { $notifIds -join ',' } else { '0' }

        # Recovery provenance: pulihkan ID transaksi yang terbukti dibuat runner ini
        # (judul "EXTREME <NIM> - ..." milik mahasiswa itu sendiri setelah startedAt).
        # Transaksi tanpa bukti tersebut TIDAK pernah ditambahkan ke manifest.
        $startedSql = ([DateTime]$manifest.startedAt).ToString('yyyy-MM-dd HH:mm:ss')
        $recoverable = @(Invoke-DbQuery -ReadOnly -Sql @"
SELECT ts.id FROM thesis_submissions ts
JOIN students s ON s.id = ts.student_id
WHERE ts.submitted_at >= '$startedSql'
  AND ts.title LIKE CONCAT('EXTREME ', s.student_number, ' - %')
  AND ts.id NOT IN ($subList)
ORDER BY ts.id;
"@ | ForEach-Object { [int](($_ -split "`t")[0]) })
        if ($recoverable.Count -gt 0) {
            $manifest.createdSubmissionIds = @(@($manifest.createdSubmissionIds) + @($recoverable))
            $manifest | Add-Member -Force -NotePropertyName recoveredSubmissionIds -NotePropertyValue @($recoverable)
            $manifest | Add-Member -Force -NotePropertyName recoveredAt -NotePropertyValue ((Get-Date).ToString('o'))
            $manifest | Add-Member -Force -NotePropertyName recoveryMethod -NotePropertyValue "title LIKE 'EXTREME <nim> - %' AND submitted_at >= startedAt"
            # Pulihkan juga notifikasi submission_created milik ID yang dipulihkan.
            $eventKeys = @($recoverable | ForEach-Object { "'submission_created:$_'" }) -join ','
            $recoveredNotifs = @(Invoke-DbQuery -ReadOnly -Sql "SELECT id FROM notifications WHERE event_key IN ($eventKeys) ORDER BY id;" | ForEach-Object { [int](($_ -split "`t")[0]) })
            if ($recoveredNotifs.Count -gt 0) {
                $manifest.notificationIds = @(@($manifest.notificationIds) + @($recoveredNotifs) | Select-Object -Unique)
                $notifIds = @($manifest.notificationIds)
                $notifList = $notifIds -join ','
            }
            Save-Manifest -Manifest $manifest
            $subIds = @($manifest.createdSubmissionIds)
            $subList = $subIds -join ','
            Write-Step -Text ("Recovery provenance: {0} ID dipulihkan ke manifest ({1})" -f $recoverable.Count, ($recoverable -join ','))
        }

        # Deteksi transaksi peserta yang tidak tercatat di manifest -> butuh konfirmasi.
        $participantNims = @($manifest.participantNims)
        $nimList = @($participantNims | ForEach-Object { "'" + ($_ -replace "'", "''") + "'" }) -join ','
        $ambiguous = @()
        if ($nimList) {
            $ambiguous = @(Invoke-DbQuery -ReadOnly -Sql @"
SELECT ts.id, s.student_number, ts.status FROM thesis_submissions ts
JOIN students s ON s.id = ts.student_id
WHERE s.student_number IN ($nimList)
  AND ts.submitted_at >= '$(([DateTime]$manifest.startedAt).ToString('yyyy-MM-dd HH:mm:ss'))'
  AND ts.id NOT IN ($subList)
ORDER BY ts.id;
"@)
        }
        if ($ambiguous.Count -gt 0 -and -not $Force) {
            Write-Host '[CLEANUP] Transaksi berikut terkait peserta simulasi tetapi TIDAK tercatat di manifest:' -ForegroundColor Red
            foreach ($row in $ambiguous) { Write-Host "  $row" -ForegroundColor Red }
            Write-Host '[CLEANUP] Cleanup dihentikan. Periksa manual; gunakan -Force hanya bila Anda yakin semuanya milik simulasi.' -ForegroundColor Red
            return 2
        }

        # Backup sebelum cleanup (wajib).
        $backupDir = Join-Path $OutputDir 'backups'
        New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
        $backupFile = Join-Path $backupDir ('{0}-before-cleanup-{1}.sql' -f $script:DbTarget.db, (Get-Date -Format 'yyyyMMdd-HHmmss'))
        $dumpExe = Join-Path (Split-Path -Parent $MySqlExe) 'mysqldump.exe'
        if (-not (Test-Path -LiteralPath $dumpExe)) { throw "mysqldump tidak ditemukan: $dumpExe" }
        $oldPwd = $env:MYSQL_PWD
        try {
            if ($script:DbTarget.password) { $env:MYSQL_PWD = $script:DbTarget.password }
            & $dumpExe -h $script:DbTarget.host -P "$($script:DbTarget.port)" -u $script:DbTarget.user --single-transaction --routines --triggers --default-character-set=utf8mb4 --result-file="$backupFile" $script:DbTarget.db 2>&1 | Out-Null
            $dumpExit = $LASTEXITCODE
        }
        finally { $env:MYSQL_PWD = $oldPwd }
        if ($dumpExit -ne 0 -or -not (Test-Path -LiteralPath $backupFile) -or (Get-Item $backupFile).Length -eq 0) { throw 'Backup sebelum cleanup gagal/kosong; cleanup dibatalkan.' }
        Write-Step -Text ("Backup: {0} ({1} byte)" -f $backupFile, (Get-Item $backupFile).Length)

        $affectedLecturers = @(Invoke-DbQuery -ReadOnly -Sql "SELECT DISTINCT lecturer_id FROM (
SELECT supervisor_1_id AS lecturer_id FROM supervisor_assignments WHERE submission_id IN ($subList)
UNION SELECT supervisor_2_id FROM supervisor_assignments WHERE submission_id IN ($subList)) x;" | ForEach-Object { [int](($_ -split "`t")[0]) })
        $lecList = if ($affectedLecturers.Count) { $affectedLecturers -join ',' } else { '0' }

        $cleanupSql = @"
START TRANSACTION;
DELETE FROM thesis_decrees WHERE supervisor_assignment_id IN (SELECT id FROM supervisor_assignments WHERE submission_id IN ($subList));
DELETE FROM notification_recipients WHERE notification_id IN ($notifList);
DELETE FROM notifications WHERE id IN ($notifList);
DELETE FROM supervisor_selection_requests WHERE submission_id IN ($subList);
DELETE FROM supervisor_assignments WHERE submission_id IN ($subList);
DELETE FROM thesis_submissions WHERE id IN ($subList);
UPDATE lecturer_quotas q SET q.reserved_quota = 0,
  q.used_quota = (SELECT COUNT(*) FROM supervisor_assignments sa WHERE sa.supervisor_1_id = q.lecturer_id OR sa.supervisor_2_id = q.lecturer_id)
WHERE q.lecturer_id IN ($lecList);
COMMIT;
"@
        [void](Invoke-DbQuery -Sql $cleanupSql)

        $masterAfter = @(Get-MasterSnapshot)
        $masterSame = (($masterAfter -join "`n") -eq (@($manifest.masterBaseline) -join "`n"))
        $invariantProblems = @(Test-DbInvariants)
        $orphans = @(Invoke-DbQuery -ReadOnly -Sql @'
SELECT 'ssr_submission', COUNT(*) FROM supervisor_selection_requests sr LEFT JOIN thesis_submissions ts ON ts.id=sr.submission_id WHERE ts.id IS NULL
UNION ALL SELECT 'assignment_submission', COUNT(*) FROM supervisor_assignments sa LEFT JOIN thesis_submissions ts ON ts.id=sa.submission_id WHERE ts.id IS NULL
UNION ALL SELECT 'student_user', COUNT(*) FROM students s LEFT JOIN users u ON u.id=s.user_id WHERE u.id IS NULL
UNION ALL SELECT 'quota_lecturer', COUNT(*) FROM lecturer_quotas q LEFT JOIN lecturers l ON l.id=q.lecturer_id WHERE l.id IS NULL;
'@)
        $orphanProblems = @($orphans | Where-Object { [int](($_ -split "`t")[1]) -ne 0 })
        $passed = $masterSame -and $invariantProblems.Count -eq 0 -and $orphanProblems.Count -eq 0

        $report = [PSCustomObject]@{
            generatedAt = (Get-Date).ToString('o'); mode = 'Cleanup'
            status = if ($passed) { 'PASS' } else { 'FAIL' }
            database = $script:DbTarget.db; manifestId = $manifest.runId
            checks = @(
                [PSCustomObject]@{ name = 'backup'; status = 'PASS'; detail = @($backupFile) }
                [PSCustomObject]@{ name = 'data_master_tidak_berubah'; status = if ($masterSame) { 'PASS' } else { 'FAIL' }; detail = @(if ($masterSame) { 'checksum identik' } else { 'BERUBAH' }) }
                [PSCustomObject]@{ name = 'invariant_kuota'; status = if ($invariantProblems.Count -eq 0) { 'PASS' } else { 'FAIL' }; detail = @($invariantProblems) }
                [PSCustomObject]@{ name = 'tanpa_relasi_yatim'; status = if ($orphanProblems.Count -eq 0) { 'PASS' } else { 'FAIL' }; detail = @($orphanProblems) }
            )
        }
        Save-Reports -Report $report

        if ($passed) {
            Remove-Item -LiteralPath $ManifestFile -Force
            Write-Host '[CLEANUP] Selesai dan terverifikasi. Manifest dihapus.' -ForegroundColor Green
            return 0
        }
        Write-Host '[CLEANUP] Verifikasi gagal; manifest DIPERTAHANKAN untuk pemeriksaan.' -ForegroundColor Red
        return 1
    }
    finally { Exit-RunLock -Lock $lock }
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
$exitCode = 0
try {
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    switch ($Mode) {
        'CheckOnly' { $exitCode = Invoke-CheckOnly }
        'Start' { $exitCode = Invoke-Start }
        'Cleanup' { $exitCode = Invoke-Cleanup }
    }
}
catch {
    $message = $_.Exception.Message
    $position = if ($_.InvocationInfo) { $_.InvocationInfo.PositionMessage } else { '' }
    $stack = $_.ScriptStackTrace
    $functionName = ''
    if ($_.InvocationInfo -and $_.InvocationInfo.MyCommand) {
        $command = $_.InvocationInfo.MyCommand
        if ($command.PSObject.Properties['Name']) { $functionName = [string]$command.Name }
        else { $functionName = $command.ToString() }
    }
    $lineNumber = if ($_.InvocationInfo) { $_.InvocationInfo.ScriptLineNumber } else { 0 }
    Add-Err -Message "FATAL $message | function=$functionName line=$lineNumber"
    if ($position) { Add-Err -Message ("POSITION: " + ($position -replace "`r?`n", ' ')) }
    if ($stack) { Add-Err -Message ("STACK: " + ($stack -replace "`r?`n", ' <- ')) }
    Write-Host "[ERROR] $message" -ForegroundColor Red
    if ($position) { Write-Host $position -ForegroundColor DarkRed }
    if ($stack) { Write-Host "Stack: $stack" -ForegroundColor DarkRed }
    try { Save-Reports -Report ([PSCustomObject]@{ generatedAt = (Get-Date).ToString('o'); mode = $Mode; status = 'ERROR'; database = if ($script:DbTarget) { $script:DbTarget.db } else { $null } }) } catch { }
    $exitCode = 1
}
finally { Close-HttpClient }

exit $exitCode
