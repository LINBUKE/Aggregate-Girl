@echo off
chcp 65001 >nul
title 期末急救包
cd /d "%~dp0"

rem 后端已经在跑：直接打开页面，不重复启动
netstat -an | findstr /C:":8777" | findstr /I "LISTENING" >nul 2>nul
if not errorlevel 1 (
  start "" http://127.0.0.1:8777/
  exit /b 0
)

set "NODE_EXE=%~dp0runtime\node\node.exe"
if not exist "%NODE_EXE%" (
  set "NODE_EXE=node"
  where node >nul 2>nul
  if errorlevel 1 (
    echo.
    echo   没有找到 Node 运行时，发布包可能不完整。
    echo   请重新解压整个压缩包后再试。
    echo.
    pause
    exit /b 1
  )
)

echo 正在启动本地后端（首次启动会顺带准备 OCR 引擎，请稍候）...
rem 用 wscript 隐藏启动：没有黑色控制台窗口，也没有任务栏按钮
start "" wscript.exe //nologo "%~dp0launch-hidden.vbs" "%NODE_EXE%" "%~dp0server.js"

set /a _try=0
:wait
timeout /t 1 /nobreak >nul
netstat -an | findstr /C:":8777" | findstr /I "LISTENING" >nul 2>nul
if not errorlevel 1 goto open
set /a _try+=1
if %_try% lss 20 goto wait

echo.
echo   启动超时。请双击本目录下的 backend.log 查看原因。
echo.
pause
exit /b 1

:open
start "" http://127.0.0.1:8777/
exit /b 0
