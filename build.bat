@echo off
setlocal
cd /d "%~dp0frontend"
set NEXT_TELEMETRY_DISABLED=1
where node >nul 2>nul
if errorlevel 1 goto fail
where pnpm.cmd >nul 2>nul
if errorlevel 1 goto npm
call pnpm.cmd install --frozen-lockfile --config.node-linker=hoisted --ignore-scripts
if errorlevel 1 goto fail
goto compile
:npm
where npx.cmd >nul 2>nul
if errorlevel 1 goto fail
call npx.cmd --yes pnpm@11.25.0 install --frozen-lockfile --config.node-linker=hoisted --ignore-scripts
if errorlevel 1 goto fail
:compile
node node_modules/next/dist/bin/next build --webpack
if errorlevel 1 goto fail
cd /d "%~dp0"
exit /b 0
:fail
cd /d "%~dp0"
echo Build failed. Install Node.js 24 LTS with npm or pnpm 11.
exit /b 1

