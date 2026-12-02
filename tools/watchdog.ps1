# watchdog.ps1 - MARVEL ROGUE: start / stop / watch the game server + cpolar tunnel
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File watchdog.ps1 -Action start
#   ... -Action stop | status | watch
#
# Rules this file obeys on purpose:
#   * no Windows service, no scheduled task, no Run-key autostart, ever
#   * no UAC, no admin, no window popping up (children run hidden)
#   * processes are stopped by the PID recorded in game.pid, never by image name
#   * nothing keeps running by itself: if this script is not running, it is dead
#
# ASCII only: Windows PowerShell 5.1 mis-reads BOM-less UTF-8, so keep it plain.

param(
  [ValidateSet('start', 'stop', 'status', 'watch')]
  [string]$Action = 'start',
  [int]$Port = 0,
  [int]$Interval = 5,
  [string]$Region = 'cn'
)

$ErrorActionPreference = 'Stop'

$Tools = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $Tools
$LogDir = Join-Path $Tools 'logs'
$StateFile = Join-Path $Tools 'game.pid'
$UrlFile = Join-Path $Tools 'public-url.txt'
$CpolarExe = Join-Path $Tools 'cpolar\app\cpolar.exe'
$CpolarHome = Join-Path $Tools 'cpolar\home'
# -region=cn keeps the tunnel on a mainland node (cpolard.r6.cpolar.cn, ~50ms)
# instead of the default US/HK relay (cpolard.r11.cpolar.top, ~120ms). Works on
# the free plan; pass -Region to A/B another node.
$NodeFixed = 'C:\Users\ysTsl\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'

if ($Port -le 0) {
  if ($env:PORT) { $Port = [int]$env:PORT } else { $Port = 8731 }
}
$PortExplicit = $PSBoundParameters.ContainsKey('Port')
$Tag = Get-Date -Format 'yyyyMMdd'
# cpolar hands out random free hostnames. Seen in the wild: <id>.r11.cpolar.top
# (this build reports .top, older ones used .cn), the log line carries http://.
$UrlRe = 'https?://[a-z0-9-]+(\.[a-z0-9-]+)*\.cpolar\.[a-z]{2,}'

# ------------------------------------------------------------------ helpers
function Normalize-ProxyEnv {
  # Windows happily lets one process hold both HTTPS_PROXY and https_proxy.
  # PowerShell's Start-Process builds a case-insensitive dictionary out of the
  # environment whenever it has to redirect output, hits the duplicate key and
  # throws before the child ever starts ("dictionary already contains key").
  # Collapse each proxy name to a single entry, keeping the value.
  foreach ($n in @('http_proxy', 'https_proxy', 'all_proxy', 'no_proxy')) {
    $v = [Environment]::GetEnvironmentVariable($n)
    if ($null -eq $v) { continue }
    for ($i = 0; $i -lt 3; $i++) {
      Remove-Item -LiteralPath "Env:$n" -ErrorAction SilentlyContinue
    }
    [Environment]::SetEnvironmentVariable($n.ToUpperInvariant(), $v, 'Process')
  }
}

function Get-NodeExe {
  if (Test-Path $NodeFixed) { return $NodeFixed }
  $c = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  throw 'node.exe not found'
}

function Get-Log($kind) { Join-Path $LogDir ("{0}-{1}.log" -f $kind, $Tag) }

function Clear-OldLogs {
  if (-not (Test-Path $LogDir)) { return }
  $cut = (Get-Date).AddDays(-7)
  Get-ChildItem -LiteralPath $LogDir -Filter '*.log' -File -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -lt $cut } |
    Remove-Item -Force -ErrorAction SilentlyContinue
}

function Test-Alive($procId) {
  if (-not $procId -or $procId -le 0) { return $false }
  $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
  return [bool]$p
}

function Wait-Port([int]$timeoutSec, [int]$procId = 0) {
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $deadline) {
    $c = New-Object System.Net.Sockets.TcpClient
    try {
      $c.Connect('127.0.0.1', $Port)
      $c.Close()
      return 'up'
    } catch {
      $c.Dispose()
    }
    # do not sit out the whole timeout when the child is already dead
    if ($procId -gt 0 -and -not (Test-Alive $procId)) { return 'died' }
    Start-Sleep -Milliseconds 300
  }
  return 'timeout'
}

function Test-PortBusy {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $c.Connect('127.0.0.1', $Port); $c.Close(); return $true } catch { $c.Dispose(); return $false }
}

function Start-Server {
  if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
  $out = Get-Log 'server'
  $err = Get-Log 'server-err'
  # server.mjs reads the port from the PORT env var, not from argv
  $env:PORT = [string]$Port
  $exe = Get-NodeExe
  try {
    $p = Start-Process -FilePath $exe -ArgumentList 'server.mjs' `
      -WorkingDirectory $Root -WindowStyle Hidden `
      -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
  } catch {
    Write-Host '  [WARN] output redirection is unavailable here, server starts without a log'
    Write-Host ("         " + $_.Exception.Message)
    $p = Start-Process -FilePath $exe -ArgumentList 'server.mjs' `
      -WorkingDirectory $Root -WindowStyle Hidden -PassThru
  }
  return $p.Id
}

function Start-Tunnel {
  if (-not (Test-Path $CpolarExe)) { throw "cpolar.exe missing: $CpolarExe" }
  if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
  $out = Get-Log 'tunnel'
  $err = Get-Log 'tunnel-err'
  # cpolar keeps its authtoken under %USERPROFILE%\.cpolar - point it at the local copy
  $env:USERPROFILE = $CpolarHome
  try {
    $p = Start-Process -FilePath $CpolarExe -ArgumentList "http $Port -region=$Region -log=stdout" `
      -WorkingDirectory $CpolarHome -WindowStyle Hidden `
      -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
  } catch {
    Write-Host '  [WARN] output redirection is unavailable here, tunnel starts without a log'
    Write-Host ("         " + $_.Exception.Message)
    $p = Start-Process -FilePath $CpolarExe -ArgumentList "http $Port -region=$Region -log=stdout" `
      -WorkingDirectory $CpolarHome -WindowStyle Hidden -PassThru
  }
  return $p.Id
}

function Wait-Url([int]$timeoutSec) {
  $log = Get-Log 'tunnel'
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (Test-Path $log) {
      # Get-Content -Raw yields $null for an empty file, and in PS 5.1
      # [regex]::Match([string]$null, ...) still throws - cast into a variable first
      $raw = Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue
      $text = [string]$raw
      if ($text.Length -gt 0) {
        $m = [regex]::Match($text, $UrlRe)
        if ($m.Success) { return $m.Value }
      }
    }
    Start-Sleep -Milliseconds 500
  }
  return $null
}

function Save-Url($url) {
  if ($url) { Set-Content -LiteralPath $UrlFile -Value $url -Encoding ASCII }
}

function Read-State {
  $s = @{ server = 0; tunnel = 0; port = 0 }
  if (Test-Path $StateFile) {
    foreach ($line in Get-Content -LiteralPath $StateFile -ErrorAction SilentlyContinue) {
      $parts = ($line.Trim() -split '\s+')
      if ($parts.Count -ge 2 -and $s.ContainsKey($parts[0])) { $s[$parts[0]] = [int]$parts[1] }
    }
  }
  return $s
}

function Write-State($s) {
  @("server $($s.server)", "tunnel $($s.tunnel)", "port $($s.port)") |
    Set-Content -LiteralPath $StateFile -Encoding ASCII
}

# stop/status/watch act on the port the stack was actually started on, so a
# test instance on 8741 is not reported against an unrelated server on 8731.
function Adopt-Recorded-Port($state) {
  if (-not $PortExplicit -and $state.port -gt 0) { return [int]$state.port }
  return $Port
}

function Show-Head($text) {
  Write-Host ''
  Write-Host '  ============================================================'
  Write-Host "   MARVEL ROGUE  -  $text"
  Write-Host '  ============================================================'
  Write-Host ''
}

# ------------------------------------------------------------------ actions
function Do-Start {
  Show-Head 'start'

  $state = Read-State
  $aliveS = Test-Alive $state.server
  $aliveT = Test-Alive $state.tunnel

  if ($aliveS -and $aliveT) {
    Write-Host "  already running: server pid $($state.server), tunnel pid $($state.tunnel)"
    if (Test-Path $UrlFile) { Write-Host ("  url: " + (Get-Content -LiteralPath $UrlFile -Raw).Trim()) }
    Write-Host '  nothing to do (run stop-game.cmd first if you want a fresh one)'
    return 0
  }
  if ($aliveS -xor $aliveT) {
    Write-Host '  half a stack is running; cleaning that up before starting again'
    if ($aliveS) { Stop-Process -Id $state.server -Force -ErrorAction SilentlyContinue }
    if ($aliveT) { Stop-Process -Id $state.tunnel -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 600
  }

  Clear-OldLogs

  if (Test-PortBusy) {
    Write-Host "  [STOP] port $Port is already in use by another process."
    Write-Host '         probably a server you started by hand. close it first,'
    Write-Host '         or run:  set PORT=8741 ^&^& start-game.cmd'
    return 1
  }

  Write-Host "  [1/3] server: node server.mjs   (port $Port)"
  $sid = Start-Server
  $r = Wait-Port 25 $sid
  if ($r -ne 'up') {
    if ($r -eq 'died') {
      Write-Host '  [FAIL] server process exited right away - port taken, or a syntax error'
    } else {
      Write-Host "  [FAIL] server did not open port $Port within 25s"
    }
    Write-Host ("         out log: " + (Get-Log 'server'))
    Write-Host ("         err log: " + (Get-Log 'server-err'))
    if (Test-Alive $sid) { Stop-Process -Id $sid -Force -ErrorAction SilentlyContinue }
    return 1
  }
  Write-Host "        ok, pid $sid"

  Write-Host "  [2/3] tunnel: cpolar http $Port"
  $tid = 0
  $url = $null
  try {
    $tid = Start-Tunnel
    Write-Host "        pid $tid"
    Write-Host '  [3/3] waiting for the public address (cpolar takes 20-40s) ...'
    $url = Wait-Url 70
  } catch {
    # a half-started stack is worse than none: take the server down again
    Write-Host '  [FAIL] tunnel could not be started:'
    Write-Host ("         " + $_.Exception.Message)
    if ($sid) { Stop-Process -Id $sid -Force -ErrorAction SilentlyContinue }
    if ($tid) { Stop-Process -Id $tid -Force -ErrorAction SilentlyContinue }
    Write-Host '         server stopped again, nothing is left running'
    return 1
  }
  if (-not $url) {
    Write-Host '  [WARN] no public url yet. tunnel may still be connecting.'
    Write-Host ("         log: " + (Get-Log 'tunnel'))
  }

  $state.server = $sid
  $state.tunnel = $tid
  $state.port = $Port
  Write-State $state
  Save-Url $url

  Write-Host ''
  if ($url) {
    Write-Host '   ==================== PUBLIC URL ===================='
    Write-Host ("   " + $url)
    Write-Host '   ===================================================='
  } else {
    Write-Host '   (no url yet - see tools\logs\tunnel-*.log)'
  }
  Write-Host ''
  Write-Host ("   server pid : $sid")
  Write-Host ("   tunnel pid : $tid")
  Write-Host ("   url file   : $UrlFile")
  Write-Host ''
  Write-Host '   stop with : stop-game.cmd'
  Write-Host '   keep alive: powershell -ExecutionPolicy Bypass -File tools\watchdog.ps1 -Action watch'
  Write-Host ''
  return 0
}

function Do-Stop {
  Show-Head 'stop'
  $state = Read-State
  $Port = Adopt-Recorded-Port $state
  if (-not (Test-Path $StateFile)) {
    Write-Host '  no game.pid - nothing started by these scripts is recorded.'
    Write-Host '  (a node/cpolar you started by hand is left alone on purpose)'
    return 0
  }

  foreach ($name in @('tunnel', 'server')) {
    $id = $state[$name]
    if ($id -le 0) { continue }
    if (Test-Alive $id) {
      Write-Host ("  stopping {0} pid {1} ..." -f $name, $id)
      Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 400
      if (Test-Alive $id) {
        Write-Host ("  [WARN] pid {0} is still alive, try taskkill /PID {0} /T /F" -f $id)
      } else {
        Write-Host '         gone'
      }
    } else {
      Write-Host ("  {0} pid {1} was not running" -f $name, $id)
    }
  }

  Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $UrlFile -Force -ErrorAction SilentlyContinue
  if (-not (Test-PortBusy)) {
    Write-Host "  port $Port is free now"
  } else {
    Write-Host "  [WARN] port $Port is still taken by something else"
  }
  Write-Host '  logs kept in tools\logs (7 days)'
  Write-Host '  note: if watch-game.cmd is still open it will start them again - close it first'
  return 0
}

function Do-Status {
  $state = Read-State
  $Port = Adopt-Recorded-Port $state
  $url = if (Test-Path $UrlFile) { (Get-Content -LiteralPath $UrlFile -Raw).Trim() } else { '(none)' }
  Write-Host ("  server : pid {0}  {1}" -f $state.server, $(if (Test-Alive $state.server) { 'alive' } else { 'dead' }))
  Write-Host ("  tunnel : pid {0}  {1}" -f $state.tunnel, $(if (Test-Alive $state.tunnel) { 'alive' } else { 'dead' }))
  Write-Host ("  port   : {0}  {1}" -f $Port, $(if (Test-PortBusy) { 'listening' } else { 'free' }))
  Write-Host ("  url    : {0}" -f $url)
  return 0
}

function Do-Watch {
  Show-Head 'watch (Ctrl+C to stop)'
  $Port = Adopt-Recorded-Port (Read-State)
  Write-Host "  checking every $Interval s on port $Port; this script registers nothing and"
  Write-Host '  stops keeping things alive the moment you close it.'
  Write-Host ''

  while ($true) {
    $state = Read-State
    $aliveS = Test-Alive $state.server
    $aliveT = Test-Alive $state.tunnel
    $stamp = Get-Date -Format 'HH:mm:ss'

    if (-not $aliveS) {
      if (Test-PortBusy) {
        Write-Host "  [$stamp] server pid $($state.server) is gone but port $Port is taken - leaving it alone"
      } else {
        Write-Host "  [$stamp] server is down - restarting"
        $state.server = Start-Server
        if ((Wait-Port 25 $state.server) -eq 'up') {
          Write-Host "  [$stamp]   server back, pid $($state.server)"
        } else {
          Write-Host "  [$stamp]   [WARN] server still not listening"
        }
        $state.port = $Port
        Write-State $state
      }
    }

    if (-not $aliveT) {
      Write-Host "  [$stamp] tunnel is down - restarting (the public url will change)"
      $state.tunnel = Start-Tunnel
      $state.port = $Port
      Write-State $state
      $url = Wait-Url 70
      if ($url) {
        Save-Url $url
        Write-Host "  [$stamp]   new url: $url"
      } else {
        Write-Host "  [$stamp]   [WARN] no url yet, see tools\logs\tunnel-*.log"
      }
    }

    Clear-OldLogs
    Start-Sleep -Seconds $Interval
  }
}

# Start-Process only trips over the duplicated proxy vars when it redirects, but
# doing it once up front keeps every later launch on the same footing.
Normalize-ProxyEnv

switch ($Action) {
  'start' { exit (Do-Start) }
  'stop' { exit (Do-Stop) }
  'status' { exit (Do-Status) }
  'watch' { Do-Watch }
}
