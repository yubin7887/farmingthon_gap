@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node scripts\demo.mjs --safety-test
set "demo_exit=%errorlevel%"
pause
exit /b %demo_exit%
