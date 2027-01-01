@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules call npm.cmd ci --omit=dev
if not exist sdk mkdir sdk
if not exist sdk\cloudflared.exe (
  curl.exe -fsSL --retry 2 https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe -o sdk\cloudflared.exe
  if errorlevel 1 exit /b 1
)
node -e "require('net').createServer().on('error',()=>process.exit(1)).listen(37941,'127.0.0.1',function(){this.close()})"
if errorlevel 1 (
  echo Preview port is in use. Check private\preview\url.txt for the current link.
  pause
  exit /b 1
)
node public-preview.cjs
pause
