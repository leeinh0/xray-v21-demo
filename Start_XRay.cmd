@echo off
cd /d "%~dp0"
title X-Ray V2.1 Local Demo
echo X-Ray V2.1 - demo accounts only
runtime\node.exe serve.cjs --open
pause
