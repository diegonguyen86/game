@echo off
title Hanh Trinh Chi Vien 559 - VNR
cd /d "%~dp0"

if not exist "node_modules" (
  echo Dang cai dat thu vien lan dau...
  call npm.cmd install
)

echo.
echo Dang khoi dong server...
echo Mo trinh duyet vao: http://localhost:3000/host (nhap PIN trong man hinh khoa)
echo.
node server.js
pause
