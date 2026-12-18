@echo off
setlocal
cd /d "%~dp0" || exit /b 1

if not exist "web\dist\index.html" (
  echo First run: downloading dependencies and building the web app...
  call npm.cmd --prefix web ci --no-audit --no-fund || goto :build_failed
  call npm.cmd --prefix web run build || goto :build_failed
)

node scripts\demo.mjs
set "demo_exit=%errorlevel%"
pause
exit /b %demo_exit%

:build_failed
echo Could not build the web app. Check that Node.js 22 or later is on PATH and that you are online.
pause
exit /b 1
