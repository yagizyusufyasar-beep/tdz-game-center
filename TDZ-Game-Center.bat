@echo off
setlocal
title TDZ Game Center
cd /d "%~dp0"

rem 1) Python Launcher (py -3)
where py >nul 2>nul
if not errorlevel 1 (
  py -3 sunucu.py %*
  if not errorlevel 1 goto :done
)

rem 2) Python
where python >nul 2>nul
if not errorlevel 1 (
  python sunucu.py %*
  if not errorlevel 1 goto :done
)

rem 3) Workspace icindeki gomulu Node.js (yedek)
if exist "..\saltwater\node\node.exe" (
  "..\saltwater\node\node.exe" sunucu.js %*
  if not errorlevel 1 goto :done
)

rem 4) Sistem Node.js (yedek)
where node >nul 2>nul
if not errorlevel 1 (
  node sunucu.js %*
  if not errorlevel 1 goto :done
)

echo.
echo  [HATA] Python 3 veya Node.js bulunamadi.
echo.
echo  Cozum: https://www.python.org/downloads/ adresinden Python 3 kurun
echo  ve kurulumda "Add Python to PATH" secenegini isaretleyin.
echo.
pause
exit /b 1

:done
endlocal
