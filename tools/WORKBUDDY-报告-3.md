# WORKBUDDY 执行报告 3

> 任务单：`WORKBUDDY-任务-3.md`（无人值守，2026-11-16）
> 约定：不弹窗、不提权、不改动系统设置；每项完成后追加一节；改动后先执行 `node --check`。
> 范围：4 个联机审计 bug 与版本号。改动位于 `server.mjs`、两个测试服副本（`tools\_audit_server.mjs` / `tools\_fast_server.mjs`）及前端（`game.js` / `index.html`）。
> **8731 全程未触碰**：改动期间 8731 一直在线（`/healthz` 实测 uptime 持续增长），未操作其进程，未重启。

---

## Bug 1（高）· 同 token 并发两个连接 → 世界中出现两个角色 ✅

**改动内容**（`server.mjs` + 两个测试服副本）
- `join` 处理中，在查询 `seats` 之前先按 token 在 `players` 中查找活跃连接；找到则复用：
  - `sockets.set(live.id, ws)` + `ws.id = live.id` 先将座位指向新连接，**随后**执行 `oldWs.terminate()`。
  - 顺序至关重要：旧连接的 `close` 回调带有 `sockets.get(ws.id) !== ws` 守卫，先改映射可使其直接 `return`，不会将角色写回座位表，也不会推送 `left`。
  - 返回 `{ t:'welcome', id: live.id, world: WORLD_R, resumed: 1 }`。
- 关键位置：`server.mjs` 963 行 join 分支向下新增约 15 行。

**验证方式**：`tools\_audit_fuzz.mjs`（连接 8799）。将「同 token 并发」一项补充为 3 个断言：单座位（`players.size` 不变）、第二连接 `resumed:1`、第一连接被关闭；`open()` 中增加 `close` 追踪。

**结果**（相关行全部 PASS）：
```
PASS same token => single seat | players=21
PASS 2nd conn resumed | resumed=1
PASS 1st conn closed | closed=true
PASS closing both frees seat | players=0
```
`players=21` 为第二连接快照中唯一的角色 id，单座位成立。

---

## Bug 2（高）· 一人暂停 → 全局暂停 ✅

**改动内容**（`server.mjs` + 两个测试服副本）
1. `tick()` 冻结条件：`pArr.every(p => p.intermission || p.paused)` → `pArr.some(p => p.paused)`。任意玩家处于暂停状态时，世界整体 `return`（怪物/弹幕/clearT/经验球全部停止），保留 flash 衰减。
2. `advanceIfAllReady()` 开头增加 `if ([...players.values()].some(p => p.paused)) return;`：有玩家暂停时，任何人均不可点击「进入下一关」。
3. `pause` 处理增加兜底：`p.paused = false` 时若 `host !== p && p.stage !== host.stage`，对齐 `stage/stageKills/stageNeed`，清空 `clearT/pending/ready/up/offers`，并将 `p.intermission = host.intermission`。（较任务单所写「host.intermission 时置 true」更完整：host 未处于结算状态时，也须将掉队玩家移出结算，否则仍会卡死。）
4. 前端 `game.js`：`applyState` 检测到他人暂停时显示顶部横幅「XX 暂停了，等 TA 一下」（自身暂停时显示自身暂停框，不重复显示）；`showNext` 中 next 按钮在他人暂停时置灰，文案改为「XX 暂停中…」。

**验证方式**：`_audit_pause.mjs`（8799：A、B 均进入结算后 A 暂停、B 点击 next）；`_audit_pause2.mjs`（8800：A 暂停、B 持续攻击）。

**结果**
- `_audit_pause.mjs`：
```
s1 10/10 1 1
after B ready while A paused: A st 1 im 1 | B st 1 im 1
A unpaused: A st 1 sk 10/10 im 1 | B st 1
```
B 点击 next 被拦截（B st 仍为 1，未将 A 留在上一关）；A 取消暂停后两人 st/sk/im 一致。✅
- `_audit_pause2.mjs`（A 暂停 24 秒，B 持续尝试攻击）：
```
A paused at 0/3 st 1
t=2s … t=24s  A(paused) 1 0/3 im=0 | B 1 0/3 im=0 ct=0
```
B 的 sk 全程 0/3 不增长、st 不增长、ct=0——世界被 A 的暂停冻结，B 无法攻击亦无法推进。✅

---

## Bug 3（中）· Boss 被击杀后结算期重复刷新满血 Boss ✅

**改动内容**（`server.mjs` + 两个测试服副本）
- 增加全局标记 `let bossStageDone = 0;`
- `killMonster` 的 boss 分支中设置 `bossStageDone = m.stage;`
- `needBoss` 条件追加 `&& p.clearT <= 0 && p.stage !== bossStageDone`
- `resetWorld()` 中设置 `bossStageDone = 0;`

**验证方式**：`_audit_mboss.mjs`（8800，BOSS_EVERY=2、BOSS_HP_MUL=0.2，第 2 关 Boss 血量 212）。

**结果**：
```
t=8s  A st=2 0/1 boss=212/212
t=16s A st=2 0/1 boss=59/212
t=18s A st=2 1/1 boss=null  mon=0   ← 打完(1/1)到结算之间 boss 保持 null，没重刷
t=20s A st=3 0/3 boss=null
```
Boss 由 212 降至 0 后，结算窗口内 `boss` 始终为 `null`，未再次刷新满血 Boss。✅

---

## Bug 4（低，文案）· 记录榜「单局最长」实际存储关卡号 ✅

**改动内容**
- `public/game.js` 259 行：`单局最长` → `单局最高`。存储值本即 `runMaxStage` 关卡号，标签对齐为关卡口径后，「第 N 关」方可对应。
- 同时核对 `bestStage` / `bestRun`：**并非完全重复**——`bestStage` 为生涯最高关卡（跨局），`bestRun` 为「本局」最高关卡（`runMaxStage`，重新进入战场会重置）。但两者存储的均为关卡号，且 `bestRun ≤ bestStage` 恒成立，「单局最高」与「最高关卡」在数值上基本重叠。是否合并或改为存储时长，留待用户决定，本次未改动存储逻辑。

**验证方式**：`node --check` 通过 + 代码比对。真机「运行一局查看暂停面板」未执行（无人值守约束，不弹窗），留待真机验收。

---

## 版本号 ✅

`v0.6.3` → `v0.6.4`，共两处：
- `public/index.html` 27 行 `#ver`
- `public/game.js` 30 行 `const VER`

---

## 改动文件清单

| 文件 | 改动 |
|---|---|
| `server.mjs` | Bug 1 join 复用活跃连接；Bug 2 冻结/advance 拦截/暂停兜底；Bug 3 bossStageDone |
| `tools/_audit_server.mjs` | 同上（8799 测试服副本，同步修改） |
| `tools/_fast_server.mjs` | 同上（8800 加速服副本，同步修改） |
| `tools/_audit_fuzz.mjs` | open 增加 close 追踪；同 token 并发一项补充 3 个断言 |
| `public/game.js` | Bug 4 文案；暂停横幅 + next 置灰；VER=v0.6.4 |
| `public/index.html` | #ver = v0.6.4 |

**未改动**：战斗数值、刷怪公式、Boss 数值、升级卡池、20Hz 快照结构、`TICK_MS`、`cpolar.yml`、`SEAT_TTL`（仍为 10 分钟）。8731 进程全程未触碰、未重启。

---

## 需用户决定 / 待真机验证

1. **Bug 4 真机 UI**：记录榜「单局最高」文案、暂停横幅、next 置灰——仅通过 `node --check` 与协议层探针验证，未在浏览器中实际操作（无人值守不弹窗）。
2. **bestStage / bestRun 基本重叠**：是否删除「单局最高」或改为存储时长，由用户决定，本次未擅自删除。
3. **测试服副本已同步修改**：`_audit_server.mjs` / `_fast_server.mjs` 目前与 `server.mjs` 行为一致，便于后续直接启动 8799/8800 复测。若需这两份保持「原样副本」仅修改 `server.mjs`，可回退这两份。
4. **8731 仍运行旧代码**：按交付要求未重启，需待用户或维护人员接手重启后再进行真机验证。
