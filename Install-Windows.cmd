@echo off
rem Install-Windows.cmd - builds NEXORA from this folder, installs it for the current user and puts a NEXORA icon on the Desktop.
rem   Install-Windows.cmd            install or update
rem   Install-Windows.cmd --remove   remove the app and the icons (your data is NOT touched)
rem Needs Node.js 20+ and an internet connection the first time (npm downloads Electron). No administrator rights.
rem The old PowerShell version of NEXORA (Program Files) is not touched: this one goes in %LOCALAPPDATA%\Programs\NEXORA-2.
rem Optional overrides (used by the tests): NEXORA_INSTALL_DIR, NEXORA_DESKTOP, NEXORA_STARTMENU.
setlocal
cd /d "%~dp0"
if not defined NEXORA_INSTALL_DIR set "NEXORA_INSTALL_DIR=%LOCALAPPDATA%\Programs\NEXORA-2"
if not defined NEXORA_DESKTOP set "NEXORA_DESKTOP=%USERPROFILE%\Desktop"
if not defined NEXORA_STARTMENU set "NEXORA_STARTMENU=%APPDATA%\Microsoft\Windows\Start Menu\Programs"
set "LNK_NAME=NEXORA 2.lnk"

if /i "%~1"=="--remove" (
  taskkill /im NEXORA.exe /f >nul 2>nul
  if exist "%NEXORA_INSTALL_DIR%" rmdir /s /q "%NEXORA_INSTALL_DIR%"
  del /q "%NEXORA_DESKTOP%\%LNK_NAME%" "%NEXORA_STARTMENU%\%LNK_NAME%" >nul 2>nul
  echo NEXORA removed. Your data folder was left untouched.
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or later is required: https://nodejs.org/
  pause
  exit /b 1
)

echo ==^> Installing dependencies
call npm install
if errorlevel 1 goto :fail

echo ==^> Building NEXORA ^(a few minutes the first time^)
if exist dist rmdir /s /q dist
call npx electron-builder --win --dir
if errorlevel 1 goto :fail
if not exist "dist\win-unpacked\NEXORA.exe" goto :fail

echo ==^> Installing in %NEXORA_INSTALL_DIR%
taskkill /im NEXORA.exe /f >nul 2>nul
if exist "%NEXORA_INSTALL_DIR%" rmdir /s /q "%NEXORA_INSTALL_DIR%"
mkdir "%NEXORA_INSTALL_DIR%"
xcopy "dist\win-unpacked\*" "%NEXORA_INSTALL_DIR%\" /e /i /q /y >nul
if errorlevel 1 goto :fail

echo ==^> Creating the Desktop and Start menu icons
set "TARGET=%NEXORA_INSTALL_DIR%\NEXORA.exe"
for %%D in ("%NEXORA_DESKTOP%" "%NEXORA_STARTMENU%") do (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path '%%~D' '%LNK_NAME%')); $s.TargetPath='%TARGET%'; $s.WorkingDirectory='%NEXORA_INSTALL_DIR%'; $s.IconLocation='%TARGET%,0'; $s.Description='NEXORA'; $s.Save()"
)
rmdir /s /q dist >nul 2>nul
echo.
echo Done. NEXORA is in %NEXORA_INSTALL_DIR% and on your Desktop ^("NEXORA 2"^).
echo To remove it: Install-Windows.cmd --remove
if not defined NEXORA_NO_PAUSE pause
exit /b 0

:fail
echo.
echo Installation failed. See the messages above.
if not defined NEXORA_NO_PAUSE pause
exit /b 1
