@echo off
setlocal EnableExtensions
REM ==========================================================================
REM  start-game.cmd  -  one command for the whole stack
REM
REM    node server.mjs      (working dir: game\rogue, port 8731)
REM    cpolar http 8731     (public url -> tools\public-url.txt)
REM    then -Action watch   (keeps both alive; tunnel auto-restarts on drop,
REM                          new url written back to public-url.txt)
REM
REM  All of the logic lives in watchdog.ps1 (-Action start). Two thin .cmd
REM  wrappers on purpose: one implementation, no copy that can drift.
REM
REM  No service, no scheduled task, no Run key, no UAC, no popup window.
REM  Extra args are passed through, e.g.:  start-game.cmd -Port 8741
REM ==========================================================================

set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"

"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0watchdog.ps1" -Action start %*
if errorlevel 1 (
  echo.
  echo  start failed - see the messages above and tools\logs\
  echo.
  pause
  endlocal & exit /b 1
)

echo.
echo  keeping server + tunnel alive (auto-restart on drop, new url -^> public-url.txt).
echo  Ctrl+C or close this window to stop. To stop cleanly, run stop-game.cmd.
echo.
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0watchdog.ps1" -Action watch %*
endlocal
