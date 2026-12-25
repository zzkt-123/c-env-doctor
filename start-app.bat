@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "APP_DIR=%~dp0"
if not exist "%APP_DIR%node_modules\electron\dist\electron.exe" (
  echo Electron is not installed. Run "npm install" in this folder first.
  pause
  exit /b 1
)
start "" "%APP_DIR%node_modules\electron\dist\electron.exe" "%APP_DIR%"
endlocal
