<#
.SYNOPSIS
    Jalankan backend Thesora lokal untuk extreme challenge dengan rate limit uji.

.DESCRIPTION
    Mengatur environment HANYA untuk proses server yang dijalankan script ini:
      - DB_NAME         : database uji (wajib berakhiran _test; thesora_db ditolak)
      - LOGIN_RATE_LIMIT_PER_IP : dinaikkan (default 1000/15minutes)
      - LOGIN_RATE_LIMIT_PER_IP_IDENTIFIER : TIDAK diubah (tetap 5/15minutes)

    File backend/.env tidak diubah, sehingga konfigurasi ini tidak bocor ke
    server lain atau environment produksi. Rate limiting tetap aktif.

.EXAMPLE
    .\start-test-server.ps1 -Restart

.EXAMPLE
    .\start-test-server.ps1 -ShowConfigOnly
#>
[CmdletBinding()]
param(
    [string]$ListenHost = '127.0.0.1',
    [int]$Port = 8000,

    [string]$DbHost = '127.0.0.1',
    [int]$DbPort = 3314,
    [string]$DbName = 'thesora_hard_problem_test',
    [string]$DbUser = 'root',

    [string]$LoginRateLimitPerIp = '1000/15minutes',
    [string]$LoginRateLimitPerIpIdentifier = '5/15minutes',
    [int]$LoginRateLimitWindowSeconds = 900,

    [switch]$Restart,
    [switch]$ShowConfigOnly
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $ProjectRoot 'backend'
$PythonExe = Join-Path $BackendDir '.venv\Scripts\python.exe'

# --- Guard: hanya database uji lokal -----------------------------------------
if ($DbName -in @('thesora_db', 'thesora_quota_test') -or -not $DbName.EndsWith('_test')) {
    throw "Database '$DbName' bukan database uji. Gunakan nama berakhiran _test."
}
if ($ListenHost -notin @('127.0.0.1', 'localhost')) {
    throw "ListenHost harus 127.0.0.1/localhost, bukan '$ListenHost'."
}
if (-not (Test-Path -LiteralPath $PythonExe)) {
    throw "Python venv backend tidak ditemukan: $PythonExe"
}

# --- Environment hanya untuk proses ini dan anaknya ---------------------------
$env:DB_HOST = $DbHost
$env:DB_PORT = "$DbPort"
$env:DB_NAME = $DbName
$env:DB_USER = $DbUser
$env:LOGIN_RATE_LIMIT_PER_IP = $LoginRateLimitPerIp
$env:LOGIN_RATE_LIMIT_PER_IP_IDENTIFIER = $LoginRateLimitPerIpIdentifier
$env:LOGIN_RATE_LIMIT_WINDOW_SECONDS = "$LoginRateLimitWindowSeconds"

$configCheck = @'
from app.core.config import settings
print('DB_NAME =', settings.db_name)
print('DB_HOST:PORT =', settings.db_host + ':' + str(settings.db_port))
print('LOGIN_RATE_LIMIT_PER_IP =', settings.login_rate_limit_per_ip)
print('LOGIN_RATE_LIMIT_PER_IP_IDENTIFIER =', settings.login_rate_limit_per_ip_identifier)
print('LOGIN_RATE_LIMIT_WINDOW_SECONDS =', settings.login_rate_limit_window_seconds)
'@

Push-Location $BackendDir
try {
    Write-Host 'Konfigurasi efektif (tanpa secret):'
    & $PythonExe -c $configCheck
    if ($LASTEXITCODE -ne 0) { throw 'Gagal membaca konfigurasi backend.' }

    if ($ShowConfigOnly) { return }

    if ($Restart) {
        $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($listener) {
            Write-Host "Menghentikan server lama (PID $($listener.OwningProcess)) pada port $Port..."
            Stop-Process -Id $listener.OwningProcess -Force
            Start-Sleep -Seconds 2
        }
    }
    $stillListening = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($stillListening) {
        throw "Port $Port masih dipakai PID $($stillListening.OwningProcess). Jalankan dengan -Restart atau hentikan server lama."
    }

    Write-Host "Menjalankan uvicorn di http://${ListenHost}:$Port (Ctrl+C untuk berhenti)..."
    & $PythonExe -m uvicorn main:app --host $ListenHost --port $Port
}
finally {
    Pop-Location
}
