@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto install
if not exist "frontend\out\index.html" goto install
goto run
:install
call install.bat
if errorlevel 1 exit /b 1
:run
".venv\Scripts\python.exe" -X utf8 -u server.py
if errorlevel 1 pause

