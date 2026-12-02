@echo off
setlocal EnableExtensions EnableDelayedExpansion
REM ==========================================================================
REM  stop-tunnel.cmd  -  closes the quick tunnel opened by start-tunnel.cmd
REM
REM  Kills exactly the process recorded in tunnel.pid, so an unrelated
REM  cloudflared you may have started by hand is left alone.
REM  Nothing is installed and nothing restarts by itself afterwards.
REM ==========================================================================

cd /d "%~dp0"

REM full paths: a bare "find"/"tasklist" can be shadowed by a unix toolset
REM if this is started from Git Bash / MSYS instead of Explorer.
set "SYS=%SystemRoot%\System32"

set "PIDFILE=%~dp0tunnel.pid"
set "URLFILE=%~dp0tunnel-url.txt"

if not exist "%PIDFILE%" goto :no_pid

set "PID="
for /f "usebackq tokens=*" %%P in ("%PIDFILE%") do set "PID=%%P"

if not defined PID goto :empty_pid

echo  stopping cloudflared, pid !PID! ...

"%SYS%\taskkill.exe" /PID !PID! /T /F >nul 2>&1
if errorlevel 1 goto :not_running

echo  tunnel closed.
goto :cleanup

:not_running
echo  process !PID! was no longer running ^(nothing to do^).
goto :cleanup

:empty_pid
echo  tunnel.pid is empty, removing it.
del /q "%PIDFILE%" >nul 2>&1
goto :done

:no_pid
echo  no tunnel.pid found - start-tunnel.cmd did not leave one behind.
"%SYS%\tasklist.exe" /FI "IMAGENAME eq cloudflared.exe" 2>nul | "%SYS%\find.exe" /i "cloudflared.exe" >nul
if not errorlevel 1 goto :strays
echo  no cloudflared.exe is running.
goto :done

:strays
echo.
echo  [WARN] a cloudflared.exe is running but this script has no pid for it.
echo         it was not started by start-tunnel.cmd. close it yourself with:
echo         taskkill /IM cloudflared.exe /F
goto :done

:cleanup
del /q "%PIDFILE%" >nul 2>&1
if exist "%URLFILE%" del /q "%URLFILE%" >nul 2>&1
echo  cleaned up tunnel.pid and tunnel-url.txt
echo  the log is kept for reference: %~dp0tunnel.log

:done
echo.
endlocal
exit /b 0
