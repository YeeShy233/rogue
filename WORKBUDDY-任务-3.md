# WORKBUDDY 任务单 3 · 联机审计抓到的 4 个 bug

> 接手人：workbuddy。工程目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。
> 当前线上：`node server.mjs`（8731）＋ cpolar 隧道 `https://14659eb6.r19.vip.cpolar.cn`，**别动正在跑的这个进程**，所有改动都在 8799/8800 测试服上验完再说。

## 第 0 节 · 无人值守规矩（同任务单 2，重申）

- 不许弹窗、不许发声、不许提权、不许改系统设置。
- 每完成一项，**追加**一节到 `tools\WORKBUDDY-报告-3.md`（别覆盖），写：改了什么文件、关键行、怎么验的、通过/没通过。
- 选最小可回滚的改法；一项改完先 `node --check`。
- 单条卡住 25 分钟就跳过，在报告里写原因。
- **别用 PowerShell 5.1 的 Get-Content/Set-Content 改 UTF-8 源文件**（上一轮这么干把中文写花过），要改就用编辑工具或 node。

## 复现与验收用的测试服（我已经搭好，直接用）

```powershell
# 8799：原样副本（ROOT 指向 tools/，所以 GET / 返回 404 是正常的，不是 bug）
$env:PORT='8799'; node tools\_audit_server.mjs

# 8800：加速服（每关 3 只、每 2 关一个 Boss、Boss 血量 0.2 倍）
$env:PORT='8800'; $env:BOSS_EVERY='2'; $env:BOSS_HP_MUL='0.2'; node tools\_fast_server.mjs
```

现成脚本：`tools\_audit2..5.mjs`（双人进度/进关门/房主交接/断线接座）、`_audit_fuzz.mjs`（乱帧/路径/超长名/并发）、`_audit_mid2.mjs`（结算中第三人加入）、`_audit_pause.mjs`、`_audit_pause2.mjs`、`_audit_boss.mjs`、`_audit_mboss.mjs`。都要把地址换成对应端口再跑。

---

## Bug 1（高）· 同一个 token 同时连两次 → 世界里出现两个角色

**现象**：两个 WebSocket 用同一个 token 并发 join，服务端 `players` 里出现两个 id（实测 165 和 172），两个角色同时吃怪、抢房主，客户端各自以为自己是真的。

**根因**：座位表 `seats` 只在 `ws.close` 时才写入。连接还活着的时候第二次 join 查不到座位，直接走「新建角色」分支（server.mjs 约 963-1010 行）。

**改法（最小）**：join 里先按 token 在 `players` 里找活人：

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

注意：`sockets` 里旧 ws 的 close 回调有 `if (sockets.get(ws.id) !== ws) return;` 保护，接管的顺序要对，别让旧连接把自己的角色塞进座位表。

**验收**：`tools\_audit_fuzz.mjs` 里「同 token 并发」一条改为断言 `players.size` 不变、第二个连接拿到 `resumed:1`、第一个连接被关掉。

---

## Bug 2（高）· 一人暂停 → 全世界暂停（叶哥哥 18:19 定）

**现象**（`_audit_pause2.mjs` 实录）：
- A 是房主，暂停在第 1 关 0/3；B 继续打，A 的 `stageKills` 却一路涨到 3/3 —— 暂停的人不做事也在涨进度。
- B 拿到 `clearT` 进结算并点 next 到第 2 关，A 还停在 1 关、`sk 10/10`；A 取消暂停后**永远卡在 1 关 `im=1`**，既不走也没有怪。

**根因**：`tick()` 第 737 行只有「所有人都暂停/结算」才冻结世界；一个人暂停时别人照常打。于是进度记到暂停的房主头上、别人先走、暂停的人掉队。

**改法（按新规矩：任意一人暂停，全世界停下）**：
- `tick()` 第 737 行条件从 `pArr.every(p => p.intermission || p.paused)` 改成 `pArr.some(p => p.paused)`：只要有人在暂停，世界不跑（怪、弹幕、clearT、经验球全停），保留 flash 衰减。
- `advanceIfAllReady()` 开头加 `if ([...players.values()].some(p => p.paused)) return;`：有人暂停时，谁也不许点「进入下一关」推进——别让暂停的人被留在上一关。
- `hostPlayer()` 不用动（世界冻着，暂停的房主不会把进度带歪）。
- `pause` 处理里留一道保险：`p.paused = false` 时，如果 `host && host !== p && p.stage !== host.stage`，对齐 `p.stage/stageKills/stageNeed`，清 `p.clearT = 0; p.pending = 0; p.ready = false; p.up = false; p.offers = []`，`host.intermission` 时让 `p.intermission = true`。
- 客户端：有人暂停时，右上角/顶部给一句「XX 暂停了，等 TA 一下」，别人按 next 按钮无效（服务端已挡，前端最好也置灰）。

**验收**：
- `_audit_pause2.mjs` 断言 A 暂停期间 B 的世界也不动（怪物位置/数量不变、B 的 sk 不涨、B 点 next 无效）。
- `_audit_pause.mjs` 断言 B 点 next 被挡住；A 取消暂停后两人 `st`、`sk` 一致、`im` 一致，再一起点 next 正常进下一关。
- 一个人按 ESC，另一个人的角色不能动、怪也不能动。

---

## Bug 3（中）· Boss 打死后的 2 秒结算期，又刷一只满血 Boss

**现象**（`_audit_mboss.mjs` 实录）：第 2 关 Boss 血量从 212 打到 0，同一秒 `boss=212/212` 又出现一只 —— 结算窗口内 `needBoss` 还认为这关需要 Boss，于是 `spawnBoss()` 重刷。

**根因**：server.mjs:745-746：

```js
const needBoss = [...players.values()].find(p => !p.intermission && !p.paused && p.alive && stageIsBoss(p.stage));
if (!boss && needBoss) spawnBoss(needBoss.stage);
```

Boss 已死、玩家还在 `clearT > 0` 的 2 秒里，正好命中。

**改法**：加一个「这关 Boss 已刷过」的标记：

```js
let bossStageDone = 0;              // 已经打过的 Boss 关
// killMonster 的 boss 分支里：bossStageDone = m.stage;
// needBoss 条件里加：&& p.clearT <= 0 && p.stage !== bossStageDone
// nextStage/resetWorld 里按需清空（resetWorld 必清）
```

或者更简单：`needBoss` 再排除 `[...players.values()].some(p => p.clearT > 0)`。

**验收**：`_audit_mboss.mjs` 的循环里断言「`a.sk === a.skn` 之后到 `im=1` 之间 `boss === null`」。

---

## Bug 4（低，文案）· 记录榜写「单局最长」，存的却是关卡号

`public\game.js` 第 258 行：`'<span>单局最长</span><b>' + '第' + rec.bestRun + ' 关'` —— `noteRunProgress` 里 `rec.bestRun = runMaxStage`（server.mjs 的关卡号）。两处口径统一：标签改成「单局最高」，或把存储改成时长。顺手核对 `bestStage` 和 `bestRun` 是不是重复了。

**验收**：改完在浏览器里跑一局，暂停面板里的数字和「第 N 关」对得上。

---

## 叶哥哥已经拍板、别改的

1. 断线座位只留 **10 分钟**（`SEAT_TTL` 保持原样，别拉长）。超过 10 分钟回来就是新角色、等级清零，认了这个设定。
2. 暂停的规矩是「**一人暂停，全部人暂停**」，不是各暂停各的——按上面 Bug 2 的改法做，别再改成「只冻暂停的那一个」。

## 禁改清单（同前）

战斗数值、刷怪公式、Boss 数值、卡池、20Hz 快照结构、cpolar.yml、不引新依赖、不开机自启、不动 `server.mjs` 里的 `TICK_MS`。

## 交付

- 改动文件 + `node --check` 结果 + 各脚本 PASS/FAIL 输出，全部 append 到 `tools\WORKBUDDY-报告-3.md`。
- 版本号升到 `v0.6.4`（`public\index.html` 的 `#ver`、`public\game.js` 的 `const VER`）。
- 改完别自己重启 8731，交给叶哥哥/叶鲸鲸接手重启和真机验证。
