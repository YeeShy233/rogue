# cpolar 瀹堝锛氭柇浜嗚嚜鍔ㄩ噸寮€锛屽苟鎶婃柊鍦板潃鍐欒繘 public-url.txt
$ErrorActionPreference = 'Continue'
$root = 'D:\DeepSeek Harness\WORKPLACE\1\game\rogue'
$exe  = Join-Path $root 'tools\cpolar\app\cpolar.exe'
$env:USERPROFILE = Join-Path $root 'tools\cpolar\home'
$env:HOME = $env:USERPROFILE
$urlFile = Join-Path $root 'tools\public-url.txt'
$logDir = Join-Path $root 'tools\logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$live = Join-Path $logDir 'cpolar-live.log'

while ($true) {
  $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $live "[$stamp] start cpolar"
  & $exe http 8731 -log=stdout -log-level=INFO 2>&1 | ForEach-Object {
    $line = [string]$_
    if ($line -match 'Tunnel established at (https://[A-Za-z0-9\.\-]+)') {
      $u = $Matches[1]
      Set-Content -Path $urlFile -Value $u -Encoding ASCII
      Add-Content $live "[$stamp] URL $u"
      Write-Output "URL $u"
    }
  }
  $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $live "[$stamp] cpolar exited, restart in 3s"
  Write-Output "[$stamp] cpolar exited, restart in 3s"
  Start-Sleep -Seconds 3
}

