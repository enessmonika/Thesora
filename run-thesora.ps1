# Menjalankan Thesora sebagai SATU server: build frontend lalu jalankan FastAPI.
# Pemakaian:
#   .\run-thesora.ps1              # build + server di http://127.0.0.1:8000
#   .\run-thesora.ps1 -Port 8000   # pilih port lain
#   .\run-thesora.ps1 -SkipBuild   # pakai build terakhir (frontend/dist)
param(
    [int]$Port = 8000,
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot

if (-not $SkipBuild) {
    Write-Host "[Thesora] Build frontend..."
    Push-Location (Join-Path $root 'frontend')
    try {
        & cmd.exe /c "npm run build 2>&1"
        if ($LASTEXITCODE -ne 0) { throw "Build frontend gagal (exit $LASTEXITCODE)." }
    } finally {
        Pop-Location
    }
}

Write-Host "[Thesora] Menjalankan FastAPI di http://127.0.0.1:$Port ..."
Push-Location (Join-Path $root 'backend')
try {
    & .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port $Port
} finally {
    Pop-Location
}
