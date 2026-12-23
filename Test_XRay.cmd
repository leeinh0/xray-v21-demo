@echo off
cd /d "%~dp0"
title X-Ray V2.1 Tests
runtime\node.exe tests\module-v114.test.cjs
if errorlevel 1 goto fail
runtime\node.exe tests\test-auth.cjs
if errorlevel 1 goto fail
runtime\node.exe tests\test-lms.cjs
if errorlevel 1 goto fail
runtime\node.exe tests\test-http.cjs
if errorlevel 1 goto fail
runtime\node.exe tests\test-preview-paths.cjs
if errorlevel 1 goto fail
runtime\node.exe tests\test-auth-flow.cjs
if errorlevel 1 goto fail
echo ALL AUTOMATED TESTS PASSED
pause
exit /b 0
:fail
echo TEST FAILED
pause
exit /b 1
