<#
.SYNOPSIS
    Hard Problem Thesora - uji konkurensi kuota pembimbing, PowerShell only.

.DESCRIPTION
    Satu perintah menjalankan: pemeriksaan prasyarat, penyalaan backend/frontend
    lokal (bila belum aktif), persiapan fixture sintetis, tiga permintaan
    bersamaan, verifikasi HTTP + database, dan laporan.

    Single terminal mode: backend dijalankan lewat scripts/start-test-server.ps1
    dan frontend lewat `npm run dev`, keduanya sebagai background process dengan
    PID dan log tersimpan. Server yang sudah aktif dan sehat dipakai ulang tanpa
    membuat duplikat. Server tetap hidup setelah simulasi; hentikan yang dibuat
    runner dengan -StopRunnerServers (identitas PID diverifikasi, bukan per port).

    Tidak memakai Python/PHP sebagai runner, tidak memakai browser automation,
    tidak menyentuh thesora_db, dan tidak mereset database.

    Fixture HANYA memakai entitas sintetis ber-prefix HP-EXTREME- yang dibuat
    script ini sendiri (dosen, kuota, mahasiswa, pengajuan). Data mahasiswa
    asli tidak diubah.

    Mode:
      (default) Run   - satu terminal: start server, simulasi, verifikasi, laporan.
      -Mode Live      - LIVE-SAFE: UI Thesora asli + backend project ini + database uji;
                        fixture dan akun sintetis dipertahankan agar hasil terlihat di UI.
      -Mode CheckOnly - hanya pemeriksaan prasyarat read-only (tidak start server).
      -Mode Cleanup   - hapus fixture HP-EXTREME- dari manifest (butuh konfirmasi).
      -StopRunnerServers - hentikan hanya server yang pernah dibuat runner.

.EXAMPLE
    cd C:\xampp\htdocs\Thesora
    .\scripts\run-hard-problem.ps1

.EXAMPLE
    .\scripts\run-hard-problem.ps1 -Mode CheckOnly

.EXAMPLE
    .\scripts\run-hard-problem.ps1 -Mode Cleanup
#>
#requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Run', 'CheckOnly', 'Cleanup', 'Live')]
    [string]$Mode = 'Run',

    [string]$ApiBaseUrl = 'http://127.0.0.1:8000',
    # Port mengikuti frontend/vite.config.js (server.port = 3000, strictPort).
    [string]$FrontendUrl = 'http://localhost:3000',

    [string]$DbHost = '127.0.0.1',
    [int]$DbPort = 3314,
    [string]$DbUser = 'root',
    [string]$DbPassword = '',
    [string]$DbName = 'thesora_hard_problem_test',

    [string]$MySqlExe = 'C:\xampp\mysql\bin\mysql.exe',

    # Password akun sintetis EXTREME (hash-nya disalin, bukan dibuat ulang).
    [string]$SyntheticPassword = 'ExtremeTestOnly!2026',

    [switch]$Yes,
    [switch]$SkipFrontendCheck,
    [switch]$AllowStaleServer,

    # Timeout tunggu backend/frontend siap (detik).
    [int]$TimeoutSeconds = 90,

    # Hentikan HANYA server yang pernah dibuat runner ini (identitas PID diverifikasi).
    [switch]$StopRunnerServers
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
try { Add-Type -AssemblyName System.Net.Http | Out-Null } catch { }
[System.Net.ServicePointManager]::DefaultConnectionLimit = 1000
[System.Net.ServicePointManager]::Expect100Continue = $false

$ScriptRoot = $PSScriptRoot
$ProjectRoot = Split-Path -Parent $ScriptRoot
$BackendDir = Join-Path $ProjectRoot 'backend'
$OutputDir = Join-Path $ScriptRoot 'extreme-challenge-output'
$FixtureFile = Join-Path $OutputDir 'hard-problem-fixture.json'
$SummaryFile = Join-Path $OutputDir 'hard-problem-summary.txt'
$ResultsFile = Join-Path $OutputDir 'hard-problem-results.json'
$ErrorsFile = Join-Path $OutputDir 'hard-problem-errors.txt'

$ForbiddenDbNames = @('thesora_db', 'thesora_quota_test')
$FixturePrefix = 'HP-EXTREME-'
$ServiceFile = Join-Path $BackendDir 'app\services\supervisor_selection_service.py'
$RunnerStateFile = Join-Path $OutputDir 'hard-problem-runner-state.json'

$script:Checks = New-Object System.Collections.ArrayList
$script:Assertions = New-Object System.Collections.ArrayList
$script:Errors = New-Object System.Collections.ArrayList
$script:HttpClient = $null
$script:QuotaBaseline = @()
$script:QuotaAfter = @()
$script:RealDataBaseline = @()
$script:Fixture = $null
$script:RequestSections = [ordered]@{}
$script:Infrastructure = New-Object System.Collections.ArrayList
$script:StepIndex = 0
$script:StepTotal = 8

# ---------------------------------------------------------------------------
# Output & laporan
# ---------------------------------------------------------------------------
function Write-TextFile {
    param([string]$Path, [string]$Text)
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path -LiteralPath $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function Add-Check {
    param([string]$Name, [string]$Status, [string]$Detail = '')
    [void]$script:Checks.Add([PSCustomObject]@{ name = $Name; status = $Status; detail = $Detail })
    $line = '[CHECK] {0,-26} {1}' -f $Name, $Status
    if ($Detail) { $line += "  ($Detail)" }
    if ($Status -eq 'FAIL') { Write-Host $line -ForegroundColor Red }
    elseif ($Status -eq 'WARN') { Write-Host $line -ForegroundColor Yellow }
    else { Write-Host $line -ForegroundColor Green }
}

function Add-Assertion {
    param([string]$Name, $Expected, $Actual, [bool]$Pass, [string]$Note = '')
    [void]$script:Assertions.Add([PSCustomObject]@{
        name = $Name; expected = $Expected; actual = $Actual
        result = if ($Pass) { 'PASS' } else { 'FAIL' }; note = $Note
    })
    $label = if ($Pass) { 'PASS' } else { 'FAIL' }
    Write-Host ("  [ASSERT] {0,-46} {1} (expected={2}, actual={3})" -f $Name, $label, $Expected, $Actual) -ForegroundColor $(if ($Pass) { 'Green' } else { 'Red' })
}

function Add-ErrorLine {
    param([string]$Message)
    [void]$script:Errors.Add(('{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message))
}

function Get-FailedChecks { return ,@($script:Checks | Where-Object { $_.status -eq 'FAIL' }) }
function Get-FailedAssertions { return ,@($script:Assertions | Where-Object { $_.result -eq 'FAIL' }) }

# ---------------------------------------------------------------------------
# MySQL (client resmi XAMPP; hanya fixture sintetis & verifikasi)
# ---------------------------------------------------------------------------
function Assert-SafeTarget {
    if ($ForbiddenDbNames -contains $DbName) { throw "Database '$DbName' dilarang." }
    if (-not $DbName.EndsWith('_test')) { throw "Database '$DbName' bukan database uji (harus berakhiran _test)." }
    if ($ApiBaseUrl -notmatch '^http://(127\.0\.0\.1|localhost):\d+$') { throw "ApiBaseUrl bukan server lokal: $ApiBaseUrl" }
    if ($FrontendUrl -notmatch '^http://(127\.0\.0\.1|localhost):\d+/?$') { throw "FrontendUrl bukan server lokal: $FrontendUrl" }
    if (-not (Test-Path -LiteralPath $MySqlExe)) { throw "mysql.exe tidak ditemukan: $MySqlExe" }
}

function Invoke-MySql {
    param([string]$Sql)
    $mysqlArgs = @('-h', $DbHost, '-P', "$DbPort", '-u', $DbUser, '-N', '-B', '--default-character-set=utf8mb4', $DbName)
    $oldPwd = $env:MYSQL_PWD
    try {
        if ($DbPassword) { $env:MYSQL_PWD = $DbPassword }
        $output = $Sql | & $MySqlExe @mysqlArgs 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally { $env:MYSQL_PWD = $oldPwd }
    $lines = @($output | ForEach-Object { "$_" })
    if ($exitCode -ne 0) { throw "mysql gagal (exit $exitCode): $($lines -join ' | ')" }
    return $lines
}

# ---------------------------------------------------------------------------
# HTTP (HttpClient .NET; paralelisme PowerShell 5.1 tanpa proses tambahan)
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
    if ($Token) {
        $request.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $Token)
    }
    if ($null -ne $Body) {
        $json = $Body | ConvertTo-Json -Depth 8 -Compress
        $request.Content = New-Object System.Net.Http.StringContent($json, [System.Text.Encoding]::UTF8, 'application/json')
    }
    return [PSCustomObject]@{
        Phase = $Phase; Task = $client.SendAsync($request)
        Meta = $Meta; StartedAt = [DateTime]::UtcNow
    }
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
        return [PSCustomObject]@{
            Phase = $Item.Phase; Meta = $Item.Meta; Status = 0; Body = $_.Exception.Message
            StartedAt = $Item.StartedAt; FinishedAt = $finished
            ElapsedMs = [Math]::Round(($finished - $Item.StartedAt).TotalMilliseconds, 1)
        }
    }
    return [PSCustomObject]@{
        Phase = $Item.Phase; Meta = $Item.Meta; Status = $status; Body = $body
        StartedAt = $Item.StartedAt; FinishedAt = $finished
        ElapsedMs = [Math]::Round(($finished - $Item.StartedAt).TotalMilliseconds, 1)
    }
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

function Get-LecturerOption {
    param($Options, [int]$LecturerId)
    return @($Options | Where-Object { [int]$_.id -eq $LecturerId }) | Select-Object -First 1
}

# ---------------------------------------------------------------------------
# Infrastruktur satu terminal: start/reuse server lokal dengan aman
# ---------------------------------------------------------------------------
function Show-Step {
    param([string]$Name, [string]$Status, [switch]$Repeat)
    if (-not $Repeat) { $script:StepIndex++ }
    $dots = '.' * [Math]::Max(3, 30 - $Name.Length)
    $line = '[{0}/{1}] {2} {3} {4}' -f $script:StepIndex, $script:StepTotal, $Name, $dots, $Status
    switch ($Status) {
        'PASS' { Write-Host $line -ForegroundColor Green }
        'RUNNING' { Write-Host $line -ForegroundColor Cyan }
        'SKIP' { Write-Host $line -ForegroundColor Yellow }
        default { Write-Host $line -ForegroundColor Red }
    }
}

function Get-PortListener {
    param([int]$Port)
    return Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Get-ListenerIdentity {
    param($Listener)
    if (-not $Listener) { return $null }
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($Listener.OwningProcess)" -ErrorAction SilentlyContinue
    if (-not $proc) { return $null }
    return [PSCustomObject]@{
        pid         = [int]$proc.ProcessId
        name        = [string]$proc.Name
        commandLine = [string]$proc.CommandLine
        startTime   = ([DateTime]$proc.CreationDate).ToString('o')
    }
}

function Get-LogTail {
    param([string]$Path, [int]$Lines = 15)
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { return '(log tidak tersedia)' }
    return ((Get-Content -LiteralPath $Path -Tail $Lines -ErrorAction SilentlyContinue) -join ' | ')
}

function Wait-BackendReady {
    param([int]$TimeoutSeconds)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $last = 'belum ada respons'
    while ((Get-Date) -lt $deadline) {
        try { $health = Invoke-RestMethod -Uri "$($ApiBaseUrl.TrimEnd('/'))/health/db" -TimeoutSec 3 }
        catch { $last = $_.Exception.Message; Start-Sleep -Milliseconds 750; continue }
        if ($health.database -ne $DbName) {
            throw "Backend aktif menunjuk database '$($health.database)', bukan '$DbName'. HENTIKAN."
        }
        return $health
    }
    throw "Backend tidak siap dalam $TimeoutSeconds detik: $last"
}

function Wait-FrontendReady {
    param([int]$TimeoutSeconds)
    # Coba URL terkonfigurasi dan varian 127.0.0.1 pada port yang sama.
    $uri = [Uri]$FrontendUrl
    $altUrl = '{0}://127.0.0.1:{1}' -f $uri.Scheme, $uri.Port
    $candidates = @($FrontendUrl, $altUrl) | Select-Object -Unique
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $last = 'belum ada respons'
    while ((Get-Date) -lt $deadline) {
        foreach ($url in $candidates) {
            try {
                $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
                if ($resp.StatusCode -eq 200) { return $url }
                $last = "HTTP $($resp.StatusCode) dari $url"
            }
            catch { $last = $_.Exception.Message }
        }
        Start-Sleep -Milliseconds 750
    }
    throw "Frontend tidak siap dalam $TimeoutSeconds detik: $last"
}

function Get-ViteProcesses {
    # Hanya proses Vite milik project ini (path project ada di command line).
    return @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            $cmd = [string]$_.CommandLine
            $cmd -match 'vite' -and $cmd -like "*$ProjectRoot*"
        })
}

function Wait-ListenerIdentity {
    param([int]$Port, [int]$TimeoutSeconds = 10)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $listener = Get-PortListener -Port $Port
        if ($listener) {
            $identity = Get-ListenerIdentity -Listener $listener
            if ($identity) { return $identity }
        }
        Start-Sleep -Milliseconds 300
    }
    throw "Listener pada port $Port tidak ditemukan setelah server merespons."
}

function Ensure-MariaDb {
    if (-not (Get-PortListener -Port $DbPort)) {
        $mysqlStart = 'C:\xampp\mysql_start.bat'
        if (-not (Test-Path -LiteralPath $mysqlStart)) {
            throw "MariaDB tidak aktif pada port $DbPort dan $mysqlStart tidak ditemukan."
        }
        Write-Host "[INFO] MariaDB belum aktif; menjalankan $mysqlStart..." -ForegroundColor Yellow
        Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "`"$mysqlStart`"" -WindowStyle Hidden | Out-Null
        $deadline = (Get-Date).AddSeconds(60)
        while ((Get-Date) -lt $deadline -and -not (Get-PortListener -Port $DbPort)) { Start-Sleep -Milliseconds 750 }
    }
    if (-not (Get-PortListener -Port $DbPort)) { throw "MariaDB XAMPP tidak aktif pada port $DbPort." }

    $row = @(Invoke-MySql -Sql 'SELECT DATABASE(), @@port;')[0]
    $parts = $row -split "`t"
    if ($parts[0] -ne $DbName) { throw "Koneksi mysql menunjuk database '$($parts[0])', bukan '$DbName'. HENTIKAN." }
    if ([int]$parts[1] -ne $DbPort) { throw "Koneksi mysql memakai port $($parts[1]), bukan $DbPort." }
    Write-Host "[INFO] MariaDB aktif pada port $DbPort; database $DbName terverifikasi via mysql.exe." -ForegroundColor Yellow
}

function Load-RunnerState {
    if (Test-Path -LiteralPath $RunnerStateFile) {
        return Get-Content -LiteralPath $RunnerStateFile -Raw | ConvertFrom-Json
    }
    return [PSCustomObject]@{ updatedAt = (Get-Date).ToString('o'); servers = @() }
}

function Save-RunnerState {
    param($State)
    Write-TextFile -Path $RunnerStateFile -Text ($State | ConvertTo-Json -Depth 8)
}

function Add-RunnerServer {
    param([string]$Kind, [int]$WrapperPid, $ListenerIdentity, [string]$ListenerPattern, [string]$WrapperPattern, [string]$LogOut, [string]$LogErr)
    $state = Load-RunnerState
    $wrapper = Get-CimInstance Win32_Process -Filter "ProcessId=$WrapperPid" -ErrorAction SilentlyContinue
    $entry = [PSCustomObject]@{
        kind            = $Kind
        source          = 'started'
        wrapperPid      = $WrapperPid
        wrapperStart    = if ($wrapper) { ([DateTime]$wrapper.CreationDate).ToString('o') } else { $null }
        wrapperPattern  = $WrapperPattern
        listenerPid     = $ListenerIdentity.pid
        listenerStart   = $ListenerIdentity.startTime
        listenerPattern = $ListenerPattern
        listenerCommand = $ListenerIdentity.commandLine
        logOut          = $LogOut
        logErr          = $LogErr
        createdAt       = (Get-Date).ToString('o')
    }
    $state.servers = @(@($state.servers) + @($entry))
    $state.updatedAt = (Get-Date).ToString('o')
    Save-RunnerState -State $state
    [void]$script:Infrastructure.Add($entry)
}

function Stop-RunnerServers {
    $state = Load-RunnerState
    $remaining = @()
    foreach ($srv in @($state.servers)) {
        $listener = Get-CimInstance Win32_Process -Filter "ProcessId=$($srv.listenerPid)" -ErrorAction SilentlyContinue
        if ($listener) {
            $sameStart = ([DateTime]$listener.CreationDate).ToString('o') -eq [string]$srv.listenerStart
            $sameCmd = ([string]$listener.CommandLine) -match [regex]::Escape([string]$srv.listenerPattern)
            if ($sameStart -and $sameCmd) {
                Stop-Process -Id $srv.listenerPid -Force
                Write-Host "[STOP] $($srv.kind) listener PID $($srv.listenerPid) dihentikan (identitas cocok)." -ForegroundColor Green
            }
            else {
                Write-Host "[STOP] $($srv.kind) PID $($srv.listenerPid) TIDAK dihentikan: identitas tidak cocok." -ForegroundColor Yellow
                $remaining += $srv
                continue
            }
        }
        $wrapper = Get-CimInstance Win32_Process -Filter "ProcessId=$($srv.wrapperPid)" -ErrorAction SilentlyContinue
        if ($wrapper) {
            $wrapSame = (-not $srv.wrapperStart) -or (([DateTime]$wrapper.CreationDate).ToString('o') -eq [string]$srv.wrapperStart)
            if ($wrapSame -and ([string]$wrapper.CommandLine) -match [regex]::Escape([string]$srv.wrapperPattern)) {
                Stop-Process -Id $srv.wrapperPid -Force
                Write-Host "[STOP] $($srv.kind) wrapper PID $($srv.wrapperPid) dihentikan." -ForegroundColor Green
            }
        }
    }
    $state.servers = @($remaining)
    $state.updatedAt = (Get-Date).ToString('o')
    Save-RunnerState -State $state
    Write-Host '[STOP] Server yang dibuat runner telah diproses. Server yang di-reuse tidak disentuh.' -ForegroundColor Green
}

function Ensure-BackendRunning {
    $port = [int]([Uri]$ApiBaseUrl).Port
    $listener = Get-PortListener -Port $port
    if ($listener) {
        $identity = Get-ListenerIdentity -Listener $listener
        try { $health = Invoke-RestMethod -Uri "$($ApiBaseUrl.TrimEnd('/'))/health/db" -TimeoutSec 5 }
        catch { throw "Port $port dipakai PID $($identity.pid) tetapi backend tidak sehat ($($_.Exception.Message)). Tidak ada proses yang dihentikan otomatis." }
        if ($health.database -ne $DbName) { throw "Backend aktif menunjuk database '$($health.database)', bukan '$DbName'. HENTIKAN." }
        [void]$script:Infrastructure.Add([PSCustomObject]@{ kind = 'backend'; source = 'reused'; listenerPid = $identity.pid; wrapperPid = $null; logOut = $null; logErr = $null; listenerCommand = $identity.commandLine; listenerStart = $identity.startTime })
        Write-Host "[INFO] Backend sudah aktif dan sehat (PID $($identity.pid)); dipakai ulang tanpa duplikat." -ForegroundColor Yellow
        return
    }

    $logDir = Join-Path $OutputDir 'logs'
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $logOut = Join-Path $logDir "backend-$stamp-out.log"
    $logErr = Join-Path $logDir "backend-$stamp-err.log"
    $startScript = Join-Path $ScriptRoot 'start-test-server.ps1'
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $startScript,
        '-Port', "$port", '-DbHost', $DbHost, '-DbPort', "$DbPort", '-DbName', $DbName, '-DbUser', $DbUser)

    Write-Host "[INFO] Menjalankan backend via start-test-server.ps1 (port $port)..." -ForegroundColor Yellow
    $wrapper = Start-Process -FilePath 'powershell.exe' -ArgumentList $argList -WorkingDirectory $ProjectRoot `
        -RedirectStandardOutput $logOut -RedirectStandardError $logErr -WindowStyle Hidden -PassThru
    try { [void](Wait-BackendReady -TimeoutSeconds $TimeoutSeconds) }
    catch {
        throw "$($_.Exception.Message)`n  stdout: $(Get-LogTail -Path $logOut)`n  stderr: $(Get-LogTail -Path $logErr)"
    }
    $identity = Wait-ListenerIdentity -Port $port
    Add-RunnerServer -Kind 'backend' -WrapperPid $wrapper.Id -ListenerIdentity $identity `
        -ListenerPattern 'uvicorn' -WrapperPattern 'start-test-server' -LogOut $logOut -LogErr $logErr
    Write-Host "[INFO] Backend siap: http://127.0.0.1:$port (PID listener $($identity.pid))." -ForegroundColor Yellow
}

function Ensure-FrontendRunning {
    $port = [int]([Uri]$FrontendUrl).Port
    $listener = Get-PortListener -Port $port
    if ($listener) {
        try {
            $resp = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 5
            if ($resp.StatusCode -eq 200) {
                $identity = Get-ListenerIdentity -Listener $listener
                [void]$script:Infrastructure.Add([PSCustomObject]@{ kind = 'frontend'; source = 'reused'; listenerPid = $identity.pid; wrapperPid = $null; logOut = $null; logErr = $null; listenerCommand = $identity.commandLine; listenerStart = $identity.startTime })
                Write-Host "[INFO] Frontend sudah aktif (PID $($identity.pid)); dipakai ulang tanpa duplikat." -ForegroundColor Yellow
                return
            }
        }
        catch { }
        throw "Port $port dipakai PID $($listener.OwningProcess) tetapi frontend tidak merespons. Tidak ada proses yang dihentikan otomatis."
    }

    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) { throw 'npm.cmd tidak ditemukan di PATH. Pastikan Node.js/npm terpasang.' }
    $viteProcs = Get-ViteProcesses
    if ($viteProcs.Count -gt 0) {
        $viteInfo = ($viteProcs | ForEach-Object { "PID $($_.ProcessId)" }) -join ', '
        throw "Ada proses Vite lama ($viteInfo) tetapi tidak merespons di $FrontendUrl. Tidak membuat instance kedua; hentikan proses lama secara manual bila memang tidak dipakai."
    }
    $frontendDir = Join-Path $ProjectRoot 'frontend'
    $logDir = Join-Path $OutputDir 'logs'
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $logOut = Join-Path $logDir "frontend-$stamp-out.log"
    $logErr = Join-Path $logDir "frontend-$stamp-err.log"

    Write-Host "[INFO] Menjalankan frontend (npm run dev, port $port)..." -ForegroundColor Yellow
    $wrapper = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm run dev' -WorkingDirectory $frontendDir `
        -RedirectStandardOutput $logOut -RedirectStandardError $logErr -WindowStyle Hidden -PassThru
    try { $readyUrl = Wait-FrontendReady -TimeoutSeconds $TimeoutSeconds }
    catch {
        throw "$($_.Exception.Message)`n  stdout: $(Get-LogTail -Path $logOut)`n  stderr: $(Get-LogTail -Path $logErr)"
    }
    $identity = Wait-ListenerIdentity -Port $port
    Add-RunnerServer -Kind 'frontend' -WrapperPid $wrapper.Id -ListenerIdentity $identity `
        -ListenerPattern 'vite' -WrapperPattern 'npm run dev' -LogOut $logOut -LogErr $logErr
    Write-Host "[INFO] Frontend siap: $readyUrl (PID listener $($identity.pid))." -ForegroundColor Yellow
}

function Get-RealDataSnapshot {
    return @(Invoke-MySql -Sql @'
SELECT 'count.students', COUNT(*) FROM students WHERE student_number NOT LIKE 'HP-EXTREME-%' AND student_number NOT LIKE 'EXTREME-%';
SELECT 'count.lecturers', COUNT(*) FROM lecturers WHERE lecturer_number NOT LIKE 'HP-EXTREME-%';
SELECT 'count.users', COUNT(*) FROM users WHERE email NOT LIKE 'hp-extreme-%@example.test' AND email NOT LIKE 'extreme-%@example.test';
SELECT 'target.submissions', ts.id, s.student_number, ts.status FROM thesis_submissions ts
  JOIN students s ON s.id = ts.student_id
  WHERE s.student_number IN ('2022001003','2024001001','2024001003') ORDER BY ts.id;
SELECT 'target.assignments', COUNT(*) FROM supervisor_assignments sa
  WHERE sa.submission_id IN (SELECT id FROM thesis_submissions WHERE student_id IN
    (SELECT id FROM students WHERE student_number IN ('2022001003','2024001001','2024001003')));
SELECT 'target.assignment_rows', sa.id, sa.submission_id, sa.supervisor_1_id, sa.supervisor_2_id FROM supervisor_assignments sa
  WHERE sa.submission_id IN (SELECT id FROM thesis_submissions WHERE student_id IN
    (SELECT id FROM students WHERE student_number IN ('2022001003','2024001001','2024001003'))) ORDER BY sa.id;
'@)
}

function Get-ReportCategory {
    param([string]$Name)
    if ($Name -match '^final\.(data_asli|kuota_dosen_asli)') { return 'Integritas data asli' }
    if ($Name -match '^A\.|^B\.') { return 'API' }
    if ($Name -match '^main\.(jumlah_response|satu_yang_berhasil|dua_ditolak_409|tanpa_5xx|pesan_penuh|tiga_request)') { return 'Konkurensi' }
    if ($Name -match '^main\.|^final\.') { return 'Database' }
    return 'Infrastruktur'
}

function Get-CheckCategory {
    param([string]$Name)
    if ($Name -in @('Database client', 'Database pengujian', 'Akun sintetis', 'Kuota dosen')) { return 'Database' }
    return 'Infrastruktur'
}

# ---------------------------------------------------------------------------
# Pemeriksaan prasyarat
# ---------------------------------------------------------------------------
function Invoke-Checks {
    Add-Check 'PowerShell' $(if ($PSVersionTable.PSVersion.Major -eq 5 -and $PSVersionTable.PSVersion.Minor -ge 1) { 'PASS' } else { 'FAIL' }) ("versi " + $PSVersionTable.PSVersion)

    $required = @(
        (Join-Path $BackendDir 'main.py'),
        (Join-Path $ProjectRoot 'frontend\package.json'),
        $MySqlExe
    )
    $missing = @($required | Where-Object { -not (Test-Path -LiteralPath $_) })
    Add-Check 'Project' $(if ($missing.Count -eq 0) { 'PASS' } else { 'FAIL' }) $(if ($missing.Count) { 'hilang: ' + ($missing -join ', ') } else { $ProjectRoot })

    $health = Invoke-ApiSync -Phase 'check' -Method 'GET' -Path '/health/db' -Body $null -Token '' -Meta @{}
    $healthDb = $null
    if ($health.Status -eq 200) { $healthDb = [string](ConvertFrom-ApiBody $health.Body).database }
    Add-Check 'Backend' $(if ($health.Status -eq 200) { 'PASS' } else { 'FAIL' }) $(if ($health.Status -eq 200) { "$ApiBaseUrl (HTTP 200)" } else { "tidak merespons (status $($health.Status))" })
    Add-Check 'Database pengujian' $(if ($healthDb -eq $DbName) { 'PASS' } else { 'FAIL' }) $(if ($healthDb) { "$healthDb" } else { "tidak terverifikasi; target $DbName" })

    if ($SkipFrontendCheck) {
        Add-Check 'Frontend' 'SKIP' 'dilewati dengan -SkipFrontendCheck'
    }
    else {
        try {
            $fe = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 5
            Add-Check 'Frontend' $(if ($fe.StatusCode -eq 200) { 'PASS' } else { 'FAIL' }) "$FrontendUrl (HTTP $($fe.StatusCode))"
        }
        catch {
            Add-Check 'Frontend' 'FAIL' "$FrontendUrl tidak merespons"
        }
    }

    try {
        $versionRow = Invoke-MySql -Sql 'SELECT VERSION(), @@port, DATABASE();'
        Add-Check 'Database client' 'PASS' ($versionRow -join ' | ')
    }
    catch {
        Add-Check 'Database client' 'FAIL' $_.Exception.Message
    }

    $syntheticUsers = 0
    try {
        $syntheticUsers = [int](@(Invoke-MySql -Sql "SELECT COUNT(*) FROM users WHERE email LIKE 'extreme-%@example.test';")[0])
    }
    catch { }
    Add-Check 'Akun sintetis' $(if ($syntheticUsers -gt 0 -and $SyntheticPassword) { 'PASS' } else { 'FAIL' }) "$syntheticUsers akun EXTREME tersedia"

    $script:QuotaBaseline = @()
    $quotaProblems = @()
    try {
        $script:QuotaBaseline = @(Invoke-MySql -Sql @'
SELECT q.lecturer_id, q.max_quota, q.used_quota, q.reserved_quota,
  (SELECT COUNT(*) FROM supervisor_assignments sa WHERE sa.supervisor_1_id=q.lecturer_id OR sa.supervisor_2_id=q.lecturer_id) AS actual_assignments,
  l.lecturer_number
FROM lecturer_quotas q JOIN lecturers l ON l.id=q.lecturer_id ORDER BY q.lecturer_id;
'@)
        foreach ($row in $script:QuotaBaseline) {
            $p = $row -split "`t"
            if (([int]$p[2] + [int]$p[3]) -gt [int]$p[1]) { $quotaProblems += "lecturer=$($p[0]) over quota" }
            # Fixture sintetis sengaja dimulai pada kondisi tertentu (mis. 4/5),
            # jadi used != jumlah assignment bukan inkonsistensi data asli.
            if ($p[5] -notlike 'HP-EXTREME-*' -and [int]$p[2] -ne [int]$p[4]) { $quotaProblems += "lecturer=$($p[0]) used=$($p[2]) assignments=$($p[4])" }
        }
        $lecturerCount = [int](@(Invoke-MySql -Sql 'SELECT COUNT(*) FROM lecturers;')[0])
        Add-Check 'Kuota dosen' $(if ($lecturerCount -ge 2 -and $quotaProblems.Count -eq 0) { 'PASS' } else { 'FAIL' }) $(if ($quotaProblems.Count) { $quotaProblems -join '; ' } else { "$lecturerCount dosen, konsisten" })
    }
    catch {
        Add-Check 'Kuota dosen' 'FAIL' $_.Exception.Message
    }

    # Baseline data asli (mahasiswa/dosen/pengajuan di luar prefix sintetis)
    # untuk dibandingkan setelah simulasi.
    try { $script:RealDataBaseline = @(Get-RealDataSnapshot) }
    catch { $script:RealDataBaseline = @(); Add-ErrorLine "Gagal mengambil baseline data asli: $($_.Exception.Message)" }

    Add-Check 'Hasil sebelumnya' $(if (Test-Path -LiteralPath $FixtureFile) { 'FAIL' } else { 'PASS' }) $(if (Test-Path -LiteralPath $FixtureFile) { "fixture lama ada: $FixtureFile (jalankan -Mode Cleanup)" } else { 'tidak ada fixture tertinggal' })

    $listener = Get-NetTCPConnection -LocalPort ([int]([Uri]$ApiBaseUrl).Port) -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $listener) {
        Add-Check 'Kode backend terbaru' 'FAIL' 'server tidak berjalan; tidak dapat memeriksa umur proses'
    }
    elseif (-not (Test-Path -LiteralPath $ServiceFile)) {
        Add-Check 'Kode backend terbaru' 'WARN' 'file service tidak ditemukan'
    }
    else {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
        $fileTime = (Get-Item -LiteralPath $ServiceFile).LastWriteTime
        $stale = ([DateTime]$proc.CreationDate) -lt $fileTime
        if ($stale -and -not $AllowStaleServer) {
            Add-Check 'Kode backend terbaru' 'FAIL' "proses PID $($listener.OwningProcess) mulai $($proc.CreationDate) lebih lama dari file service $fileTime; restart server"
        }
        elseif ($stale) {
            Add-Check 'Kode backend terbaru' 'WARN' 'server lebih lama dari file service (diizinkan -AllowStaleServer)'
        }
        else {
            Add-Check 'Kode backend terbaru' 'PASS' "PID $($listener.OwningProcess) mulai $($proc.CreationDate)"
        }
    }
}

function Assert-ChecksPassed {
    $failed = Get-FailedChecks
    if ($failed.Count -gt 0) {
        Write-Host ''
        Write-Host '[STOP] Prasyarat belum terpenuhi:' -ForegroundColor Red
        foreach ($f in $failed) { Write-Host "  - $($f.name): $($f.detail)" -ForegroundColor Red }
        return $false
    }
    return $true
}

# ---------------------------------------------------------------------------
# Fixture sintetis
# ---------------------------------------------------------------------------
function New-RunId { return 'HP{0}-{1}' -f (Get-Date -Format 'yyyyMMddHHmmss'), (Get-Random -Minimum 1000 -Maximum 9999) }

function Invoke-PrepareFixture {
    $runId = New-RunId
    Write-Host "[HARD PROBLEM] Persiapan mahasiswa (fixture $FixturePrefix$runId)..." -ForegroundColor Cyan

    $sql = @"
START TRANSACTION;
SET @pwd := (SELECT password_hash FROM users WHERE email LIKE 'extreme-%@example.test' LIMIT 1);

INSERT INTO lecturers (lecturer_number,full_name,email,is_active) VALUES ('${FixturePrefix}LEC-$runId-A','[HP-EXTREME] Dosen A $runId','hp-extreme-$($runId.ToLower())-a@example.test',1);
SET @l1 := LAST_INSERT_ID();
INSERT INTO lecturer_quotas (lecturer_id,max_quota,used_quota,reserved_quota) VALUES (@l1,5,4,0);

INSERT INTO lecturers (lecturer_number,full_name,email,is_active) VALUES ('${FixturePrefix}LEC-$runId-B','[HP-EXTREME] Dosen B $runId','hp-extreme-$($runId.ToLower())-b@example.test',1);
SET @l2 := LAST_INSERT_ID();
INSERT INTO lecturer_quotas (lecturer_id,max_quota,used_quota,reserved_quota) VALUES (@l2,5,0,0);

INSERT INTO lecturers (lecturer_number,full_name,email,is_active) VALUES ('${FixturePrefix}LEC-$runId-C','[HP-EXTREME] Dosen C $runId','hp-extreme-$($runId.ToLower())-c@example.test',1);
SET @l3 := LAST_INSERT_ID();
INSERT INTO lecturer_quotas (lecturer_id,max_quota,used_quota,reserved_quota) VALUES (@l3,5,5,0);

INSERT INTO lecturers (lecturer_number,full_name,email,is_active) VALUES ('${FixturePrefix}LEC-$runId-D','[HP-EXTREME] Dosen D $runId','hp-extreme-$($runId.ToLower())-d@example.test',1);
SET @l4 := LAST_INSERT_ID();
INSERT INTO lecturer_quotas (lecturer_id,max_quota,used_quota,reserved_quota) VALUES (@l4,5,5,0);
"@

    for ($i = 1; $i -le 5; $i++) {
        $nim = "${FixturePrefix}STU-$runId-$i"
        $email = "hp-extreme-$($runId.ToLower())-stu-$i@example.test"
        $name = "[HP-EXTREME] Synthetic Student $runId $i"
        $sql += @"

INSERT INTO users (name,email,password_hash,role,is_active,must_change_password) VALUES ('$name','$email',@pwd,'mahasiswa',1,0);
SET @u$i := LAST_INSERT_ID();
INSERT INTO students (user_id,student_number,full_name,study_program) VALUES (@u$i,'$nim','$name','Teknik Informatika');
SET @s$i := LAST_INSERT_ID();
INSERT INTO thesis_submissions (student_id,title,research_description,status) VALUES (@s$i,'[HP-EXTREME] Judul uji $nim','Fixture hard problem sintetis.','diterima');
"@
    }
    $kaprodiNip = "HPK-$runId"
    $sql += @"

INSERT INTO users (name,email,nip,password_hash,role,is_active,must_change_password) VALUES ('[HP-EXTREME] Synthetic Kaprodi $runId','hp-extreme-$($runId.ToLower())-kaprodi@example.test','$kaprodiNip',@pwd,'kaprodi',1,0);
"@
    $sql += "`nCOMMIT;`n"
    $sql += @"
SELECT 'LEC', lecturer_number, id FROM lecturers WHERE lecturer_number LIKE '${FixturePrefix}LEC-$runId-%' ORDER BY lecturer_number;
SELECT 'STU', s.student_number, s.id, u.id FROM students s JOIN users u ON u.id=s.user_id WHERE s.student_number LIKE '${FixturePrefix}STU-$runId-%' ORDER BY s.student_number;
SELECT 'SUB', ts.id, ts.student_id FROM thesis_submissions ts JOIN students s ON s.id=ts.student_id WHERE s.student_number LIKE '${FixturePrefix}STU-$runId-%' ORDER BY ts.id;
SELECT 'KAP', nip, id FROM users WHERE nip='$kaprodiNip';
"@

    $rows = Invoke-MySql -Sql $sql

    $lecturers = @()
    $students = @()
    $kaprodi = $null
    $submissionByStudent = @{}
    foreach ($row in $rows) {
        $p = $row -split "`t"
        switch ($p[0]) {
            'LEC' {
                $key = $p[1].Substring($p[1].Length - 1)
                $lecturers += [PSCustomObject]@{ key = $key; id = [int]$p[2]; lecturerNumber = $p[1] }
            }
            'STU' {
                $seq = [int]($p[1].Split('-')[-1])
                $students += [PSCustomObject]@{ seq = $seq; nim = $p[1]; studentId = [int]$p[2]; userId = [int]$p[3] }
            }
            'SUB' { $submissionByStudent[[int]$p[2]] = [int]$p[1] }
            'KAP' { $kaprodi = [PSCustomObject]@{ nip = $p[1]; userId = [int]$p[2] } }
        }
    }
    foreach ($s in $students) {
        if (-not $submissionByStudent.ContainsKey($s.studentId)) { throw "Submission fixture untuk $($s.nim) tidak ditemukan." }
        $s | Add-Member -NotePropertyName submissionId -NotePropertyValue $submissionByStudent[$s.studentId]
    }
    if ($lecturers.Count -ne 4 -or $students.Count -ne 5 -or $null -eq $kaprodi) {
        throw "Fixture tidak lengkap (dosen=$($lecturers.Count), mahasiswa=$($students.Count), kaprodi=$(if ($kaprodi) { 'ada' } else { 'tidak ada' }))."
    }

    $fixture = [PSCustomObject]@{
        runId = $runId; createdAt = (Get-Date).ToString('o'); dbName = $DbName
        lecturers = $lecturers; students = $students; kaprodi = $kaprodi
    }
    Write-TextFile -Path $FixtureFile -Text ($fixture | ConvertTo-Json -Depth 8)
    $script:Fixture = $fixture
    Write-Host "[HARD PROBLEM] Fixture siap: 4 dosen sintetis, 5 mahasiswa sintetis, 5 pengajuan diterima." -ForegroundColor Cyan
    return $fixture
}

function Load-Fixture {
    if (-not (Test-Path -LiteralPath $FixtureFile)) { throw "Manifest fixture tidak ditemukan: $FixtureFile" }
    $fixture = Get-Content -LiteralPath $FixtureFile -Raw | ConvertFrom-Json
    if ($fixture.dbName -ne $DbName) { throw "Fixture milik database '$($fixture.dbName)', bukan '$DbName'." }
    return $fixture
}

function Invoke-CleanupFixture {
    $fixture = Load-Fixture
    $studentIds = @($fixture.students | ForEach-Object { [int]$_.studentId })
    $userIds = @($fixture.students | ForEach-Object { [int]$_.userId })
    $lecturerIds = @($fixture.lecturers | ForEach-Object { [int]$_.id })
    if ($fixture.PSObject.Properties.Name -contains 'kaprodi' -and $fixture.kaprodi) {
        $userIds += [int]$fixture.kaprodi.userId
    }

    # Fallback: jika manifest sempat tertulis sebelum ID tersimpan, resolve
    # ID berdasarkan prefix runId yang persis (tidak pernah menghapus data lain).
    if ($studentIds.Count -eq 0 -and $fixture.runId) {
        $stuPrefix = "${FixturePrefix}STU-$($fixture.runId)-"
        $studentIds = @(Invoke-MySql -Sql "SELECT id FROM students WHERE student_number LIKE '$stuPrefix%';" | ForEach-Object { [int]$_ })
        if ($studentIds.Count -gt 0) {
            $userIds = @(Invoke-MySql -Sql "SELECT user_id FROM students WHERE id IN ($($studentIds -join ','));" | ForEach-Object { [int]$_ })
        }
    }
    if ($lecturerIds.Count -eq 0 -and $fixture.runId) {
        $lecPrefix = "${FixturePrefix}LEC-$($fixture.runId)-"
        $lecturerIds = @(Invoke-MySql -Sql "SELECT id FROM lecturers WHERE lecturer_number LIKE '$lecPrefix%';" | ForEach-Object { [int]$_ })
    }
    if ($studentIds.Count -eq 0 -and $lecturerIds.Count -eq 0) {
        Remove-Item -LiteralPath $FixtureFile -Force
        Write-Host '[CLEANUP] Tidak ada data fixture; manifest dihapus.'
        return
    }

    if (-not $Yes) {
        $answer = Read-Host "Hapus fixture sintetis $($fixture.runId) ($($studentIds.Count) mahasiswa, $($lecturerIds.Count) dosen)? Ketik YA"
        if ($answer -ne 'YA') { Write-Host 'Cleanup dibatalkan.'; return }
    }

    # Sentinel 0: kolom ID selalu > 0, jadi IN (0) tidak pernah menghapus apa pun.
    $idList = if ($studentIds.Count) { $studentIds -join ',' } else { '0' }
    $userList = if ($userIds.Count) { $userIds -join ',' } else { '0' }
    $lecList = if ($lecturerIds.Count) { $lecturerIds -join ',' } else { '0' }

    $sql = @"
START TRANSACTION;
DELETE FROM thesis_decrees WHERE supervisor_assignment_id IN
  (SELECT id FROM supervisor_assignments WHERE submission_id IN (SELECT id FROM thesis_submissions WHERE student_id IN ($idList)))
  OR processed_by_user_id IN ($userList);
DELETE FROM notification_recipients WHERE recipient_user_id IN ($userList)
  OR notification_id IN (SELECT id FROM notifications WHERE sender_user_id IN ($userList));
DELETE FROM notifications WHERE sender_user_id IN ($userList);
DELETE FROM supervisor_selection_requests WHERE student_id IN ($idList) OR reviewed_by_user_id IN ($userList);
DELETE FROM supervisor_assignments WHERE submission_id IN (SELECT id FROM thesis_submissions WHERE student_id IN ($idList))
  OR assigned_by_user_id IN ($userList);
DELETE FROM thesis_submissions WHERE student_id IN ($idList) OR reviewed_by_user_id IN ($userList);
DELETE FROM academic_card_images WHERE uploaded_by IN ($userList);
DELETE FROM students WHERE id IN ($idList);
DELETE FROM users WHERE id IN ($userList);
DELETE FROM lecturer_quotas WHERE lecturer_id IN ($lecList);
DELETE FROM lecturers WHERE id IN ($lecList);
COMMIT;
"@
    [void](Invoke-MySql -Sql $sql)
    Remove-Item -LiteralPath $FixtureFile -Force
    Write-Host "[CLEANUP] Fixture $($fixture.runId) dihapus. Data lain tidak disentuh." -ForegroundColor Green
}

# ---------------------------------------------------------------------------
# Simulasi
# ---------------------------------------------------------------------------
function Invoke-HardProblem {
    $fixture = Load-Fixture
    $lecA = @($fixture.lecturers | Where-Object { $_.key -eq 'A' })[0]
    $lecB = @($fixture.lecturers | Where-Object { $_.key -eq 'B' })[0]
    $lecC = @($fixture.lecturers | Where-Object { $_.key -eq 'C' })[0]
    $lecD = @($fixture.lecturers | Where-Object { $_.key -eq 'D' })[0]
    $students = @($fixture.students | Sort-Object seq)
    $racers = @($students[0..2])
    $studentA = $students[3]
    $studentB = $students[4]

    # Login seluruh mahasiswa sintetis.
    $tokens = @{}
    foreach ($s in $students) {
        $r = Invoke-ApiSync -Phase 'login' -Method 'POST' -Path '/api/auth/login' `
            -Body @{ identifier = $s.nim; password = $SyntheticPassword } -Token '' -Meta @{ nim = $s.nim }
        if ($r.Status -eq 200) {
            $parsed = ConvertFrom-ApiBody $r.Body
            $tokens[$s.nim] = [string]$parsed.access_token
        }
        elseif ($r.Status -eq 429) {
            throw "Login dibatasi rate limit (HTTP 429). Restart server uji dengan .\scripts\start-test-server.ps1 -Restart."
        }
        else {
            throw "Login $($s.nim) gagal (HTTP $($r.Status))."
        }
    }

    # --- Skenario utama + C: 3 permintaan bersamaan untuk slot terakhir A ---
    Write-Host '[HARD PROBLEM] Mengirim 3 permintaan bersamaan...' -ForegroundColor Cyan
    $tasks = foreach ($s in $racers) {
        New-ApiTask -Phase 'registerMain' -Method 'POST' -Path '/api/mahasiswa/supervisor-registrations' `
            -Body @{ supervisor_1_id = $lecA.id; supervisor_2_id = $lecB.id } -Token $tokens[$s.nim] `
            -Meta @{ nim = $s.nim; submissionId = $s.submissionId }
    }
    $mainResults = @($tasks | ForEach-Object { Receive-ApiTask -Item $_ })
    $script:RequestSections['main'] = $mainResults

    Write-Host '[HARD PROBLEM] Memeriksa HTTP response...' -ForegroundColor Cyan
    foreach ($r in $mainResults) {
        Write-Host ("  {0}: HTTP {1} ({2} ms) {3}" -f $r.Meta.nim, $r.Status, $r.ElapsedMs, [string]$r.Body) -ForegroundColor Gray
    }

    $successes = @($mainResults | Where-Object { $_.Status -ge 200 -and $_.Status -lt 300 })
    $conflicts = @($mainResults | Where-Object { $_.Status -eq 409 })
    $serverErrors = @($mainResults | Where-Object { $_.Status -ge 500 -or $_.Status -eq 0 })
    $pairs = @(
        [PSCustomObject]@{ i = 0; j = 1 },
        [PSCustomObject]@{ i = 0; j = 2 },
        [PSCustomObject]@{ i = 1; j = 2 }
    )
    $overlaps = @($pairs | ForEach-Object { Test-Overlap -A $mainResults[$_.i] -B $mainResults[$_.j] })

    Add-Assertion 'main.jumlah_response' 3 $mainResults.Count ($mainResults.Count -eq 3)
    Add-Assertion 'main.satu_yang_berhasil' 1 $successes.Count ($successes.Count -eq 1)
    Add-Assertion 'main.dua_ditolak_409' 2 $conflicts.Count ($conflicts.Count -eq 2)
    Add-Assertion 'main.tanpa_5xx' 0 $serverErrors.Count ($serverErrors.Count -eq 0)
    Add-Assertion 'main.pesan_penuh' 'semua 409 memuat "penuh"' (@($conflicts | Where-Object { ([string]$_.Body).ToLower().Contains('penuh') }).Count) (@($conflicts | Where-Object { ([string]$_.Body).ToLower().Contains('penuh') }).Count -eq 2)
    Add-Assertion 'main.tiga_request_benar_benar_bersamaan' '3 pasang overlap' (@($overlaps | Where-Object { $_ }).Count) (@($overlaps | Where-Object { $_ }).Count -eq 3)

    # --- Verifikasi database skenario utama ---
    Write-Host '[HARD PROBLEM] Memverifikasi kuota database...' -ForegroundColor Cyan
    $quotaA = Invoke-MySql -Sql "SELECT max_quota,used_quota,reserved_quota FROM lecturer_quotas WHERE lecturer_id=$($lecA.id);"
    $quotaB = Invoke-MySql -Sql "SELECT max_quota,used_quota,reserved_quota FROM lecturer_quotas WHERE lecturer_id=$($lecB.id);"
    $qa = $quotaA -split "`t"; $qb = $quotaB -split "`t"
    Add-Assertion 'main.kuota_A_akhir' '5/5 reserved=0' "$($qa[1])/$($qa[0]) reserved=$($qa[2])" ($qa[0] -eq '5' -and $qa[1] -eq '5' -and $qa[2] -eq '0')
    Add-Assertion 'main.kuota_B_akhir' '1/5 reserved=0' "$($qb[1])/$($qb[0]) reserved=$($qb[2])" ($qb[0] -eq '5' -and $qb[1] -eq '1' -and $qb[2] -eq '0')

    $subIds = ($racers | ForEach-Object { $_.submissionId }) -join ','
    $assignmentRows = @(Invoke-MySql -Sql "SELECT submission_id,supervisor_1_id,supervisor_2_id FROM supervisor_assignments WHERE submission_id IN ($subIds);")
    $winnerSubmissionId = if ($successes.Count -eq 1) { [int]$successes[0].Meta.submissionId } else { -1 }
    $winnerAssigned = @($assignmentRows | Where-Object { [int](($_ -split "`t")[0]) -eq $winnerSubmissionId })
    Add-Assertion 'main.satu_assignment' 1 $assignmentRows.Count ($assignmentRows.Count -eq 1)
    Add-Assertion 'main.assignment_milik_pemenang' $winnerSubmissionId $(if ($assignmentRows.Count -eq 1) { [int](($assignmentRows[0] -split "`t")[0]) } else { 'n/a' }) ($winnerAssigned.Count -eq 1)

    $statusRows = @(Invoke-MySql -Sql "SELECT id,status FROM thesis_submissions WHERE id IN ($subIds) ORDER BY id;")
    $winnerStatus = @($statusRows | Where-Object { [int](($_ -split "`t")[0]) -eq $winnerSubmissionId })
    $loserStatuses = @($statusRows | Where-Object { [int](($_ -split "`t")[0]) -ne $winnerSubmissionId })
    Add-Assertion 'main.status_pemenang' 'ditetapkan' $(if ($winnerStatus.Count) { ($winnerStatus[0] -split "`t")[1] } else { 'n/a' }) ($winnerStatus.Count -eq 1 -and ($winnerStatus[0] -split "`t")[1] -eq 'ditetapkan')
    Add-Assertion 'main.status_kalah' 'diterima (2)' (@($loserStatuses | Where-Object { ($_ -split "`t")[1] -eq 'diterima' }).Count) (@($loserStatuses | Where-Object { ($_ -split "`t")[1] -eq 'diterima' }).Count -eq 2)

    $dup = @(Invoke-MySql -Sql "SELECT submission_id,COUNT(*) FROM supervisor_assignments WHERE submission_id IN ($subIds) GROUP BY submission_id HAVING COUNT(*)>1;")
    Add-Assertion 'main.tidak_ada_assignment_ganda' 0 $dup.Count ($dup.Count -eq 0)

    # --- Skenario A: dosen penuh (A sudah 5/5) ---
    $optionsA = Invoke-ApiSync -Phase 'lecturers' -Method 'GET' -Path '/api/mahasiswa/lecturers' -Body $null -Token $tokens[$studentA.nim] -Meta @{}
    $optA = Get-LecturerOption -Options (ConvertFrom-ApiBody $optionsA.Body) -LecturerId $lecA.id
    Add-Assertion 'A.kuota_A_tidak_tersedia_di_frontend_api' 'remaining_quota=0' $(if ($optA) { [int]$optA.remaining_quota } else { 'n/a' }) ($optA -and [int]$optA.remaining_quota -eq 0)
    $regA = Invoke-ApiSync -Phase 'registerFull' -Method 'POST' -Path '/api/mahasiswa/supervisor-registrations' `
        -Body @{ supervisor_1_id = $lecA.id; supervisor_2_id = $lecB.id } -Token $tokens[$studentA.nim] -Meta @{ nim = $studentA.nim }
    $script:RequestSections['scenarioA'] = @($regA)
    Add-Assertion 'A.api_menolak_409' 409 $regA.Status ($regA.Status -eq 409)
    $assignmentA = @(Invoke-MySql -Sql "SELECT COUNT(*) FROM supervisor_assignments WHERE submission_id=$($studentA.submissionId);")
    Add-Assertion 'A.tanpa_assignment_tambahan' 0 $assignmentA[0] ($assignmentA[0] -eq '0')

    # --- Skenario B: pasangan dosen penuh (C dan D 5/5) ---
    $optionsB = Invoke-ApiSync -Phase 'lecturers' -Method 'GET' -Path '/api/mahasiswa/lecturers' -Body $null -Token $tokens[$studentB.nim] -Meta @{}
    $optC = Get-LecturerOption -Options (ConvertFrom-ApiBody $optionsB.Body) -LecturerId $lecC.id
    $optD = Get-LecturerOption -Options (ConvertFrom-ApiBody $optionsB.Body) -LecturerId $lecD.id
    Add-Assertion 'B.kuota_C_tidak_tersedia' 'remaining_quota=0' $(if ($optC) { [int]$optC.remaining_quota } else { 'n/a' }) ($optC -and [int]$optC.remaining_quota -eq 0)
    Add-Assertion 'B.kuota_D_tidak_tersedia' 'remaining_quota=0' $(if ($optD) { [int]$optD.remaining_quota } else { 'n/a' }) ($optD -and [int]$optD.remaining_quota -eq 0)
    $regB = Invoke-ApiSync -Phase 'registerAllFull' -Method 'POST' -Path '/api/mahasiswa/supervisor-registrations' `
        -Body @{ supervisor_1_id = $lecC.id; supervisor_2_id = $lecD.id } -Token $tokens[$studentB.nim] -Meta @{ nim = $studentB.nim }
    $script:RequestSections['scenarioB'] = @($regB)
    Add-Assertion 'B.api_menolak_409' 409 $regB.Status ($regB.Status -eq 409)
    $assignmentB = @(Invoke-MySql -Sql "SELECT COUNT(*) FROM supervisor_assignments WHERE submission_id=$($studentB.submissionId);")
    Add-Assertion 'B.tanpa_assignment_tambahan' 0 $assignmentB[0] ($assignmentB[0] -eq '0')

    # --- FINAL: assignment, overbooking, konsistensi ---
    Write-Host '[FINAL] Pemeriksaan assignment...' -ForegroundColor Cyan
    $finalDup = @(Invoke-MySql -Sql 'SELECT submission_id,COUNT(*) FROM supervisor_assignments GROUP BY submission_id HAVING COUNT(*)>1;')
    Add-Assertion 'final.tidak_ada_assignment_ganda' 0 $finalDup.Count ($finalDup.Count -eq 0)

    $quotaNow = @(Invoke-MySql -Sql @'
SELECT q.lecturer_id, q.max_quota, q.used_quota, q.reserved_quota,
  (SELECT COUNT(*) FROM supervisor_assignments sa WHERE sa.supervisor_1_id=q.lecturer_id OR sa.supervisor_2_id=q.lecturer_id) AS actual_assignments,
  l.lecturer_number
FROM lecturer_quotas q JOIN lecturers l ON l.id=q.lecturer_id ORDER BY q.lecturer_id;
'@)
    Write-Host '[FINAL] Pemeriksaan overbooking...' -ForegroundColor Cyan
    $overbooking = @($quotaNow | Where-Object { $p = $_ -split "`t"; ([int]$p[2] + [int]$p[3]) -gt [int]$p[1] })
    Add-Assertion 'final.tidak_ada_overbooking' 0 $overbooking.Count ($overbooking.Count -eq 0)

    $realUnchanged = $true
    foreach ($baselineRow in $script:QuotaBaseline) {
        $actual = @($quotaNow | Where-Object { ($_ -split "`t")[0] -eq ($baselineRow -split "`t")[0] })[0]
        if ($actual -ne $baselineRow) { $realUnchanged = $false }
    }
    Add-Assertion 'final.kuota_dosen_asli_tidak_berubah' 'sama dengan baseline' $realUnchanged $realUnchanged

    $syntheticIds = ($fixture.lecturers | ForEach-Object { $_.id }) -join ','
    $reservedSynthetic = [int](@(Invoke-MySql -Sql "SELECT COALESCE(SUM(reserved_quota),0) FROM lecturer_quotas WHERE lecturer_id IN ($syntheticIds);")[0])
    Add-Assertion 'final.tidak_ada_reservasi_tergantung' 0 $reservedSynthetic ($reservedSynthetic -eq 0)

    $quotaA2 = (Invoke-MySql -Sql "SELECT used_quota FROM lecturer_quotas WHERE lecturer_id=$($lecA.id);") -split "`t"
    Add-Assertion 'final.tidak_ada_persetujuan_keenam' 5 $quotaA2[0] ($quotaA2[0] -eq '5')

    $script:QuotaAfter = $quotaNow
    $realAfter = @(Get-RealDataSnapshot)
    $realSame = (($realAfter -join "`n") -eq ($script:RealDataBaseline -join "`n"))
    Add-Assertion 'final.data_asli_tidak_berubah' 'sama dengan baseline' $realSame $realSame
}

# ---------------------------------------------------------------------------
# Laporan
# ---------------------------------------------------------------------------
function Write-Reports {
    param([string]$Status)

    $failedChecks = Get-FailedChecks
    $failedAssertions = Get-FailedAssertions
    $categories = @('Infrastruktur', 'API', 'Konkurensi', 'Database', 'Integritas data asli')
    $sectionList = foreach ($cat in $categories) {
        [PSCustomObject]@{
            category   = $cat
            checks     = @($script:Checks | Where-Object { (Get-CheckCategory $_.name) -eq $cat })
            assertions = @($script:Assertions | Where-Object { (Get-ReportCategory $_.name) -eq $cat })
        }
    }

    $results = [PSCustomObject]@{
        generatedAt = (Get-Date).ToString('o')
        status = $Status
        database = $DbName
        apiBaseUrl = $ApiBaseUrl
        frontendUrl = $FrontendUrl
        fixture = $script:Fixture
        infrastructure = @($script:Infrastructure)
        quotaBefore = @($script:QuotaBaseline)
        quotaAfter = @($script:QuotaAfter)
        sections = @($sectionList)
        checks = @($script:Checks)
        assertions = @($script:Assertions)
        requests = $script:RequestSections
        summary = [PSCustomObject]@{
            checks = @($script:Checks).Count
            checksFailed = $failedChecks.Count
            assertions = @($script:Assertions).Count
            assertionsFailed = $failedAssertions.Count
        }
    }
    Write-TextFile -Path $ResultsFile -Text ($results | ConvertTo-Json -Depth 12)

    $lines = New-Object System.Collections.ArrayList
    [void]$lines.Add('Thesora Hard Problem - summary')
    [void]$lines.Add("Generated : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    [void]$lines.Add("Status    : $Status")
    [void]$lines.Add("Database  : $DbName")
    [void]$lines.Add("API       : $ApiBaseUrl")
    [void]$lines.Add("Frontend  : $FrontendUrl")
    if ($script:Fixture) { [void]$lines.Add("Fixture   : $($script:Fixture.runId)") }
    [void]$lines.Add('')

    [void]$lines.Add('== Infrastruktur ==')
    foreach ($infra in $script:Infrastructure) {
        $src = $infra.source
        $logs = if ($infra.logOut) { "log=$($infra.logOut)" } else { 'log=-' }
        [void]$lines.Add("  [$src] $($infra.kind) listenerPid=$($infra.listenerPid) $logs")
    }
    if (@($script:Infrastructure).Count -eq 0) { [void]$lines.Add('  (tidak ada server yang dibuat/dipakai)') }

    foreach ($section in $sectionList) {
        [void]$lines.Add('')
        [void]$lines.Add("== $($section.category) ==")
        foreach ($c in $section.checks) { [void]$lines.Add(('  [{0}] CHECK {1} {2}' -f $c.status, $c.name, $c.detail)) }
        foreach ($a in $section.assertions) { [void]$lines.Add(('  [{0}] {1} expected={2} actual={3}' -f $a.result, $a.name, $a.expected, $a.actual)) }
        if (@($section.checks).Count -eq 0 -and @($section.assertions).Count -eq 0) { [void]$lines.Add('  (tidak ada data)') }
    }

    [void]$lines.Add('')
    [void]$lines.Add('Kuota sebelum (lecturer_id,max,used,reserved,assignments):')
    foreach ($row in $script:QuotaBaseline) { [void]$lines.Add("  $row") }
    [void]$lines.Add('Kuota sesudah:')
    foreach ($row in $script:QuotaAfter) { [void]$lines.Add("  $row") }
    if (@($script:QuotaAfter).Count -eq 0) { [void]$lines.Add('  (belum ada hasil simulasi)') }

    [void]$lines.Add('')
    [void]$lines.Add('HTTP results (status, durasi, dan overlap):')
    foreach ($sectionName in $script:RequestSections.Keys) {
        $items = @($script:RequestSections[$sectionName])
        foreach ($r in $items) {
            [void]$lines.Add(('  {0}/{1}: HTTP {2} in {3} ms start={4:o} end={5:o}' -f $sectionName, $r.Meta.nim, $r.Status, $r.ElapsedMs, $r.StartedAt, $r.FinishedAt))
        }
        if ($items.Count -eq 3) {
            $overlapPairs = @(
                (Test-Overlap -A $items[0] -B $items[1]),
                (Test-Overlap -A $items[0] -B $items[2]),
                (Test-Overlap -A $items[1] -B $items[2])
            )
            [void]$lines.Add("  overlap pairwise: $($overlapPairs -join ', ')")
        }
    }
    Write-TextFile -Path $SummaryFile -Text ($lines -join "`r`n")

    if ($script:Errors.Count -eq 0) {
        Write-TextFile -Path $ErrorsFile -Text "Tidak ada error tercatat.`r`n"
    }
    else {
        Write-TextFile -Path $ErrorsFile -Text (($script:Errors -join "`r`n") + "`r`n")
    }
}

# ---------------------------------------------------------------------------
# LIVE-SAFE: UI asli + backend project ini + database uji
# ---------------------------------------------------------------------------
function Assert-LiveTargets {
    # 1) Backend adalah project ini (bukan proses lain di port 8000).
    $port = [int]([Uri]$ApiBaseUrl).Port
    $listener = Get-PortListener -Port $port
    if (-not $listener) { throw "Backend tidak berjalan di port $port." }
    $identity = Get-ListenerIdentity -Listener $listener
    if ($identity.commandLine -notlike "*$BackendDir*") {
        throw "Proses di port $port bukan backend project ini: $($identity.commandLine)"
    }

    # 2) Frontend adalah Vite milik project ini.
    $viteProcs = @(Get-ViteProcesses)
    if ($viteProcs.Count -eq 0) {
        throw "Frontend Thesora asli (Vite project ini) tidak terdeteksi. Jalankan 'npm run dev' di folder frontend."
    }

    # 3) Wiring frontend -> backend (VITE_API_BASE_URL harus kosong atau backend ini).
    $envFile = Join-Path $ProjectRoot 'frontend\.env'
    if (Test-Path -LiteralPath $envFile) {
        $line = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*VITE_API_BASE_URL\s*=' }) | Select-Object -First 1
        if ($line) {
            $value = (($line -split '=', 2)[1]).Trim()
            if ($value -and $value.TrimEnd('/') -ne $ApiBaseUrl.TrimEnd('/')) {
                throw "frontend/.env mengarah ke '$value', bukan backend '$ApiBaseUrl'."
            }
        }
    }

    # 4) Database backend WAJIB database uji, bukan produksi.
    $health = Invoke-ApiSync -Phase 'live' -Method 'GET' -Path '/health/db' -Body $null -Token '' -Meta @{}
    $db = if ($health.Status -eq 200) { [string](ConvertFrom-ApiBody $health.Body).database } else { $null }
    if ($db -eq 'thesora_db') {
        throw 'Backend terhubung ke database PRODUKSI thesora_db. Mode LIVE-SAFE dihentikan tanpa menjalankan simulasi.'
    }
    if ($db -ne $DbName) {
        throw "Backend terhubung ke '$db', bukan database uji '$DbName'. Mode LIVE-SAFE dihentikan."
    }
}

function Write-LiveGuide {
    $path = Join-Path $OutputDir 'hard-problem-live-view.txt'
    $fixture = $script:Fixture
    $students = @($fixture.students | Sort-Object seq)
    $main = @($script:RequestSections['main'])
    $winner = @($main | Where-Object { $_.Status -ge 200 -and $_.Status -lt 300 }) | Select-Object -First 1
    $winnerNim = if ($winner) { $winner.Meta.nim } else { '(tidak ada pemenang)' }

    $lines = New-Object System.Collections.ArrayList
    [void]$lines.Add('Thesora Hard Problem - LIVE VIEW (UI asli)')
    [void]$lines.Add("Generated : $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
    [void]$lines.Add("Frontend  : $FrontendUrl")
    [void]$lines.Add("Backend   : $ApiBaseUrl")
    [void]$lines.Add("Database  : $DbName  (UJI - bukan produksi thesora_db)")
    [void]$lines.Add('')
    [void]$lines.Add('PENTING: UI asli menampilkan data dari database UJI, bukan produksi.')
    [void]$lines.Add('Password akun sintetis = nilai parameter -SyntheticPassword (tidak dicetak).')
    [void]$lines.Add('')
    [void]$lines.Add('Akun mahasiswa sintetis (login dengan NIM):')
    foreach ($s in $students) {
        $tag = if ($s.nim -eq $winnerNim) { 'PEMENANG (memiliki assignment)' }
        elseif ($s.seq -le 3) { 'KALAH (mendapat HTTP 409)' }
        elseif ($s.seq -eq 4) { 'skenario dosen penuh' }
        else { 'skenario semua dosen penuh' }
        [void]$lines.Add("  $($s.nim)  [$tag]")
    }
    [void]$lines.Add('')
    [void]$lines.Add("Akun Kaprodi sintetis (login dengan NIP): $($fixture.kaprodi.nip)")
    [void]$lines.Add('')
    [void]$lines.Add('Halaman mahasiswa (login NIM):')
    [void]$lines.Add('  /mahasiswa/pembimbing    -> status pendaftaran, assignment, dan pesan kuota penuh')
    [void]$lines.Add('  /mahasiswa/pemberitahuan -> notifikasi hasil')
    [void]$lines.Add('  /mahasiswa/tugas-akhir   -> daftar pengajuan')
    [void]$lines.Add('Halaman Kaprodi (login NIP):')
    [void]$lines.Add('  /kaprodi/penetapan-pembimbing -> daftar permintaan pembimbing')
    [void]$lines.Add('  /kaprodi/pemberitahuan        -> notifikasi')
    [void]$lines.Add('  /kaprodi/mahasiswa dan /kaprodi/dosen -> data sintetis')
    [void]$lines.Add('')
    [void]$lines.Add('Melihat pesan HTTP 409 kuota penuh lewat UI asli:')
    [void]$lines.Add('  1. Login sebagai salah satu akun KALAH.')
    [void]$lines.Add('  2. Buka /mahasiswa/pembimbing, pilih Dosen A dan B, klik kirim.')
    [void]$lines.Add('  3. Pesan "Ditolak karena kuota penuh..." dari backend tampil pada notice halaman.')
    [void]$lines.Add('')
    [void]$lines.Add('Membersihkan data sintetis setelah selesai:')
    [void]$lines.Add('  .\scripts\run-hard-problem.ps1 -Mode Cleanup')
    Write-TextFile -Path $path -Text ($lines -join "`r`n")
    Write-Host "[LIVE] Panduan tampilan UI: $path" -ForegroundColor Cyan
}

# ---------------------------------------------------------------------------
# Alur satu terminal (Run)
# ---------------------------------------------------------------------------
function Invoke-SingleTerminalRun {
    # [1/8] Environment
    $envProblems = @()
    if (-not ($PSVersionTable.PSVersion.Major -eq 5 -and $PSVersionTable.PSVersion.Minor -ge 1)) {
        $envProblems += "PowerShell $($PSVersionTable.PSVersion) (butuh 5.1)"
    }
    foreach ($path in @((Join-Path $BackendDir 'main.py'), (Join-Path $ProjectRoot 'frontend\package.json'), $MySqlExe)) {
        if (-not (Test-Path -LiteralPath $path)) { $envProblems += "tidak ditemukan: $path" }
    }
    if ($envProblems.Count -gt 0) {
        Show-Step 'Environment check' 'FAIL'
        throw ($envProblems -join '; ')
    }
    Show-Step 'Environment check' 'PASS'

    # [2/8] MariaDB
    Ensure-MariaDb
    Show-Step 'MariaDB check' 'PASS'

    # [3/8] Backend
    Ensure-BackendRunning
    Show-Step 'Backend startup' 'PASS'

    # [4/8] Frontend
    if ($SkipFrontendCheck) {
        Show-Step 'Frontend startup' 'SKIP'
    }
    else {
        Ensure-FrontendRunning
        Show-Step 'Frontend startup' 'PASS'
    }

    # [5/8] Pemeriksaan data + konfirmasi + fixture
    Invoke-Checks
    if (-not (Assert-ChecksPassed)) {
        Show-Step 'Synthetic fixture' 'FAIL'
        Write-Reports -Status 'PREREQ_FAILED'
        return 2
    }
    if ($Mode -eq 'Live') {
        Assert-LiveTargets
        Write-Host '[LIVE-SAFE] UI Thesora asli -> backend project ini -> database UJI (bukan produksi).' -ForegroundColor Cyan
    }
    Write-Host ''
    Write-Host 'Rencana simulasi:' -ForegroundColor White
    Write-Host '  - Fixture sintetis HP-EXTREME- (4 dosen, 5 mahasiswa, 5 pengajuan diterima)'
    Write-Host '  - Dosen A 4/5, Dosen B 0/5; 3 mahasiswa mendaftar bersamaan'
    Write-Host '  - Ekspektasi: 1 sukses, 2 x HTTP 409, kuota A akhir 5/5'
    Write-Host '  - Tambahan: dosen penuh, pasangan dosen penuh, tanpa overbooking'
    Write-Host ''

    if (-not $Yes) {
        $prompt = if ($Mode -eq 'Live') { "Tampilkan hasil di UI pada ${DbName}? Ketik LIVE" } else { "Lanjutkan simulasi pada ${DbName}? Ketik YA" }
        $expectedAnswer = if ($Mode -eq 'Live') { 'LIVE' } else { 'YA' }
        $answer = Read-Host $prompt
        if ($answer -ne $expectedAnswer) {
            Write-Host 'Dibatalkan oleh pengguna.'
            Show-Step 'Synthetic fixture' 'CANCELLED'
            return 0
        }
    }

    [void](Invoke-PrepareFixture)
    Show-Step 'Synthetic fixture' 'PASS'

    # [6/8] + [7/8] Konkurensi dan verifikasi database
    Show-Step 'Concurrent simulation' 'RUNNING'
    Invoke-HardProblem
    $concFailed = @($script:Assertions | Where-Object { $_.result -eq 'FAIL' -and (Get-ReportCategory $_.name) -eq 'Konkurensi' })
    $verifyFailed = @($script:Assertions | Where-Object { $_.result -eq 'FAIL' -and (Get-ReportCategory $_.name) -ne 'Konkurensi' })
    Show-Step 'Concurrent simulation' $(if ($concFailed.Count -gt 0) { 'FAIL' } else { 'PASS' }) -Repeat
    Show-Step 'Database verification' $(if ($verifyFailed.Count -gt 0) { 'FAIL' } else { 'PASS' })

    # [8/8] Laporan
    $failed = Get-FailedAssertions
    $status = if ($failed.Count -gt 0) { 'FAIL' } else { 'PASS' }
    foreach ($f in $failed) { Add-ErrorLine "ASSERT FAIL $($f.name) expected=$($f.expected) actual=$($f.actual)" }
    Write-Reports -Status $status
    Show-Step 'Report generation' 'PASS'
    if ($Mode -eq 'Live') { Write-LiveGuide }

    Write-Host ''
    Write-Host '================================================' -ForegroundColor White
    Write-Host ' FINAL RESULT' -ForegroundColor White
    Write-Host '================================================' -ForegroundColor White
    Write-Host (" Status simulasi : {0}" -f $status) -ForegroundColor $(if ($status -eq 'PASS') { 'Green' } else { 'Red' })
    Write-Host (" Assertion       : {0} PASS / {1} FAIL" -f @($script:Assertions | Where-Object { $_.result -eq 'PASS' }).Count, $failed.Count)
    Write-Host " Laporan         : $SummaryFile"
    Write-Host "                   $ResultsFile"
    Write-Host "                   $ErrorsFile"
    Write-Host " Fixture tersimpan: $(Test-Path -LiteralPath $FixtureFile) (cleanup manual: -Mode Cleanup)"
    Write-Host ' Server tetap berjalan; hentikan yang dibuat runner dengan -StopRunnerServers.'
    if ($Mode -eq 'Live') { Write-Host ' Data fixture dipertahankan untuk dilihat di UI; bersihkan dengan -Mode Cleanup setelah selesai.' }

    if ($failed.Count -gt 0) { return 1 }
    return 0
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
$exitCode = 0
try {
    Assert-SafeTarget
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null

    Write-Host '================================================' -ForegroundColor White
    Write-Host ' THESORA HARD PROBLEM SIMULATION' -ForegroundColor White
    Write-Host ' SINGLE TERMINAL MODE' -ForegroundColor White
    Write-Host '================================================' -ForegroundColor White

    if ($StopRunnerServers) {
        Stop-RunnerServers
    }
    elseif ($Mode -eq 'Cleanup') {
        Invoke-CleanupFixture
    }
    elseif ($Mode -eq 'CheckOnly') {
        Invoke-Checks
        $passed = Assert-ChecksPassed
        Write-Host ''
        Write-Host ("[CHECK] Ringkasan: {0} PASS, {1} WARN, {2} FAIL" -f `
            @($script:Checks | Where-Object { $_.status -eq 'PASS' }).Count,
            @($script:Checks | Where-Object { $_.status -eq 'WARN' }).Count,
            @($script:Checks | Where-Object { $_.status -eq 'FAIL' }).Count)
        if (-not $passed) { $exitCode = 2 }
    }
    else {
        $exitCode = Invoke-SingleTerminalRun
    }
}
catch {
    Add-ErrorLine "FATAL $($_.Exception.Message)"
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    try { Write-Reports -Status 'ERROR' } catch { }
    $exitCode = 1
}
finally {
    Close-HttpClient
}

exit $exitCode
