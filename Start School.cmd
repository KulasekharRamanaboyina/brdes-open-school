@echo off
cd /d "%~dp0"
if not exist private mkdir private
if not exist node_modules call npm.cmd ci --omit=dev
powershell.exe -NoProfile -Command "try { $null=Invoke-WebRequest -UseBasicParsing http://localhost:3000 -TimeoutSec 2; exit 0 } catch { exit 1 }"
if errorlevel 1 (
 start "BRDES School server" cmd.exe /k npm.cmd start
 timeout /t 3 /nobreak >nul
)
start "" http://localhost:3000
