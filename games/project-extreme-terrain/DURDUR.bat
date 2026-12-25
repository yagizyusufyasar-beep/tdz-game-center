@echo off
title Project Extreme Terrain - Stop Server
echo Stopping Project Extreme Terrain local server on port 8123...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8123" ^| findstr "LISTENING"') do (
  taskkill /PID %%a /F >nul 2>nul
)
echo Done.
timeout /t 2 /nobreak >nul
exit /b 0
