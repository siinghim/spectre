@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
chcp 65001 >nul
set "NODE=node.exe"
if exist "%~dp0runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
call :checknode
if errorlevel 1 (
  set "NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
  call :checknode
  if errorlevel 1 goto neednode
)
if exist ".runtime\node_modules\@deepseek-ai\dsh\lib\bin.js" goto run
if exist "node_modules\@deepseek-ai\dsh\lib\bin.js" goto run
where.exe npm.cmd >nul 2>&1
if errorlevel 1 goto neednode
echo 首次启动需要联网将 DeepSeek Harness 及其依赖安装到当前文件夹。
choice /C YN /M "安装并继续？"
if errorlevel 2 exit /b 0
call npm.cmd install --ignore-scripts --no-fund --no-audit
if errorlevel 1 goto failed
:run
if /i "%~1"=="--check" goto checkconfig
echo 正在启动 MARX 共读，请保留本窗口。退出时可按 Ctrl+C。
if /i "%~1"=="--classic" (
  "%NODE%" launch.mjs --classic
) else (
  "%NODE%" launch.mjs
)
if errorlevel 1 goto failed
exit /b 0
:checkconfig
"%NODE%" launch.mjs --dump-config
exit /b %errorlevel%
:checknode
"%NODE%" -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(+( !(a===24 && (b>22 || b===22 && c>=3) || a===26 && (b>13 || b===13 && c>=1) || a>26) ))" >nul 2>&1
exit /b %errorlevel%
:neednode
echo 需要 Node.js 24.22.3 以上的 24.x 版本或 26.13.1 及以上版本，含 npm。
echo 请从 https://nodejs.org/ 安装。也可以先打开“共读练习.html”。
pause
exit /b 1
:failed
echo 启动失败。请查看上面的提示，或先使用离线练习。
pause
exit /b 1
