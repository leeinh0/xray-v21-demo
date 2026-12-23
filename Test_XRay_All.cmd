@echo off
cd /d "%~dp0"
for %%t in (module-v114.test.cjs test-auth.cjs test-auth-flow.cjs test-lms.cjs test-http.cjs test-preview-paths.cjs test-teacher-ui.cjs test-student-ui.cjs test-entry.cjs test-entry-http.cjs test-reopen.cjs test-reopen-http.cjs) do (
  echo === %%t ===
  runtime\node.exe "tests\%%t" .
  if errorlevel 1 goto fail
)
echo ALL AUTOMATED TESTS PASSED
pause
exit /b 0
:fail
echo TEST FAILED
pause
exit /b 1
