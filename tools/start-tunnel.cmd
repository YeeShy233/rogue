@echo off
setlocal EnableExtensions EnableDelayedExpansion
REM ==========================================================================
REM  start-tunnel.cmd  -  temporary Cloudflare quick tunnel for the game
REM
REM  Publishes this machine's local server (http://localhost:8731) on a
REM  random https://<name>.trycloudflare.com address that anyone can open.
REM
REM  Temporary by design: no Windows service, no scheduled task, no autostart.
REM  One start, one stop. Shut it down with stop-tunnel.cmd.
REM
REM  The only download source used here is the official GitHub release asset
REM  for windows-amd64:
REM    https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
REM ==========================================================================

cd /d "%~dp0"

REM Windows tools are addressed by full path on purpose. If this script is
REM launched from a shell that puts a unix toolset first on PATH (Git Bash,
REM MSYS, cygwin), a bare "find" resolves to GNU find and dies on "/i",
REM which made the script believe the tunnel had exited. Full paths are
REM immune to that, and cost nothing when started from Explorer.
set "SYS=%SystemRoot%\System32"
set "PS=%SYS%\WindowsPowerShell\v1.0\powershell.exe"
set "CURL=%SYS%\curl.exe"
if not exist "%CURL%" set "CURL=curl"

set "EXE=%~dp0cloudflared.exe"
set "LOG=%~dp0tunnel.log"
set "URLFILE=%~dp0tunnel-url.txt"
set "PIDFILE=%~dp0tunnel.pid"
set "LOCAL=http://localhost:8731"
set "DL=https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"

echo.
echo  ==========================================================
echo   MARVEL ROGUE  -  cloudflared quick tunnel
echo  ==========================================================
echo.

REM ---------------------------------------------------------------- 1. binary
if exist "%EXE%" goto :have_exe

echo  [1/3] cloudflared.exe not found, downloading (about 55 MB)...
echo        %DL%
"%CURL%" -L --fail --retry 3 -o "%EXE%" "%DL%"
if errorlevel 1 goto :dl_failed
if not exist "%EXE%" goto :dl_failed
echo        ok.
goto :exe_ready

:dl_failed
echo.
echo  [ERROR] download failed. No local copy was created.
echo          Check the network, then either re-run this script or fetch
echo          the file by hand from the URL above into:
echo          %EXE%
echo.
pause
exit /b 1

:have_exe
echo  [1/3] using existing cloudflared.exe

:exe_ready

REM ------------------------------------------- 2. refuse to start a second one
if not exist "%PIDFILE%" goto :port_check

set "OLDPID="
for /f "usebackq tokens=*" %%P in ("%PIDFILE%") do set "OLDPID=%%P"
if not defined OLDPID goto :stale_pid

"%SYS%\tasklist.exe" /FI "PID eq !OLDPID!" 2>nul | "%SYS%\find.exe" /i "cloudflared.exe" >nul
if not errorlevel 1 goto :already_running
goto :stale_pid

:already_running
echo.
echo  [ERROR] a tunnel started by this script is already running.
echo          pid: !OLDPID!
echo          run stop-tunnel.cmd first, then start again.
echo.
pause
exit /b 1

:stale_pid
del /q "%PIDFILE%" >nul 2>&1

:port_check
echo  [2/3] checking port 8731 ...
"%SYS%\netstat.exe" -ano | "%SYS%\findstr.exe" ":8731" >nul 2>&1
if not errorlevel 1 goto :start_it
echo        [WARN] nothing is listening on port 8731 yet.
echo               start the game server first  ^(npm start^), otherwise
echo               visitors will get a 502 through the tunnel.
echo.

:start_it
REM ------------------------------------------------------------------ 3. run
if exist "%LOG%" del /q "%LOG%" >nul 2>&1
if exist "%URLFILE%" del /q "%URLFILE%" >nul 2>&1

echo  [3/3] starting cloudflared ...
REM launch in its own minimized console. Start-Process is NOT used on purpose:
REM with a VPN running, the environment can hold both HTTPS_PROXY and https_proxy,
REM and .NET's Start-Process then dies on the duplicate key before the exe starts.
start "cloudflared 8731" /min cmd /c ""%EXE%" tunnel --url %LOCAL% --no-autoupdate > "%LOG%" 2>&1"

REM take the pid from the process table - PowerShell's own echo proved unreliable
REM (an empty echo left an unregistered orphan cloudflared behind)
set "PID="
set /a PT=0

:get_pid
set /a PT+=1
if %PT% GTR 20 goto :no_start
REM unquoted for the same reason as %PS% further down: inside backticks a
REM leading quote makes cmd /c strip the outer quote pair of the line.
for /f "usebackq tokens=2 delims=," %%P in (`%SYS%\tasklist.exe /FI "IMAGENAME eq cloudflared.exe" /FO CSV /NH`) do (
  if not defined PID set "PID=%%~P"
)
if defined PID goto :got_pid
"%SYS%\ping.exe" -n 1 127.0.0.1 >nul
goto :get_pid

:got_pid
<nul set /p "=%PID%">"%PIDFILE%"

REM ------------------------------------------------- 3b. wait for the address
REM A cold start of the 55 MB exe (unsigned, antivirus scans it) can take 25 s
REM before it writes anything, so the budget here is about two minutes.
REM
REM The address is pulled with PowerShell instead of cmd's own for /f: reading
REM the live log with for /f kept reporting "file not found" while the child
REM process still held it open, and the wait timed out with the url sitting in
REM the file. PowerShell reads it every time, and returns nothing quietly while
REM the file does not exist yet.
set "PSGET=$m=[regex]::Match([string](Get-Content -LiteralPath '%LOG%' -Raw -ErrorAction SilentlyContinue),'https://[a-z0-9-]+\.trycloudflare\.com'); if($m.Success){$m.Value}"
set "URL="
set /a TRY=0

:wait
set /a TRY+=1
if %TRY% GTR 60 goto :timeout

REM %PS% is left unquoted here on purpose: inside for /f backticks the command
REM is handed to cmd /c, and a leading quote there makes cmd strip the outer
REM pair of the whole line. The path is under %SystemRoot% and has no spaces.
for /f "usebackq delims=" %%U in (`%PS% -NoProfile -Command "!PSGET!" 2^>nul`) do set "URL=%%U"
if defined URL goto :got_url

REM no point in waiting out the clock if the process is already gone
"%SYS%\tasklist.exe" /FI "PID eq %PID%" 2>nul | "%SYS%\find.exe" /i "cloudflared.exe" >nul
if errorlevel 1 goto :died

if %TRY%==15 echo        still waiting for the address ...
if %TRY%==40 echo        still waiting ^(slow uplink or antivirus scan^) ...
"%SYS%\ping.exe" -n 2 127.0.0.1 >nul
goto :wait

:got_url
> "%URLFILE%" echo %URL%

echo.
echo  ==========================================================
echo   PUBLIC URL
echo   %URL%
echo  ==========================================================
echo.
echo   local    : %LOCAL%
echo   pid      : %PID%
echo   log      : %LOG%
echo   url file : %URLFILE%
echo.
echo   Give the https address to whoever needs to join.
echo   It is random, it is public, and it dies with this process.
echo.
echo   To close the tunnel:  stop-tunnel.cmd
echo.
echo   The tunnel lives in its own minimized window titled "cloudflared 8731".
echo   Closing this window does not stop it. Use stop-tunnel.cmd for that.
echo.
pause
endlocal
exit /b 0

REM ------------------------------------------------------------- exit paths
:died
echo.
echo  [ERROR] cloudflared exited before it published an address.
echo          last log lines:
echo  ----------------------------------------------------------
"%PS%" -NoProfile -Command "Get-Content -LiteralPath '%LOG%' -Tail 20 -ErrorAction SilentlyContinue"
echo  ----------------------------------------------------------
del /q "%PIDFILE%" >nul 2>&1
echo.
pause
exit /b 1

:timeout
echo.
echo  [ERROR] no public url appeared within the wait window. last log lines:
echo  ----------------------------------------------------------
"%PS%" -NoProfile -Command "Get-Content -LiteralPath '%LOG%' -Tail 20 -ErrorAction SilentlyContinue"
echo  ----------------------------------------------------------
if defined PID "%SYS%\taskkill.exe" /PID %PID% /T /F >nul 2>&1
del /q "%PIDFILE%" >nul 2>&1
echo  process stopped. see %LOG%
echo.
pause
exit /b 1

:no_start
echo.
echo  [ERROR] cloudflared.exe did not start.
echo          Try running it by hand to see the error:
echo          "%EXE%" tunnel --url %LOCAL%
echo          If one is running anyway, close it with:  stop-tunnel.cmd
echo.
pause
exit /b 1
