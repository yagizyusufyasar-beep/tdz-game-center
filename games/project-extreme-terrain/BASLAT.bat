@echo off
title Project Extreme Terrain - Launcher
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required to run the local web server.
  echo Install Python from https://www.python.org/downloads/ and run this file again.
  pause
  exit /b 1
)
echo Starting Project Extreme Terrain local server on http://127.0.0.1:8123 ...
start "ExtremeTerrainServer" /min python -m http.server 8123 --bind 127.0.0.1
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:8123/index.html"
exit /b 0
