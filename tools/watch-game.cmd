@echo off
setlocal EnableExtensions
REM ==========================================================================
REM  watch-game.cmd  -  keep the stack alive while this window is open
REM
REM  Same thing as:  powershell -ExecutionPolicy Bypass -File watchdog.ps1 -Action watch
REM  but you can double-click it. Checks every 5 s, restarts whatever died,
REM  rewrites public-url.txt when the tunnel gets a new address.
REM
REM  Ctrl+C or closing this window ends it. Nothing is registered anywhere:
REM  no service, no scheduled task, no autostart.
REM ==========================================================================

set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"

"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0watchdog.ps1" -Action watch %*
endlocal
