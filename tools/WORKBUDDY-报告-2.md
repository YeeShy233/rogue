# WORKBUDDY 执行报告 2

> 任务单：`WORKBUDDY-任务-2.md`（无人值守，2026-11-16 夜间）
> 规矩：不弹窗、不提权、不注册自启；每项做完立刻记这里；拿不准的放最后一节。
> 说明：接任务时发现部分功能代码已经在库里但**没接线**（死代码）——`/healthz`、断线横幅、记录榜 DOM、竖屏提示、v0.6.2 版本号都已存在。下面每节写清「已存在/我补了哪些」。

---

## 任务一：隧道掉线不坑人 ✅

**1. `/healthz`**（已存在，`server.mjs` 顶部）——返回 `{ok,players,uptime}`，不走快照。探针实测：`{"ok":true,"players":0,"uptime":0}`，三个字段齐。

**2. 断线横幅 + 10 秒无动静提示**
- 断线横幅**已存在**（`game.js` 的 `showReconnect`/`hideReconnect`/`amHost`，文案「房主连接断了，正在重连…（第 N 次）」），重连成功自动收起。
- 「收到 state 十秒没动静也要提示」是**死代码**（`STALL_MS`/`lastStateAt` 只声明没用）。我补齐：`applyState` 里记 `lastStateAt` 并收起 stall 横幅；`onopen` 里清零；`frame` 里 `connected && joined` 且 10 秒没 state 就挂「服务器好像卡住了：十秒没收到消息…」。

**3. 隧道掉线自动重拉整合进 `start-game.cmd`**
- `watchdog.ps1 -Action watch` 本来就有「tunnel 挂了→自动重开→新地址写 `public-url.txt`」（上一轮已实测：taskkill 掉 cpolar 后 5 秒内拉回）。
- 我把 `start-game.cmd` 改成「`-Action start` 成功后链到 `-Action watch`」，即起服务→起 cpolar→抓地址→**掉线自动重拉**，一条命令到位。**没做**计划任务、没做开机自启、没弹窗（子进程仍是 `-WindowStyle Hidden`）。
- `keep-tunnel.ps1` 的职责已被 `watch` 取代，文件我**没动**（见末尾待决）。
- 注意：这条链式改动只过了静态审查，**没端到端起真实 cpolar 隧道测**（会撞 8731 上的实例、且要真的拉隧道）；被链上的 `watch` 动作本身上一轮已实测过，逻辑没变。

**4. 房主断线重连进度不丢**（服务端 `seats` + token 凭证，已存在）——我写探针真连验证：
- 断线前 `st=1 sk=4 k=4`，同 token 重连后 `resumed=1`、**同一个 id**、`st/sk/k` 一字不差（1/4/4），仍是房主 `hd=1`；不带 token 的新连接是新 id（对照成立）。**全部通过**。

---

## 任务二：手机端收尾 ✅

1. **竖屏提示**「↻ 横屏玩更顺手」已存在，横屏自动消失（`checkOrientation`），没动。
2. **禁双击缩放 / 长按选中**：`user-select` 已有，我补了 `-webkit-touch-callout:none` 和 `touch-action:manipulation`（body）、`touch-action:none`（canvas）。
3. **44×44 命中区**：`copybtn` 窄屏原 40×40 → **44×44**；`rerollBtn`/`nextBtn`/`pauseurl` 补 `min-height:44px`（`pauseurl` 加 `line-height:44px` 撑大点击带）。暂停/静音本就是 46/52，选卡 132+，不动。
4. **摇杆死区 15%**：`DEAD` 从写死的 `7` 改成 `R * 0.15`（≈6.9px）；手指离开立刻归零本就有（`onUp` 清 `touchVec` 并隐藏摇杆），没残滑。
5. 真机没测，逻辑/协议层验证见末尾。

---

## 任务三：记录榜（纯本地）✅

记录函数（`loadRecords`/`saveRecords`/`renderRecords`/`noteRunProgress`）**已写在 `game.js` 但从没被调用**——纯死代码。我把它接上线：

- `boot()` 里 `loadRecords()` + `renderRecords()`（开局页显示「历史最高：第 X 关」）。
- 进战场（`welcome` 且非 resumed）时设 `runStartAt`/`runMaxStage`/`lastKills` 起点；resumed 则接着算（断线回来不重计本局用时）。
- `applyState` 里调 `noteRunProgress(my)`：累计总击杀（按增量）、刷新最高关卡/单局最长。
- 暂停菜单打开时 `renderRecords()` 刷新「我的记录」块（最高关卡/本局用时/总击杀/单局最长）。
- 存 `localStorage['rogue_records_v1']`，不发服务器；JSON 坏了 `loadRecords` 直接重置为 0 并删 key，**不会白屏**。

验证：`node --check` 过；持久化格式做了读写/损坏兜底的代码审查。**真机 UI 待验**（见末尾）。

---

## 任务四：200 怪压一压 ✅（压不到 200，如实说明）

写了 `tools/_perf.mjs`：自起临时 server（`:8891`，测完杀掉，不碰 8731），开 N 个机器人清怪（会自动选卡+投「进入下一关」，否则全员投票会卡住第一关），探针测每 tick 实际耗时/广播字节/掉帧。

**先说明「200 只怪」为什么达不到**：服务端刷怪有硬上限——`stageNeedFor` 每关额度封顶 `min(34,…)`，`monsterTarget` 同屏上限 `min(60,…)`（Boss 战 `min(24,…)`）。所以同屏最多 ~34 只（非 Boss），200 只是刷怪公式做不到的，属于禁改清单里的「刷怪公式」。

**实测结果（12 机器人 + 1 探针，60 秒，顶到 20 只怪）**：

| 指标 | 数值 | 阈值 |
|---|---|---|
| tick 实际耗时 p50 | 2.01 ms | 25 ms |
| tick 实际耗时 p99 | 3.2 ms | 25 ms |
| tick 实际耗时 max | 4.56 ms | — |
| 每秒广播（单客户端） | 64.8 KB/s | 100 KB/s |
| 掉帧（间隔>75ms） | 0 次 | — |

**结论：p99 远低于 25ms、广播低于 100KB/s，不用优化，`TICK_MS` 没动。** 即使外推到 34 只上限，tick 主要开销是 O(玩家×怪)，估 p99 也就 ~5ms 量级。

顺带发现（**既有现象，非本任务引入**）：Windows 定时器粒度 15.625ms，`setInterval(50)` 实际 ~62ms 一火，所以游戏一直以约 80% 速度跑。这跟「tick 耗时」无关（tick 本身只要 2ms），要不要处理见末尾待决。

---

## 任务五：收尾 ✅

- `tools/README.md` 补了「联机玩法（v0.6.2）」：房主制、下一关投票、断线接回、记录榜，中文简短。
- 版本号已统一 `v0.6.2`（`public/index.html` `#ver` 与 `public/game.js` `VER`），复核一致。

---

## 改动文件清单

| 文件 | 改动 |
|---|---|
| `server.mjs` | 加 `PERF=1` 才生效的 tick 计时 + `GET /perf` 路由（正常跑零开销，两处小改） |
| `public/game.js` | stall 检测接线、记录榜接线、摇杆死区 `R*0.15` |
| `public/style.css` | `-webkit-touch-callout`、`touch-action`、44px 命中区（copybtn/reroll/next/pauseurl） |
| `tools/start-game.cmd` | 成功后链到 `-Action watch`（掉线自动重拉） |
| `tools/README.md` | 联机玩法说明 |
| `tools/_perf.mjs` | 新增：压测工具（我的，可删） |
| `tools/_wb_rehost_probe.mjs` | 新增：/healthz + 房主重连进度验证（我的，可删） |

**没动**：战斗数值、刷怪公式、Boss、升级卡池、20Hz 广播、快照字段结构、`TICK_MS`、`cpolar.yml`、叶鲸鲸的 `tools\_*.mjs` 调试脚本。

---

## 需要叶哥哥决定

1. **真机没测**：手机竖屏提示、44px 按钮手感、摇杆 15% 死区、记录榜 UI 显示、断 WiFi 重连——这些都只过了 `node --check` 和协议/逻辑层探针，没真机点过。
2. **Windows 定时器 62ms 粒度 → 游戏实际 80% 速度**：这是 `setInterval(50)` 在 Windows 的固有行为，`TICK_MS` 又被禁改。要不要我另想办法（比如把广播循环换成基于 `hrtime` 的自校准循环，`TICK_MS` 数值不变）——你说一声，我不擅自动。
3. **200 怪压不到**：刷怪公式同屏上限 34（`stageNeedFor` 封顶）。如果真要我测 200 怪，得放开刷怪公式，但那在「禁改清单」里，我没碰。
4. **`keep-tunnel.ps1` 已被 `watch` 取代**：内容只剩一个 hardcode 8731 的重启循环，且首行注释有 GBK 乱码（不影响执行）。要不要删你定，我没动。
5. **`start-game.cmd` 现在会一直守着不退出**（链了 watch，关窗口即停）。连着跑两次会开第二个 watcher（无副作用，只是多一个空转窗口）。要「只起不守」就还用 `watchdog.ps1 -Action start`。
