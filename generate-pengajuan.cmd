@echo off
REM Shim: ./generate-pengajuan -> scripts\generate-pengajuan.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\generate-pengajuan.ps1" %*
exit /b %ERRORLEVEL%
