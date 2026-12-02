@echo off
setlocal EnableExtensions
REM ==========================================================================
REM  stop-game.cmd  -  closes exactly what start-game.cmd opened
REM
REM  Reads tools\game.pid and kills those two PIDs (tunnel first, then server).
REM  A node/cpolar you started by hand is NOT touched - that is the point.
REM  Logs stay in tools\logs (7 days).
REM ==========================================================================

set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"

"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0watchdog.ps1" -Action stop %*
if errorlevel 1 (
  echo.
  echo  stop failed - see the messages above
  echo.
  pause
)
endlocal
