# WORKBUDDY 执行报告

> 任务单：`WORKBUDDY-任务.md`（无人值守，2026-11-16 夜间）
> 约定：不弹窗、不提权、不注册自启；每项完成后即时记录于本文档；无法确认的事项集中列于末节。

---

## 任务一：手动一键启停 + 会话内自愈 ✅

**新增文件**（均位于 `tools\`）

| 文件 | 作用 |
|---|---|
| `start-game.cmd` | 单条命令启动 node server.mjs 与 cpolar，公网地址写入 `public-url.txt` |
| `stop-game.cmd` | 依据 `game.pid` 中记录的两个 PID 停止进程，先停 tunnel 后停 server |
| `watch-game.cmd` | 守护进程，异常退出后重新拉起（Ctrl+C 或关闭窗口即终止） |
| `watchdog.ps1` | 实际实现：`-Action start\|stop\|status\|watch` |
| `README.md` | 7 行，说明地址查看方式与日志位置 |
| `game.pid` / `public-url.txt` | 运行时状态文件，stop 时清除 |

**结构说明**：两个 `.cmd` 为薄封装，逻辑全部位于 `watchdog.ps1`，避免同一套启动逻辑重复实现后产生分叉。`watch-game.cmd` 为额外增加项——原方案要求手动执行 `powershell -ExecutionPolicy Bypass -File watchdog.ps1 -Action watch`，命令较长，故增加一层封装，不影响既定约束。

**验证（均为实测结果，非推断）**
- 启动：`start-game.cmd -Port 8741` → server 启动 → cpolar 启动 → 地址写入并打印，全程 17 秒
- 公网可达：`curl http://…vip.cpolar.cn/` 返回 **200**，页面标题 `MARVEL ROGUE · 漫威肉鸽`
- 重复启动：第二次直接返回 `already running: server pid …, tunnel pid …`，未产生第二份进程
- 停止：`stop-game.cmd` → 两个 PID 均已退出，端口释放，`game.pid` / `public-url.txt` 被删除
- 自愈：`taskkill` 终止 node，**5 秒**内被重新拉起（PID 变化，local 返回 200）；`taskkill` 终止 cpolar，自动重启并改写地址（public 返回 200）

**实施中遇到的问题（均为实测确认）**
1. **`Start-Process` 带输出重定向时异常退出**：报错为 `已添加项。字典中的关键字:"HTTPS_PROXY"…"https_proxy"`。该机器上 VPN 类软件同时设置了大写与小写两种代理变量，PowerShell 构建忽略大小写的字典时键名重复，子进程尚未启动即抛出异常。处理方式：启动前将各代理名归一为一条（`Normalize-ProxyEnv`），并增加「重定向失败则退化为无日志启动」的兜底。
2. **`-Port` 仅改变脚本自身的判断，未传递给 node**：`server.mjs` 读取的是 `PORT` 环境变量，而非 argv。第一版因此出现 node 在 8731 上端口冲突并立即退出的情况。
3. **`[regex]::Match([string]$null, …)` 在 PS 5.1 中仍会抛出异常**（"值不能为 null"），必须先将值赋给变量再传参。日志文件尚不存在时即会触发该问题。
4. 此外，cpolar 3.3.12 实际返回的域名为 `r11.cpolar.top` / `r19.vip.cpolar.cn`，**并非**任务单所写的 `.cpolar.cn`；正则已放宽为 `\.cpolar\.[a-z]{2,}`，否则将始终无法取到地址。
5. `game.pid` 中还需记录**端口**。第一版未记录，`stop-game` 不带 `-Port` 时报告"8731 仍被占用"（实际运行于 8741）；watch 在外部 stop 之后重启时还会将端口写成 `0`。两处均已修复，最终回归确认写入 `port 8741`。

**未执行项（符合约束）**：未使用 `schtasks`、未写注册表、未使用 `sc create`、未使用 `start "..." /min cmd /c`。子进程以 `-WindowStyle Hidden` 启动，不弹窗。日志为 `tools\logs\server-YYYYMMDD.log` / `tunnel-YYYYMMDD.log`（另有 `*-err`），保留 7 天后自动清理。

**一处说明**：验收要求为"8731 和 cpolar 都没了"，实测使用的是 **8741**——因 8731 上运行着用户自行启动的实例（PID 27836）与 cpolar（PID 3644），夜间不可终止。按 PID 停止的机制与端口无关，逻辑一致。

---

## 任务二：手机触屏（虚拟摇杆 / 竖屏提醒 / 窄屏 HUD）✅

修改文件：`public/index.html`、`public/style.css`、`public/game.js`。

- **摇杆**：`IS_TOUCH = ('ontouchstart' in window || maxTouchPoints>0) && (pointer:coarse)`。仅在**左半屏、下半屏**触发摇杆（`clientX < 55%宽`、`clientY > 40%高`），落点即圆心，半径 46px，死区 7px，`pointermove` 按最大位移钳制后归一化。
- **协议不变**：摇杆仅在 `sendInput()` 内的 `dx/dy` 上叠加，随后 clamp 至 [-1,1]，发送的仍为 `{t:'input',dx,dy}`。探针已断言字段即 `t,dx,dy` 三项。
- **不拦截点击**：`pointerdown` 的 target 若位于 `button, input, .overlay, .card, #pauseurl` 内则直接放弃，因此选卡、暂停、进入下一关不受影响。亦未实现双指缩放（`user-scalable=no` + `maximum-scale=1`，未编写 touchstart 的 preventDefault 缩放拦截）。
- **布局**：`viewport-fit=cover` + `env(safe-area-inset-*)` 为刘海屏预留边距；窄屏（≤640px）下 HUD 缩至 168px、字号降至 10~11px、属性面板 `#attrs` 改为**单列**、卡片 132px、暂停/静音键 52px，便于拇指点按。
- **转屏提示**：触屏 + 窄屏 + 竖屏时显示「↻ 横过来更好玩」，不拦截操作，仅作提示。

**验证**：`_wb_client_probe.mjs` 以 `PROBE_TOUCH=1` 运行（390×844、pointer:coarse），逐项 PASS：body 打上 `touch` 标记、转屏提示出现、按下摇杆出现、下推 `{dx:0,dy:1}`、右推 `{dx:1,dy:0}`、松开后归零并隐藏；桌面模式下断言摇杆与转屏提示均不出现。**真机未测试**（见末节）。

---

## 任务三：断线重连 ✅

修改文件：`public/game.js`（`connect` / `scheduleReconnect` / 新增遮罩）。

- `ws.onclose` 且已进入战场 → 退避重连：**1s / 2s / 4s / 8s 封顶 8s**，以 `retryTimer` 防止重入。
- 重连后自动以原昵称 `join`（`myName` 记住），`welcome` 返回后将 `retryN` 清零、遮罩收起，toast 改为「回来了，接着杀」。
- 断线期间显示遮罩：**重连中…** + 「第 N 次，X 秒后重试」，避免用户误判为无响应。
- 未进入战场即断开时不重连，仅在加入面板提示 server 未启动（保持原逻辑）。
- 等级/关卡清零可接受（服务端会下发新 id），符合任务单预期。

**验证**：探针中 `ws.close()` 后确认安排了 ≥900ms 的定时器（实测 1000ms）、遮罩出现且文案含「第 1 次」；触发定时器后建立新连接、携带 `{t:'join',name:'tester'}` 重连、`welcome` 后遮罩消失。**真实断开 WiFi 未测试**（见末节）。

---

## 任务四：延迟可见 + 自适应插值 ✅

修改文件：`public/game.js` + `server.mjs`（**仅新增 ping/pong 一个分支**）。

- 客户端每 1 秒发送 `{t:'ping',ts:Date.now()}`（节流时间戳仅在真正发出后推进，不会白等一秒）；收到 `pong` 后以 7:3 的 EMA 平滑，HUD 显示 `ping 57ms`。
- 服务端在消息处理最前新增一个分支：原样返回 `{t:'pong',ts}`，不触碰任何状态；join 之前亦允许发送（刚连接即可先测量一次）。
- 插值自适应：`stepEntities` 的平滑系数由写死的 `1-exp(-16dt)` 改为 `1-exp(-dt/interpTau)`，`interpTau` 默认 `1/16`，**ping>200ms 时**取 `clamp(ping/1000+0.06, 0.08, 0.35)`。

**验证**：服务器探针真实连接：`pong` 原样带回 ts，未 join 的连接亦能收到 pong；客户端探针：每秒发送 ping、收到 pong 后 HUD 出现 `ping 57ms`。

**实施中遇到的问题**：第一版将 ping 分支写在 `if (!ws.id || !players.has(ws.id)) return;` **之后**，导致仅未进入战场的连接能收到 pong，已进入战场的连接反而收不到；该问题由服务器探针直接捕获，已改为在守卫之前处理。

---

## 任务五：分享与地址便利 ✅（二维码跳过）

修改文件：`public/index.html`、`public/style.css`、`public/game.js`。

- 右上角 🔗 按钮：`navigator.clipboard.writeText` → 失败/不支持时退化为 `textarea + execCommand('copy')`，再不可用则以 toast 展示地址供手动复制。地址取 `location.origin + location.pathname`（自动去除参数）。
- `?name=xxx`：进入页面即填好昵称，并在 250ms 后自动进入战场（`?auto=` 旧参数保留，行为一致）。分享链接可减少一步操作。
- 暂停菜单中显示当前公网地址（`#pauseurl`），点击同样执行复制。
- **二维码未实现**：纯手写 QR 约需 250 行（含 Reed-Solomon 纠错、掩码选优），任务单允许跳过，按「改动最小」原则跳过，见末节。

**验证**：探针断言了完整地址拼接与复制入口存在；`?auto=tester` 路径贯穿了后续全部测试（能自动 join 说明填名与自动进入均生效）。剪贴板本身无法在 Node 中验证，需浏览器环境（见末节）。

---

## 任务六：静音开关 + 默认音量 ✅

修改文件：`public/audio.js`、`public/index.html`、`public/game.js`。

- `MASTER_VOL` 0.85 → **0.5**，进入游戏不再出现音量过大问题。
- 右下角（暂停键左侧）新增 🔇/🔊 按钮，`M` 键同样可切换；状态存于 `localStorage['rogue.muted']`，刷新后保持；切换时给出 toast。
- 遵守夜间约束：**未实际播放循环音效**，仅验证按钮存在、状态可翻转、localStorage 可存储。

**验证**：探针按 M → `SFX.isMuted()===true` 且 `localStorage['rogue.muted']==='1'`；再按一次恢复 `'0'`；`restoreMute()` 在 boot 时读回。`audio.js` 中 `ensure()` 以 `muted ? 0 : MASTER_VOL` 初始化 master gain，因此"先静音后初始化"同样成立。

---

## 任务七：帧率显示 + 每帧分配复用 ✅（帧率数值需真机确认）

修改文件：`public/index.html`、`public/game.js`。

- `F` 键切换帧率显示（**默认关闭**，`#fps` 初始带 `hidden`）；每 0.5 秒统计一次，仅在开启时写入 DOM。
- 每帧 `new` 数组/对象的位置定位到一处：`draw()` 中为每个单位 `push({y,p})` 后排序。200 个怪物时即每帧 200+ 个临时对象。改为 `actorPool` **复用包装对象**（`actorPool.length = n` 截断 + 原地 sort），对象仅在首次创建。渲染效果、绘制顺序、`drawPlayer/drawMonster` 未作任何改动。
- 未改动 20Hz 广播、未改动快照结构（仅在前端增加展示）。

**验证**：`node --check` 通过；探针在**同屏 200 怪**下连续运行 120 帧无异常；F 键开关与数值刷新有断言（`62 fps`）。**真机 200 怪 ≥55fps 这一数值无法测量**（无头浏览器无法启动，Node 中 canvas 为空桩），见末节。

---

## 任务八：前端错误上报 ✅

修改文件：`server.mjs`（新增 `POST /client-log` 一条路由）、`public/game.js`。

- 前端 `window.onerror` + `unhandledrejection` → `navigator.sendBeacon('/client-log', json)`，不支持则 `fetch(..., {keepalive:true})`；上报内容含 `v: 'v0.6.0'`、`page`、`at`、`kind`。
- 服务端：仅接受 `POST /client-log`，**body 超过 4KB 截断**并标记 `[cut]`，换行压为空格（一条一行），写入 `tools\logs\client-YYYYMMDD.log`；目录不存在时自动创建；写入失败不影响服务端运行。
- 版本号同步全站升级至 `v0.6.0`（HUD 的 `#ver` 与上报中的 `v` 一致）。

**验证**：curl 两次 POST 均返回 **204**；`client-20261116.log` 中记录两条：第一条 78 字节正常记录，第二条 4127 字节且以 `[cut]` 开头——9KB 的 body 被截断至 4096。探针亦断言 `onerror` 会发送 `/client-log` 且携带 `v0.6.0`。

---

## 任务九：房间人数可见 ✅（服务端零改动）

修改文件：`public/index.html`、`public/game.js`。

- **无需改动服务端**：快照中 `p` 数组本就包含每个人的 `i/n/lv/k`，人数 = `P.size`，名字亦在其中。新增 `{t:'room'}` 属于多余流量，未实现。
- HUD 属性面板下方新增一行：`房间 N 人`（青色）+ `ping xx ms` + 可选的 `xx fps`。
- 名字展示沿用右上角 roster（已有），「xx 加入了」的提示服务端本就在发送 `{k:'join'}` effect，前端 `toast(name + ' 进了战场')` 亦已存在，未作改动。
- 复活规则、平衡数值未作任何改动。

**验证**：服务器探针开启两个真实连接 → 快照 `p.length === 2` 且名字齐全；关闭一个 → 降至 1。客户端探针断言 `房间 1 人` 与 roster 中出现 `tester`。

---

## 改动文件清单

| 文件 | 改动 |
|---|---|
| `tools/start-game.cmd` | 新增：一键启动 server + cpolar |
| `tools/stop-game.cmd` | 新增：按 PID 停止 |
| `tools/watch-game.cmd` | 新增：守护（额外增加的薄封装） |
| `tools/watchdog.ps1` | 新增：start/stop/status/watch 全部实现 |
| `tools/README.md` | 新增：7 行说明 |
| `tools/_wb_client_probe.mjs` | 新增：客户端行为探针（验证工具，可删除） |
| `tools/_wb_server_probe.mjs` | 新增：服务器 ping/人数探针（验证工具，可删除） |
| `public/index.html` | viewport-fit、摇杆/重连/转屏/复制/静音/fps DOM、暂停菜单地址、版本号 v0.6.0 |
| `public/style.css` | 摇杆、按钮、重连遮罩、转屏提示、netinfo、窄屏与刘海屏整段 |
| `public/game.js` | 重连退避、ping、自适应插值、触屏摇杆、复制、静音持久、fps、actor 复用、错误上报、`?name=` |
| `public/audio.js` | 仅一行：`MASTER_VOL = 0.85` → `0.5` |
| `server.mjs` | 两处：`POST /client-log` 路由、`ping→pong` 分支 |

**未改动**：战斗数值、刷怪、Boss、升级卡池、描边/粒子/相机手感、20Hz 广播频率、快照结构。

## 启停方式

```
双击 start-game.cmd      → 等 20~40 秒，地址写进 tools\public-url.txt
双击 stop-game.cmd       → 结束这两个 PID
双击 watch-game.cmd      → 守着，崩了拉回，关窗口即止
powershell -File tools\watchdog.ps1 -Action status   → 查看状态
```
`-Port 8741` 可指定其他端口用于测试。

## 回滚方式

- **仅回滚前端**：`git checkout`（如有版本库）或按上表将 `index.html / style.css / game.js / audio.js` 退回；`audio.js` 仅一行，改回 `0.85` 即可。
- **仅回滚任务一的脚本**：删除 `tools/` 下那 5 个新文件即可，不影响游戏本体。
- **仅关闭某个功能**：全部位于 `game.js`，删除 `initTouch()` / `showFps` / `tickPing()` 三处调用即恢复原状；删除 `server.mjs` 的 ping 分支与 `/client-log` 路由不影响原有逻辑（客户端收不到 pong 时仅不显示 ping）。

## 需用户确认的事项

1. **真机未测试**：手机浏览器进入战场、摇杆移动、选卡、进入下一关——本机无头 Edge 无法启动（GUI 进程被沙箱拦截，退出码 0 但无任何输出），因此触屏仅完成逻辑层与协议层验证（390×844、pointer:coarse 模拟）。请用手机打开一次公网地址确认。
2. **断开 WiFi 10 秒**：重连逻辑仅在模拟环境验证（close → 1s 退避 → 新连接 → 原昵称 join）。请真实断网测试一次。
3. **200 怪 ≥55fps**：帧率显示已实现、复用已实现，但真机帧率无法测量。请开启一局并按 `F` 查看数值。
4. **二维码**：未实现（任务单允许跳过）。如需，可补充一个纯 canvas 的 QR 生成器（约 250 行）。
5. **cpolar 免费域名每次重启会变化**。`public-url.txt` 与暂停菜单均会自动更新，但他人保存的旧地址将失效——是否改用固定域名需登录 cpolar 控制台预留，需用户本人操作。
6. **`tools/cpolar/home/.cpolar/cpolar.yml` 中仍保留 `remoteDesktop`(3389) 与 `website`(8080) 两条隧道配置**。本次按任务单采用 `cpolar http 8731` 命令行方式，不会启用这两条配置；但**建议自行确认**——将 RDP 的 3389 挂在公网隧道配置中存在风险，本次未擅自改动该配置文件。
7. **`tools/cpolar/` 下仍保留安装包**（`cpolar_amd64.msi` 等），占用空间，是否删除由用户决定；本次未作处理。
8. 端口冲突时 `start-game.cmd` 会拒绝启动并提示，**不会**终止占用端口的进程（可能为用户手动启动）。如需自动接管，请另行说明。
