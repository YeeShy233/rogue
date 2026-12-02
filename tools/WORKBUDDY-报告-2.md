# WORKBUDDY 执行报告 2

> 任务单：`WORKBUDDY-任务-2.md`（无人值守，2026-11-16 夜间）
> 约定：不弹窗、不提权、不注册自启；每项完成后即时记录于本文档；无法确认的事项集中列于末节。
> 说明：接任务时发现部分功能代码已在库中但**未接线**（死代码）——`/healthz`、断线横幅、记录榜 DOM、竖屏提示、v0.6.2 版本号均已存在。以下各节分别说明「已存在」与「本次补充」的部分。

---

## 任务一：隧道掉线处理 ✅

**1. `/healthz`**（已存在，`server.mjs` 顶部）——返回 `{ok,players,uptime}`，不经过快照。探针实测：`{"ok":true,"players":0,"uptime":0}`，三个字段齐全。

**2. 断线横幅 + 10 秒无状态提示**
- 断线横幅**已存在**（`game.js` 的 `showReconnect`/`hideReconnect`/`amHost`，文案「房主连接断了，正在重连…（第 N 次）」），重连成功后自动收起。
- 「收到 state 十秒无后续状态亦需提示」为**死代码**（`STALL_MS`/`lastStateAt` 仅声明未使用）。本次补齐：`applyState` 中记录 `lastStateAt` 并收起 stall 横幅；`onopen` 中清零；`frame` 中当 `connected && joined` 且 10 秒未收到 state 时显示「服务器好像卡住了：十秒没收到消息…」。
- 横幅与提示文案为既有 UI 字符串，未作修改。

**3. 隧道掉线自动重拉整合进 `start-game.cmd`**
- `watchdog.ps1 -Action watch` 原已具备「tunnel 退出→自动重启→新地址写入 `public-url.txt`」逻辑（上一轮已实测：`taskkill` 终止 cpolar 后 5 秒内拉起）。
- 本次将 `start-game.cmd` 改为「`-Action start` 成功后链至 `-Action watch`」，即启动服务→启动 cpolar→获取地址→**掉线自动重拉**，单条命令完成。**未实现**计划任务、未实现开机自启、未弹窗（子进程仍以 `-WindowStyle Hidden` 启动）。
- `keep-tunnel.ps1` 的职责已被 `watch` 取代，该文件**未改动**（见末节待决项）。
- 注意：该链式改动仅通过静态审查，**未做端到端真实 cpolar 隧道测试**（会与 8731 上的实例冲突，且需真实建立隧道）；被链入的 `watch` 动作本身已于上一轮实测，逻辑未变。

**4. 房主断线重连进度不丢失**（服务端 `seats` + token 凭证，已存在）——已编写探针真实连接验证：
- 断线前 `st=1 sk=4 k=4`，同 token 重连后 `resumed=1`、**id 相同**、`st/sk/k` 完全一致（1/4/4），仍为房主 `hd=1`；不带 token 的新连接获得新 id（对照组成立）。**全部通过**。

---

## 任务二：手机端收尾 ✅

1. **竖屏提示**「↻ 横屏玩更顺手」已存在，横屏后自动消失（`checkOrientation`），未改动。
2. **禁用双击缩放 / 长按选中**：`user-select` 已存在，本次补充 `-webkit-touch-callout:none` 与 `touch-action:manipulation`（body）、`touch-action:none`（canvas）。
3. **44×44 命中区**：`copybtn` 窄屏原 40×40 → **44×44**；`rerollBtn`/`nextBtn`/`pauseurl` 补充 `min-height:44px`（`pauseurl` 增加 `line-height:44px` 以扩大点击区域）。暂停/静音原本为 46/52，选卡 132+，未改动。
4. **摇杆死区 15%**：`DEAD` 由写死的 `7` 改为 `R * 0.15`（≈6.9px）；手指离开立即归零原已具备（`onUp` 清 `touchVec` 并隐藏摇杆），无残余滑移。
5. 真机未测试，逻辑层/协议层验证见末节。

---

## 任务三：记录榜（纯本地）✅

记录相关函数（`loadRecords`/`saveRecords`/`renderRecords`/`noteRunProgress`）**已写在 `game.js` 但从未被调用**，属纯死代码。本次完成接线：

- `boot()` 中执行 `loadRecords()` + `renderRecords()`（开局页显示「历史最高：第 X 关」）。
- 进入战场（`welcome` 且非 resumed）时设定 `runStartAt`/`runMaxStage`/`lastKills` 起点；resumed 则延续累计（断线重连后不重复计算本局用时）。
- `applyState` 中调用 `noteRunProgress(my)`：按增量累计总击杀、刷新最高关卡/单局最长。
- 暂停菜单打开时执行 `renderRecords()` 刷新「我的记录」块（最高关卡/本局用时/总击杀/单局最长）。
- 存储于 `localStorage['rogue_records_v1']`，不上报服务器；JSON 损坏时 `loadRecords` 直接重置为 0 并删除 key，**不会导致白屏**。

验证：`node --check` 通过；持久化格式已完成读写与损坏兜底的代码审查。**真机 UI 待验证**（见末节）。

---

## 任务四：200 怪压力测试 ✅（未能达到 200，如实说明）

编写 `tools/_perf.mjs`：自启动临时 server（`:8891`，测试完成后终止，不影响 8731），开启 N 个机器人清怪（自动选卡并投「进入下一关」，否则全员投票会阻塞在第一关），探针测量每 tick 实际耗时、广播字节数与掉帧。

**关于「200 只怪」为何无法达到**：服务端刷怪存在硬上限——`stageNeedFor` 每关额度封顶 `min(34,…)`，`monsterTarget` 同屏上限 `min(60,…)`（Boss 战 `min(24,…)`）。因此同屏最多约 34 只（非 Boss），200 只的目标无法由刷怪公式实现，而刷怪公式属于禁改清单。

**实测结果（12 机器人 + 1 探针，60 秒，达到 20 只怪）**：

| 指标 | 数值 | 阈值 |
|---|---|---|
| tick 实际耗时 p50 | 2.01 ms | 25 ms |
| tick 实际耗时 p99 | 3.2 ms | 25 ms |
| tick 实际耗时 max | 4.56 ms | — |
| 每秒广播（单客户端） | 64.8 KB/s | 100 KB/s |
| 掉帧（间隔>75ms） | 0 次 | — |

**结论：p99 远低于 25ms、广播低于 100KB/s，无需优化，`TICK_MS` 未改动。** 即使外推至 34 只上限，tick 主要开销为 O(玩家×怪)，估计 p99 约为 ~5ms 量级。

另发现（**既有现象，非本任务引入**）：Windows 定时器粒度为 15.625ms，`setInterval(50)` 实际约每 62ms 触发一次，因此游戏长期以约 80% 速度运行。该现象与「tick 耗时」无关（tick 本身仅需 2ms），是否处理见末节待决项。

---

## 任务五：收尾 ✅

- `tools/README.md` 补充「联机玩法（v0.6.2）」：房主制、下一关投票、断线接回、记录榜，中文简述。
- 版本号已统一为 `v0.6.2`（`public/index.html` `#ver` 与 `public/game.js` `VER`），复核一致。

---

## 改动文件清单

| 文件 | 改动 |
|---|---|
| `server.mjs` | 增加 `PERF=1` 才生效的 tick 计时与 `GET /perf` 路由（正常运行零开销，两处小改） |
| `public/game.js` | stall 检测接线、记录榜接线、摇杆死区 `R*0.15` |
| `public/style.css` | `-webkit-touch-callout`、`touch-action`、44px 命中区（copybtn/reroll/next/pauseurl） |
| `tools/start-game.cmd` | 成功后链至 `-Action watch`（掉线自动重拉） |
| `tools/README.md` | 联机玩法说明 |
| `tools/_perf.mjs` | 新增：压测工具（验证工具，可删除） |
| `tools/_wb_rehost_probe.mjs` | 新增：/healthz 与房主重连进度验证（验证工具，可删除） |

**未改动**：战斗数值、刷怪公式、Boss、升级卡池、20Hz 广播、快照字段结构、`TICK_MS`、`cpolar.yml`、已有的 `tools\_*.mjs` 调试脚本。

---

## 需用户确认的事项

1. **真机未测试**：手机竖屏提示、44px 按钮手感、摇杆 15% 死区、记录榜 UI 显示、断开 WiFi 重连——均仅通过 `node --check` 与协议层/逻辑层探针验证，未在真机操作。
2. **Windows 定时器 62ms 粒度导致游戏实际速度约 80%**：这是 `setInterval(50)` 在 Windows 上的固有行为，`TICK_MS` 又属禁改项。是否另行处理（例如将广播循环替换为基于 `hrtime` 的自校准循环，`TICK_MS` 数值不变）请指示，本次未擅自改动。
3. **200 怪无法达到**：刷怪公式同屏上限为 34（`stageNeedFor` 封顶）。若确需测试 200 怪，须放开刷怪公式，但该项属于禁改清单，本次未触碰。
4. **`keep-tunnel.ps1` 已被 `watch` 取代**：内容仅剩一个硬编码 8731 的重启循环，且首行注释存在 GBK 乱码（不影响执行）。是否删除由用户决定，本次未改动。
5. **`start-game.cmd` 当前会持续守护、不退出**（已链入 watch，关闭窗口即停止）。连续执行两次会启动第二个 watcher（无副作用，仅多一个空转窗口）。如需「只启动不守护」，仍使用 `watchdog.ps1 -Action start`。
