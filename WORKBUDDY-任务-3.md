# WORKBUDDY 任务单 3 · 联机审计发现的 4 个缺陷

> 接手人：workbuddy。工程目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。
> 当前线上环境：`node server.mjs`（8731）＋ cpolar 隧道 `https://14659eb6.r19.vip.cpolar.cn`。**不得触动当前运行中的进程**，所有改动均须在 8799 / 8800 测试服验证后再处理。

## 第 0 节 · 无人值守规则（同任务单 2，重申）

- 不得弹窗、不得发声、不得请求提权、不得修改系统设置。
- 每完成一项，**追加**一节至 `tools\WORKBUDDY-报告-3.md`（不得覆盖），注明：修改的文件、关键行、验证方式、通过 / 未通过。
- 选择改动最小且可回滚的方案；每项修改完成后先执行 `node --check`。
- 单项受阻超过 25 分钟即跳过，并在报告中注明原因。
- **不得使用 PowerShell 5.1 的 Get-Content / Set-Content 修改 UTF-8 源文件**（上一轮曾导致中文乱码），修改须使用编辑工具或 node。

## 复现与验收用测试服（已搭建，可直接使用）

```powershell
# 8799：原样副本（ROOT 指向 tools/，因此 GET / 返回 404 属正常现象，并非缺陷）
$env:PORT='8799'; node tools\_audit_server.mjs

# 8800：加速服（每关 3 只、每 2 关一个 Boss、Boss 血量 0.2 倍）
$env:PORT='8800'; $env:BOSS_EVERY='2'; $env:BOSS_HP_MUL='0.2'; node tools\_fast_server.mjs
```

现成脚本：`tools\_audit2..5.mjs`（双人进度 / 进关门 / 房主交接 / 断线接座）、`_audit_fuzz.mjs`（乱帧 / 路径 / 超长名 / 并发）、`_audit_mid2.mjs`（结算中第三人加入）、`_audit_pause.mjs`、`_audit_pause2.mjs`、`_audit_boss.mjs`、`_audit_mboss.mjs`。运行时均须将地址替换为对应端口。

---

## Bug 1（高）· 同一 token 同时连接两次 → 世界中产生两个角色

**现象**：两个 WebSocket 使用同一 token 并发 join，服务端 `players` 中出现两个 id（实测 165 与 172），两个角色同时攻击怪物、争夺房主，客户端各自认为自身为真实角色。

**根因**：座位表 `seats` 仅在 `ws.close` 时写入。连接仍存活时，第二次 join 无法查到座位，直接进入「新建角色」分支（server.mjs 约 963-1010 行）。

**修改方案（最小改动）**：join 中先按 token 在 `players` 中查找存活角色：

```js
let live = null;
if (token) for (const q of players.values()) if (q.token === token) { live = q; break; }
if (live) {
  const oldWs = sockets.get(live.id);
  if (oldWs && oldWs !== ws) { try { oldWs.terminate(); } catch {} }
  // 复用 live：把旧 socket 从 wss 摘掉，sockets.set(live.id, ws)，ws.id = live.id
  // 回复 { t:'welcome', id: live.id, world: WORLD_R, resumed: 1 }
  return;
}
```

注意：`sockets` 中旧 ws 的 close 回调含 `if (sockets.get(ws.id) !== ws) return;` 保护，接管顺序须正确，避免旧连接将自身角色写入座位表。

**验收**：将 `tools\_audit_fuzz.mjs` 中「同 token 并发」一条改为断言 `players.size` 不变、第二个连接获得 `resumed:1`、第一个连接被关闭。

---

## Bug 2（高）· 一人暂停 → 全局暂停（负责人 18:19 确认）

**现象**（`_audit_pause2.mjs` 实录）：
- A 为房主，暂停于第 1 关 0/3；B 继续战斗，A 的 `stageKills` 却持续增长至 3/3 —— 暂停角色不参与战斗仍会增加进度。
- B 获得 `clearT` 进入结算并点击 next 进入第 2 关，A 仍停留在第 1 关、`sk 10/10`；A 取消暂停后**永久停留在第 1 关 `im=1`**，既不推进也无怪物。

**根因**：`tick()` 第 737 行仅在「所有玩家均暂停 / 结算」时冻结世界；单个玩家暂停时其余玩家照常战斗。因此进度记入暂停的房主、其余玩家先行推进、暂停者脱节。

**修改方案（按新规则：任意一人暂停，全局停止）**：
- 将 `tick()` 第 737 行条件由 `pArr.every(p => p.intermission || p.paused)` 改为 `pArr.some(p => p.paused)`：只要存在暂停玩家，世界即停止运行（怪物、弹幕、clearT、经验球全部停止），保留 flash 衰减。
- `advanceIfAllReady()` 开头增加 `if ([...players.values()].some(p => p.paused)) return;`：存在暂停玩家时，任何玩家均不得点击「进入下一关」推进，避免暂停者被留在上一关。
- `hostPlayer()` 无需修改（世界冻结，暂停的房主不会导致进度偏移）。
- `pause` 处理中增加保护：`p.paused = false` 时，若 `host && host !== p && p.stage !== host.stage`，对齐 `p.stage/stageKills/stageNeed`，清除 `p.clearT = 0; p.pending = 0; p.ready = false; p.up = false; p.offers = []`；`host.intermission` 为真时令 `p.intermission = true`。
- 客户端：存在暂停玩家时，于右上角 / 顶部显示「XX 暂停了，等待对方恢复」，其他玩家的 next 按钮无效（服务端已拦截，前端应同时置灰）。

**验收**：
- `_audit_pause2.mjs` 断言 A 暂停期间 B 的世界同样停止（怪物位置 / 数量不变、B 的 sk 不增长、B 点击 next 无效）。
- `_audit_pause.mjs` 断言 B 点击 next 被拦截；A 取消暂停后双方 `st`、`sk` 一致、`im` 一致，再次共同点击 next 可正常进入下一关。
- 一名玩家按 ESC 时，其他玩家角色不得移动，怪物亦不得移动。

---

## Bug 3（中）· Boss 死亡后的 2 秒结算期重复刷新满血 Boss

**现象**（`_audit_mboss.mjs` 实录）：第 2 关 Boss 血量由 212 降至 0，同一秒内出现 `boss=212/212` —— 结算窗口内 `needBoss` 仍判定该关需要 Boss，因而由 `spawnBoss()` 重新生成。

**根因**：server.mjs:745-746：

```js
const needBoss = [...players.values()].find(p => !p.intermission && !p.paused && p.alive && stageIsBoss(p.stage));
if (!boss && needBoss) spawnBoss(needBoss.stage);
```

Boss 已死亡、玩家仍处于 `clearT > 0` 的 2 秒期间，条件恰好成立。

**修改方案**：增加「该关 Boss 已生成过」标记：

```js
let bossStageDone = 0;              // 已经打过的 Boss 关
// killMonster 的 boss 分支里：bossStageDone = m.stage;
// needBoss 条件里加：&& p.clearT <= 0 && p.stage !== bossStageDone
// nextStage/resetWorld 里按需清空（resetWorld 必清）
```

或采用更简方案：`needBoss` 再排除 `[...players.values()].some(p => p.clearT > 0)`。

**验收**：`_audit_mboss.mjs` 循环中断言「`a.sk === a.skn` 之后至 `im=1` 之间 `boss === null`」。

---

## Bug 4（低，文案）· 记录榜标注「单局最长」，实际存储关卡号

`public\game.js` 第 258 行：`'<span>单局最长</span><b>' + '第' + rec.bestRun + ' 关'` —— `noteRunProgress` 中 `rec.bestRun = runMaxStage`（server.mjs 的关卡号）。须统一两处口径：将标签改为「单局最高」，或将存储改为时长。同时核对 `bestStage` 与 `bestRun` 是否重复。

**验收**：修改后在浏览器中运行一局，暂停面板中的数值与「第 N 关」一致。

---

## 已确认、不得修改的事项

1. 断线座位仅保留 **10 分钟**（`SEAT_TTL` 保持原样，不得延长）。超过 10 分钟返回即为新角色、等级清零，该设定已确认。
2. 暂停规则为「**一人暂停，全部人暂停**」，而非各自暂停——按上述 Bug 2 的方案实施，不得改为「仅冻结暂停者」。

## 禁改清单（同前）

战斗数值、刷怪公式、Boss 数值、卡池、20Hz 快照结构、cpolar.yml；不引入新依赖、不设置开机自启、不修改 `server.mjs` 中的 `TICK_MS`。

## 交付

- 修改文件 + `node --check` 结果 + 各脚本 PASS / FAIL 输出，全部追加至 `tools\WORKBUDDY-报告-3.md`。
- 版本号升至 `v0.6.4`（`public\index.html` 的 `#ver`、`public\game.js` 的 `const VER`）。
- 修改完成后不得自行重启 8731，重启与真机验证由负责人 / 另一智能体接手。
