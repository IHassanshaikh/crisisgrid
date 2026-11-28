@echo off
setlocal
cd /d "%~dp0"
title CrisisGrid launcher

where pnpm >nul 2>nul || (echo pnpm was not found. Install Node.js 22.5+ and then run: npm install -g pnpm & pause & exit /b 1)

if not exist node_modules (
  echo Installing Node packages...
  call pnpm install || goto :fail
)

if not exist services\agents\.venv\Scripts\python.exe (
  echo Creating the Python environment...
  python -m venv services\agents\.venv || goto :fail
)
echo Checking Python packages...
services\agents\.venv\Scripts\python.exe -m pip install -q -r services\agents\requirements.txt || goto :fail

echo Loading fresh demo data...
call pnpm db:reset || (echo If this failed, close any old CrisisGrid windows first and try again. & goto :fail)

rem Remove the old compiled website so the latest pages are always used.
if exist apps\web\.next rmdir /s /q apps\web\.next

start "CrisisGrid API" cmd /k pnpm dev:api
start "CrisisGrid Agents" cmd /k pnpm dev:agents
start "CrisisGrid Web" cmd /k pnpm dev:web

echo Waiting for the website to start...
timeout /t 20 /nobreak >nul
start "" http://localhost:3005

echo.
echo CrisisGrid is running at http://localhost:3005
echo Sign in with a demo account (password: crisisgrid-demo).
echo To stop it, close the three CrisisGrid windows.
pause
exit /b 0

:fail
echo.
echo Something went wrong. Read the message above.
pause
exit /b 1
