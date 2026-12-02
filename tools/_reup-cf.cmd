@echo off
taskkill /IM cpolar.exe /T /F >nul 2>&1
taskkill /IM cloudflared.exe /T /F >nul 2>&1
start "cloudflared 8731" /min cmd /c ""D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cloudflared.exe" tunnel --url http://localhost:8731 --no-autoupdate > "D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\logs\cf-8731.log" 2>&1"
echo started
