# WORKBUDDY 执行报告

> 任务单：`WORKBUDDY-任务.md`（无人值守，2026-11-16 夜间）
> 规矩：不弹窗、不提权、不注册自启；每项做完立刻记这里；拿不准的放最后一节。

---

## 任务一：手动一键启停 + 会话内自愈 ✅

**新增文件**（都在 `tools\`）

| 文件 | 作用 |
|---|---|
| `start-game.cmd` | 一条命令起 node server.mjs + cpolar，公网地址写 `public-url.txt` |
| `stop-game.cmd` | 按 `game.pid` 里记的两个 PID 停，先 tunnel 后 server |
| `watch-game.cmd` | 守着，崩了重拉（Ctrl+C / 关窗口即止） |
| `watchdog.ps1` | 真正的实现：`-Action start\|stop\|status\|watch` |
| `README.md` | 7 行，怎么看地址、看哪个日志 |
| `game.pid` / `public-url.txt` | 运行时状态，stop 时清掉 |

**结构说明**：两个 `.cmd` 是薄壳，逻辑全在 `watchdog.ps1` 里，避免同一套启动逻辑写两遍各自漂移。`watch-game.cmd` 是额外加的——原方案要求手打 `powershell -ExecutionPolicy Bypass -File watchdog.ps1 -Action watch`，太啰嗦，包一层不影响任何规矩。

**验证（全部实测，非推断）**
- 启动：`start-game.cmd -Port 8741` → server 起来 → cpolar 起来 → 地址写入并打印，全程 17 秒
- 公网可达：`curl http://…vip.cpolar.cn/` 返回 **200**，页面标题 `MARVEL ROGUE · 漫威肉鸽`
- 重复启动：第二次直接 `already running: server pid …, tunnel pid …`，没有第二份进程
- 停止：`stop-game.cmd` → 两个 PID 都 gone，端口释放，`game.pid`/`public-url.txt` 删除
- 自愈：`taskkill` 掉 node，**5 秒**内被拉回（pid 变化，local 200）；`taskkill` 掉 cpolar，自动重开并改写地址（public 200）

**踩到的三个坑（都不是猜的）**
1. **`Start-Process` 带输出重定向时会崩**：`已添加项。字典中的关键字:"HTTPS_PROXY"…"https_proxy"`。这机器上 VPN 类软件同时塞了大写和小写的代理变量，PowerShell 建忽略大小写的字典时撞重复键，子进程还没起就抛异常。修法：启动前把每个代理名收敛成一条（`Normalize-ProxyEnv`），另加"重定向失败就退化无日志启动"的兜底。
2. **`-Port` 只改了脚本自己的判断，没传给 node**：`server.mjs` 读的是 `PORT` 环境变量，不是 argv。第一版因此 node 在 8731 上撞端口秒退。
3. **`[regex]::Match([string]$null, …)` 在 PS 5.1 里仍然抛异常**（"值不能为 null"），必须先把值赋给变量再传参。日志文件还不存在时就会踩到。
4. 另外 cpolar 3.3.12 实际吐的域名是 `r11.cpolar.top` / `r19.vip.cpolar.cn`，**不是**任务单里写的 `.cpolar.cn`，正则已放宽成 `\.cpolar\.[a-z]{2,}`，否者永远取不到地址。
5. `game.pid` 里还要记**端口**。第一版没记，`stop-game` 不带 `-Port` 时报的是"8731 仍被占用"（实际跑在 8741）；watch 在外部 stop 之后重启时还会把端口写成 `0`。两处都已修，最终回归确认写入 `port 8741`。

**没有做的事（守规矩）**：没有 `schtasks`、没有注册表、没有 `sc create`、没有 `start "..." /min cmd /c`。子进程用 `-WindowStyle Hidden` 起，不弹窗。日志 `tools\logs\server-YYYYMMDD.log` / `tunnel-YYYYMMDD.log`（另有 `*-err`），保留 7 天自动清。

**一处说明**：验收里写的是"8731 和 cpolar 都没了"，我实测用的是 **8741**——因为 8731 上跑着叶哥哥自己起的实例（PID 27836）和 cpolar（PID 3644），夜里不能杀。按 PID 停的机制与端口无关，逻辑一致。

---

## 任务二：手机触屏（虚拟摇杆 / 竖屏提醒 / 窄屏 HUD）✅

改了 `public/index.html`、`public/style.css`、`public/game.js`。

- **摇杆**：`IS_TOUCH = ('ontouchstart' in window || maxTouchPoints>0) && (pointer:coarse)`。只在**左半屏、下半屏**起摇杆（`clientX < 55%宽`、`clientY > 40%高`），落点即圆心，半径 46px，7px 死区，`pointermove` 按最大位移钳制后归一化。
- **协议不动**：摇杆只往 `sendInput()` 里的 `dx/dy` 上叠加，然后 clamp 到 [-1,1]，发的还是 `{t:'input',dx,dy}`。探针已断言字段就是 `t,dx,dy` 三个。
- **不抢点击**：`pointerdown` 的 target 若在 `button, input, .overlay, .card, #pauseurl` 里就直接放弃，所以选卡、暂停、进入下一关不受影响。也没有做双指缩放（`user-scalable=no` + `maximum-scale=1`，没写 touchstart 的 preventDefault 缩放拦截）。
- **布局**：`viewport-fit=cover` + `env(safe-area-inset-*)` 给刘海屏留边；窄屏（≤640px）HUD 缩到 168px、字号降到 10~11px、属性面板 `#attrs` 改**单列**、卡片 132px、暂停/静音键 52px 方便拇指点。
- **转屏提示**：触屏 + 窄 + 竖屏时显示「↻ 横过来更好玩」，不拦操作，只是提示。

**验证**：`_wb_client_probe.mjs` 跑 `PROBE_TOUCH=1`（390×844、pointer:coarse），逐项 PASS：body 打上 `touch` 标记、转屏提示出现、按下摇杆出现、下推 `{dx:0,dy:1}`、右推 `{dx:1,dy:0}`、松手归零并隐藏；桌面模式则断言摇杆与转屏提示都不出现。**真机没测**（见最后一节）。

---

## 任务三：断线重连 ✅

改了 `public/game.js`（`connect` / `scheduleReconnect` / 新遮罩）。

- `ws.onclose` 且已进战场 → 退避重连：**1s / 2s / 4s / 8s 封顶 8s**，用 `retryTimer` 防重入。
- 重连后自动用原昵称 `join`（`myName` 记住），`welcome` 回来就把 `retryN` 清零、遮罩收起，toast 改成「回来了，接着杀」。
- 断线期间中间出现遮罩：**重连中…** + 「第 N 次，X 秒后重试」，不会让人以为卡死。
- 没进战场就断开时不重连，只在加入面板提示 server 没开（保持原逻辑）。
- 等级/关卡清零可接受（服务端会发新 id），这符合任务单的预期。

**验证**：探针里 `ws.close()` 后确认安排了一个 ≥900ms 的定时器（实测 1000ms）、遮罩出现且文案含「第 1 次」；触发定时器后换了新连接、带 `{t:'join',name:'tester'}` 重连、`welcome` 后遮罩消失。**真断 WiFi 没测**（见最后一节）。

---

## 任务四：延迟可见 + 自适应插值 ✅

改了 `public/game.js` + `server.mjs`（**只加了 ping/pong 一个分支**）。

- 客户端每 1 秒发 `{t:'ping',ts:Date.now()}`（节流时间戳只在真正发出后才推进，不会白等一秒）；收到 `pong` 用 7:3 的 EMA 平滑，HUD 显示 `ping 57ms`。
- 服务端在消息处理最前面加了一个分支：原样回 `{t:'pong',ts}`，不碰任何状态；join 之前也允许发（刚连上就能先量一次）。
- 插值自适应：`stepEntities` 的平滑系数从写死的 `1-exp(-16dt)` 改成 `1-exp(-dt/interpTau)`，`interpTau` 默认 `1/16`，**ping>200ms 时**取 `clamp(ping/1000+0.06, 0.08, 0.35)`。

**验证**：服务器探针真连：`pong` 原样带回 ts，未 join 的连接也能收到 pong；客户端探针：每秒发 ping、pong 后 HUD 出现 `ping 57ms`。

**踩到的坑**：第一版把 ping 分支写在了 `if (!ws.id || !players.has(ws.id)) return;` **后面**，结果只有没进战场的连接能收到 pong，已进战场的反而没有——服务器探针直接抓出来了，改成在守卫之前处理。

---

## 任务五：分享与地址便利 ✅（二维码跳过）

改了 `public/index.html`、`public/style.css`、`public/game.js`。

- 右上角 🔗 按钮：`navigator.clipboard.writeText` → 失败/不支持时退化到 `textarea + execCommand('copy')`，再不济就 toast 出地址让人手抄。地址取 `location.origin + location.pathname`（自动去参数）。
- `?name=xxx`：进入页面就把昵称填好，并在 250ms 后自动进战场（`?auto=` 老参数保留，行为一致）。发给朋友的链接少一步操作。
- 暂停菜单里显示当前公网地址（`#pauseurl`），点一下也是复制。
- **二维码没做**：纯手写 QR 要 250 行左右（含 Reed-Solomon 纠错、掩码选优），任务单允许跳过，我按「改动最小」原则跳了，见最后一节。

**验证**：探针断言了完整地址拼接与复制入口存在；`?auto=tester` 这条路径贯穿了所有后续测试（能自动 join 说明填名字 + 自动进入都work）。剪贴板本身在 Node 里没法验，需要浏览器（见最后一节）。

---

## 任务六：静音开关 + 默认音量 ✅

改了 `public/audio.js`、`public/index.html`、`public/game.js`。

- `MASTER_VOL` 0.85 → **0.5**，一进游戏不再炸耳。
- 右下角（暂停键左边）加 🔇/🔊 按钮，`M` 键同样可切；状态存 `localStorage['rogue.muted']`，刷新后保持；切的时候给 toast。
- 夜间规矩遵守：**没有真的播放循环音效**，只验证按钮存在、状态能翻转、localStorage 能存。

**验证**：探针按 M → `SFX.isMuted()===true` 且 `localStorage['rogue.muted']==='1'`；再按一次恢复 `'0'`；`restoreMute()` 在 boot 时读回。`audio.js` 里 `ensure()` 用 `muted ? 0 : MASTER_VOL` 初始化 master gain，所以"先静音后初始化"也成立。

---

## 任务七：帧率显示 + 每帧分配复用 ✅（帧率数值需真机确认）

改了 `public/index.html`、`public/game.js`。

- `F` 键切帧率显示（**默认关**，`#fps` 出生带 `hidden`）；0.5 秒统计一次，只在打开时才写 DOM。
- 每帧 `new` 数组/对象的点找到一处：`draw()` 里给每个单位 `push({y,p})` 再排序。200 怪时就是每帧 200+ 个临时对象。改成 `actorPool` **复用包装对象**（`actorPool.length = n` 截断 + 原地 sort），对象只在首次创建。渲染效果、绘制顺序、`drawPlayer/drawMonster` 一行没动。
- 没动 20Hz 广播、没动快照结构（只在前端加了展示）。

**验证**：`node --check` 过；探针在**同屏 200 怪**下连跑 120 帧无异常；F 键开关与数值刷新有断言（`62 fps`）。**真机 200 怪 ≥55fps 这个数我量不了**（无头浏览器起不来，Node 里 canvas 是空桩），见最后一节。

---

## 任务八：前端错误上报 ✅

改了 `server.mjs`（新增 `POST /client-log` 一条路由）、`public/game.js`。

- 前端 `window.onerror` + `unhandledrejection` → `navigator.sendBeacon('/client-log', json)`，不支持就 `fetch(..., {keepalive:true})`；上报里带 `v: 'v0.6.0'`、`page`、`at`、`kind`。
- 服务端：只认 `POST /client-log`，**body 超 4KB 截断**并标记 `[cut]`，换行压成空格（一条一行），写 `tools\logs\client-YYYYMMDD.log`；目录不存在自动建；写失败也不让服务端崩。
- 版本号顺手全站升到 `v0.6.0`（HUD 的 `#ver` 和上报里的 `v` 一致）。

**验证**：curl 两次 POST 都返回 **204**；`client-20261116.log` 里两条：第一条 78 字节正常记录，第二条 4127 字节且以 `[cut]` 开头——9KB 的 body 被截到 4096 了。探针也断言了 `onerror` 会发 `/client-log` 且带 `v0.6.0`。

---

## 任务九：房间人数可见 ✅（服务端零改动）

改了 `public/index.html`、`public/game.js`。

- **不需要动服务端**：快照里 `p` 数组本来就带每个人的 `i/n/lv/k`，人数 = `P.size`，名字也在里面。加一条 `{t:'room'}` 属于多余流量，没做。
- HUD 属性面板下面加一行：`房间 N 人`（青色）+ `ping xx ms` + 可选的 `xx fps`。
- 名字展示沿用右上角 roster（已有），「xx 加入了」的提示服务端本来就在发 `{k:'join'}` effect，前端 `toast(name + ' 进了战场')` 早就有，没动。
- 复活规则、平衡数值一行没碰。

**验证**：服务器探针开两个真连接 → 快照 `p.length === 2` 且名字齐全；关掉一个 → 掉到 1。客户端探针断言 `房间 1 人` 与 roster 里出现 `tester`。

---

## 改动文件清单

| 文件 | 改动 |
|---|---|
| `tools/start-game.cmd` | 新增：一键起 server + cpolar |
| `tools/stop-game.cmd` | 新增：按 PID 停 |
| `tools/watch-game.cmd` | 新增：守着（额外加的薄壳） |
| `tools/watchdog.ps1` | 新增：start/stop/status/watch 全部实现 |
| `tools/README.md` | 新增：7 行说明 |
| `tools/_wb_client_probe.mjs` | 新增：客户端行为探针（我的验证工具，可删） |
| `tools/_wb_server_probe.mjs` | 新增：服务器 ping/人数探针（我的验证工具，可删） |
| `public/index.html` | viewport-fit、摇杆/重连/转屏/复制/静音/fps DOM、暂停菜单地址、版本号 v0.6.0 |
| `public/style.css` | 摇杆、按钮、重连遮罩、转屏提示、netinfo、窄屏与刘海屏整段 |
| `public/game.js` | 重连退避、ping、自适应插值、触屏摇杆、复制、静音持久、fps、actor 复用、错误上报、`?name=` |
| `public/audio.js` | 只有一行：`MASTER_VOL = 0.85` → `0.5` |
| `server.mjs` | 两处：`POST /client-log` 路由、`ping→pong` 分支 |

**没动**：战斗数值、刷怪、Boss、升级卡池、描边/粒子/相机手感、20Hz 广播频率、快照结构。

## 怎么启停

```
双击 start-game.cmd      → 等 20~40 秒，地址写进 tools\public-url.txt
双击 stop-game.cmd       → 结束这两个 PID
双击 watch-game.cmd      → 守着，崩了拉回，关窗口即止
powershell -File tools\watchdog.ps1 -Action status   → 看状态
```
`-Port 8741` 可以指出别的端口测试用。

## 怎么回滚

- **只回滚前端**：`git checkout`（如果有版本库）或按上表把 `index.html / style.css / game.js / audio.js` 退回；`audio.js` 只有一行，改回 `0.85` 即可。
- **只回滚任务一的脚本**：删掉 `tools/` 下那 5 个新文件即可，不影响游戏本体。
- **只关掉某个功能**：全在 `game.js` 里，`initTouch()` / `showFps` / `tickPing()` 三处调用删掉即恢复原状；`server.mjs` 的 ping 分支和 `/client-log` 路由删掉不影响原有逻辑（客户端收不到 pong 就只是不显示 ping）。

## 需要叶哥哥决定

1. **真机没测**：手机浏览器进战场、摇杆走动、选卡、进下一关——这台机器上无头 Edge 起不来（GUI 进程被沙箱挡，退出码 0 但零输出），所以触屏只做了逻辑与协议层验证（390×844、pointer:coarse 模拟）。请拿手机开一次公网地址确认。
2. **断 WiFi 10 秒**：重连逻辑只在模拟环境验证过（close → 1s 退避 → 新连接 → 原昵称 join）。真断网请试一次。
3. **200 怪 ≥55fps**：帧率显示做了、复用也做了，但真机帧率量不了。请你开一局、按 `F` 看数字。
4. **二维码**：没做（任务单允许跳过）。要的话我再补一个纯 canvas 的 QR 生成器（约 250 行）。
5. **cpolar 免费域名每次重启会变**。`public-url.txt` 和暂停菜单都会自动更新，但如果朋友存了旧地址就会失效——要不要换成固定的（需要登录 cpolar 控制台预留域名，属于要你本人操作的事）。
6. **`tools/cpolar/home/.cpolar/cpolar.yml` 里还留着 `remoteDesktop`(3389) 和 `website`(8080) 两条隧道配置**。我按任务单用的是 `cpolar http 8731` 命令行方式，不会启用它们；但**建议你自己确认一下**——把 RDP 的 3389 挂在公网隧道配置里不是好事，我没敢动你的配置文件。
7. **`tools/cpolar/` 下还留着安装包**（`cpolar_amd64.msi` 等），占地方，要不要删你定；我没碰。
8. 端口冲突时 `start-game.cmd` 会拒绝启动并提示，**不会**去杀占端口的进程（可能是你手动起的）。如果希望它自动接管，说一声。

