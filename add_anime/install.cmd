@echo off
setlocal
node "%~dp0install.cjs"
set "result=%errorlevel%"
if not defined CI pause
exit /b %result%
