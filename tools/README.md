# tools\ 一键启停

**起**：双击 `start-game.cmd` —— 起 server + cpolar，抓公网地址写 `public-url.txt`，然后守着（掉线自动重拉、新地址也写进去）。Ctrl+C 或关窗口即停。
**停**：`stop-game.cmd`。只按 `game.pid` 里的两个 PID 停，你手动起的 node / cpolar 不动。
**守**：`watch-game.cmd`（或 `watchdog.ps1 -Action watch`）—— 只守不重起；`start-game.cmd` 已经是「起 + 守」。
**地址**：`public-url.txt`；游戏里暂停菜单也显示当前地址，点一下复制。
**查**：`watchdog.ps1 -Action status` 看两个进程活没活、端口占没占。
**日志**：`logs\server-日期.log`、`logs\tunnel-日期.log`，留 7 天。地址没出来看 tunnel 日志；朋友连不上看 server 日志。

## 联机玩法（v0.6.2）

- **房主制**：第一个进房的人是房主（👑），击杀进度跟着房主走；房主走了由等级最高的人接任。
- **下一关投票**：一关打完，房间里每个人都要点「进入下一关」才出发。
- **断线接回**：断线顶上横幅自动重连，10 分钟内回来还是原来那个角色、进度不掉。
- **记录榜**：纯本地存浏览器（最高关卡 / 本局用时 / 总击杀 / 单局最长），暂停菜单和开局页可见，不发服务器。
