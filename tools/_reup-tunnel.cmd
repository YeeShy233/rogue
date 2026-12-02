@echo off
taskkill /IM cpolar.exe /T /F >nul 2>&1
set "USERPROFILE=D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cpolar\home"
start "cpolar 8731" /min cmd /c ""D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cpolar\app\cpolar.exe" http 8731 -log=stdout > "D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\logs\tunnel-8731.log" 2>&1"
echo started
