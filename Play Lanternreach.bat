@echo off
title Lanternreach
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Lanternreach needs Node.js. Get the LTS version from https://nodejs.org and try again.
  echo.
  pause
  exit /b 1
)
if not exist "node_modules\ws" (
  echo.
  echo   Getting things ready. This only happens once and needs the internet.
  echo.
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo   That did not finish. Check your internet connection and try again.
    echo.
    pause
    exit /b 1
  )
)
if not defined PORT set PORT=4780
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"
node server.js
pause
