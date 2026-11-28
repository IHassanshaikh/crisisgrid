@echo off
setlocal
cd /d "%~dp0"
title CrisisGrid tests
set FAILED=0

echo === API tests ===
call pnpm test:api || set FAILED=1
echo.
echo === Web tests ===
call pnpm test:web || set FAILED=1
echo.
echo === Agent tests ===
call pnpm test:agents || set FAILED=1
echo.

if "%FAILED%"=="0" (echo ALL TESTS PASSED) else (echo SOME TESTS FAILED - scroll up to see which)
pause
