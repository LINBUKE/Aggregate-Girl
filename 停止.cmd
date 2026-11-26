@echo off
chcp 65001 >nul
title 期末急救包 · 停止
cd /d "%~dp0"

echo 正在停止期末急救包...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop.ps1"
echo 已停止。可以关闭这个窗口。
timeout /t 2 /nobreak >nul
exit /b 0
