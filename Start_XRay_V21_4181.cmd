@echo off
setlocal
cd /d "%~dp0"
title X-Ray V2.1 -- separate local port 4181
if not exist "runtime\node.exe" (
  echo Extract the FULL V2.1 package before running this file.
  pause
  exit /b 1
)
if not exist "public\auth.html" (
  echo V2.1 login page not found. Use the V2.1 folder, not V1.14.
  pause
  exit /b 1
)
set "PORT=4181"
echo X-Ray V2.1 - separate login-enabled demo
echo Opening the actual address displayed by the server.
"runtime\node.exe" serve.cjs --open
pause
endlocal
