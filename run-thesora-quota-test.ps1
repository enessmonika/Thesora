# Menjalankan Thesora dengan database fixture pengujian (thesora_quota_test).
#
# Konfigurasi produksi di backend/.env TIDAK diubah. Skrip ini hanya
# men-set environment variable DB_NAME pada proses ini; app/core/config.py
# memanggil load_dotenv() tanpa override, sehingga nilai proses menang.
#
# Pemakaian:
#   .\run-thesora-quota-test.ps1              # build + server di 127.0.0.1:8000
#   .\run-thesora-quota-test.ps1 -SkipBuild   # pakai frontend/dist terakhir
param(
    [int]$Port = 8000,
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$expectedDb = 'thesora_quota_test'

# Wajib diset SEBELUM python/uvicorn dijalankan.
$env:DB_NAME = $expectedDb

if (-not $SkipBuild) {
    Write-Host "[Thesora-Uji] Build frontend..."
    Push-Location (Join-Path $root 'frontend')
    try {
        & cmd.exe /c "npm run build 2>&1"
        if ($LASTEXITCODE -ne 0) { throw "Build frontend gagal (exit $LASTEXITCODE)." }
    } finally {
        Pop-Location
    }
}

Push-Location (Join-Path $root 'backend')
try {
    # Preflight: buktikan konfigurasi yang benar-benar dibaca aplikasi.
    Write-Host "[Thesora-Uji] Preflight konfigurasi database..."
    & .\.venv\Scripts\python.exe -c "from app.core.config import settings; print('EFFECTIVE_DB', settings.db_host, settings.db_port, settings.db_name); raise SystemExit(0 if (settings.db_name == 'thesora_quota_test' and settings.db_host == '127.0.0.1' and int(settings.db_port) == 3314) else 1)"
    if ($LASTEXITCODE -ne 0) {
        throw "Preflight gagal: konfigurasi database tidak sesuai target uji."
    }

    Write-Host "[Thesora-Uji] Menjalankan FastAPI (DB $expectedDb) di http://127.0.0.1:$Port ..."
    & .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port $Port
} finally {
    Pop-Location
}
