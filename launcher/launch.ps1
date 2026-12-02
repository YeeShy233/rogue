# 漫威肉鸽 启动器：服务器没在跑就先拉起来，然后打开浏览器
$ErrorActionPreference = 'SilentlyContinue'
$port = 8731
$node = "C:\Users\ysTsl\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"

# launcher 目录的上一层就是游戏目录
$here = $PSScriptRoot
$dir = Split-Path -Parent $here

function Test-Port {
  param([int]$p)
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    $c.Connect('127.0.0.1', $p)
    $c.Close()
    return $true
  } catch { return $false }
}

$up = Test-Port $port

if (-not $up) {
  Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory $dir -WindowStyle Hidden
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    if (Test-Port $port) { $up = $true; break }
  }
}

Start-Process "http://127.0.0.1:$port"

if (-not $up) {
  # 起不来就在旁边写个说明，不弹窗卡住
  $note = Join-Path $here "启动失败.txt"
  @(
    "服务器没起来（端口 $port 连不上）。",
    "",
    "可能原因：端口被别的程序占用，或者 node 不在原来的位置。",
    "",
    "手动跑一次看看报错：",
    "cd `"$dir`"",
    "`"$node`" server.mjs"
  ) | Set-Content -Path $note -Encoding UTF8
  Start-Process notepad.exe $note
}
