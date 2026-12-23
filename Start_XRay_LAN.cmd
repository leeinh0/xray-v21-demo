@echo off
cd /d "%~dp0"
title X-Ray V2.1 LAN Demo
echo Use only on a trusted private network and with fictional data.
echo This starts a LAN HTTP server. Do NOT publish to the Internet.
choice /C YN /M "Start LAN demo"
if errorlevel 2 exit /b
runtime\node.exe serve.cjs --open --lan
pause
