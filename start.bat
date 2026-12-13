@echo off
title Chi Vien 559 - Game Thuyet Trinh VNR
cd /d "%~dp0"

if not exist "node_modules" (
  echo Dang cai dat thu vien lan dau...
  call npm.cmd install
)

echo.
echo Dang khoi dong server...
echo Mo trinh duyet vao: http://localhost:3000/host?pin=1959
echo.
node server.js
pause
