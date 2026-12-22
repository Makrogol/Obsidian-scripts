@echo off
setlocal DisableDelayedExpansion
set "ANIME_SETUP=%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE };" ^
  "$arch = switch ($cpu) { 'ARM64' { 'arm64' } 'AMD64' { 'x64' } default { throw 'Unsupported CPU' } };" ^
  "& (Join-Path $env:ANIME_SETUP ('runtime\' + $arch + '\node.exe')) (Join-Path $env:ANIME_SETUP 'install.cjs'); exit $LASTEXITCODE"
set "result=%errorlevel%"
if not defined CI pause
exit /b %result%
