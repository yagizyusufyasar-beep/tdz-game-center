@echo off
chcp 65001 >nul
title Aevum
rem Aevum - yerel sunucuyu baslatir ve tarayiciyi acar (http://localhost:5173).
rem Giris (Google) gerekmez; oyun yerel profille acilir. Muzik kapalidir.
cd /d "%~dp0"

set "PY="
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if not defined PY (
  where python >nul 2>nul
  if not errorlevel 1 set "PY=python"
)
if not defined PY (
  echo Python 3 bulunamadi. https://www.python.org/downloads/ adresinden kurun.
  echo (Kurulumda "Add python.exe to PATH" secenegini isaretleyin.)
  pause
  exit /b 1
)

%PY% server_local.py 5173 --open
if errorlevel 1 pause
