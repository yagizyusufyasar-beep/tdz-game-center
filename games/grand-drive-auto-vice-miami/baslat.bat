@echo off
chcp 65001 >nul
title Grand Drive: Auto Vice Miami - Yerel Sunucu
cd /d "%~dp0"

if not exist "index.html" (
  echo [HATA] index.html bulunamadi.
  echo Bu dosyayi grand-drive-auto-vice-miami klasorunun icinden calistirin.
  pause
  exit /b 1
)

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo.
  echo [HATA] Python bulunamadi.
  echo Lutfen Python 3 kurun: https://www.python.org/downloads/
  echo Kurulumda "Add Python to PATH" secenegini isaretleyin.
  echo.
  pause
  exit /b 1
)

%PY% "%~dp0sunucu.py" %*
if errorlevel 1 (
  echo.
  echo [HATA] Sunucu baslatilamadi veya beklenmedik sekilde kapandi.
  pause
)
