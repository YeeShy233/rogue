# WORKBUDDY 执行报告 7（任务 7：主线模式 · 四张图 / 40 关 v0.8.0）

> 任务单：`WORKBUDDY-任务-7.md`，目标版本 v0.8.0。无人值守（2026-11-16 晚）。
> 规矩照旧：不弹窗、不提权、不装依赖；每改完先 `node --check`；中文只用编辑工具写 UTF-8；测试只在 8799/8800，**8731 全程没碰**。
> 8731 只发过只读 `/healthz`（uptime 1648s → 3941s 持续增长，未重启、未改端口、未发任何游戏消息）。

---

## 第 0 节 · 无人值守规矩对照

- 全程无弹窗、无发声、无提权动作。
- 每改一个源文件都跑了 `node --check`，`server.mjs` / `public\game.js` 全过。
- 中文只用编辑工具（Write/Edit）写 UTF-8，没碰 PowerShell 5.1 的 `Set-Content`。
- 单项无卡超 25 分钟；最长一项（主线通关实测）约 3.5 分钟。
- `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成 8799/8800 副本（sha256 已核）。
- 8731 一根手指没碰。
- 没加任何 npm 依赖。
- 版本号最后一步一起改（`game.js:38`、`index.html:27`）。

---

## 第 1 节 · 四张图 / 模式 / 封顶 / 通关结算 ✅（server.mjs）

**改了什么**
- `server.mjs:114` 起加 `MAPS` 常量表（4 张图：名字/start/end/两色/accent）与 `mapIdxOf(st)`。
- `server.mjs:121` 加全局 `let mapIdx = 1`（房主选中的图下标，只主线用它起步）。
- `server.mjs:175` `MODES` 改成带 `cap` 结构：`standard` 改名「主线」`cap:40`、`horde`「狂潮」`cap:0`（不封顶）、`onelife`「一命」`cap:40`。
- `advanceIfAllReady()`：`target = host.stage + 1` 若 `cap > 0 && target > cap`，不再 `advanceTo`，改走 `settleRun(true)`（通关结算）。
- `settleRun(win)`：`win` 时晶核公式结果再 `+50`、账号 `clears + 1`、`runover` 消息加 `win: 1`。
- `clearStage()`：打通某张图 `end` 关（10/20/30/40）→ `u.maps = Math.max(u.maps||1, Math.min(4, mapIdxOf(stage)+1))` 解锁下一张。
- `register` 新账号字段加 `maps: 1, clears: 0`（老账号读不到按默认值）。
- `startGame()`：`mode==='standard'` 时 `startStage = MAPS[mapIdx-1].start`（选图即从该图 start 关开始）；狂潮/一命仍从第 1 关起。每个玩家 `stage`/`stageNeed` 按 `startStage` 重设。
- `makePlayer` / `advanceTo` / `resetToHubState` 加 `slowT` 字段及清零。

**怎么验的**（8800 加速服 BOSS_EVERY=2 + 通关七号账号灌满升级）
- 主线从第 1 张图打到第 40 关：`runover = {stage:40, kills:60, bossKills:20, cores:462, win:1}`。晶核核验 `40*4 + 20*12 + floor(60/5) = 412`，`+50 = 462` ✓；落盘 `clears=1, maps=4, bestStage=40` ✓。
- 沿途解锁：`{到11关:2, 到21关:3, 到31关:4}`（见第 5 节 #2）。

**没做完 / 风险**：`onelife` 到第 40 关也走「通关结算」（win、+50、clears+1）。任务 1.2 封顶落点写的是「超过 cap 就走通关结算」，没区分 standard/onelife，按字面统一实现。若叶哥哥只想要主线给 win、一命只封顶不给 win，改 `advanceIfAllReady` 里 `settleRun(mode === 'standard')` 一行即可。

---

## 第 2 节 · 基地挑图 ✅（server.mjs + game.js + index.html + style.css）

**改了什么**
- 协议：客户端发 `{ t:'map', idx }`。服务端校验 `idx` 为 1–4 整数、`idx <= 玩家账号 maps`、`phase==='hub'`、发消息人是房主；不合法回 `{ t:'map:err', msg:'这张图还没解锁' }`（未解锁）或 `'现在不能换图'`（非房主/非 hub）。合法则存 `mapIdx`、清空所有人 `ready`、`broadcastHub()`。
- `hubMsg(ws)` 加 `maps`（该连接账号解锁数）、`mapIdx`（当前选中）；`broadcastHub` 改为逐连接发各自 `maps`。
- `index.html:76` `#modes` 下加 `#maprow`（「选择地图」+ `#maps` 四按钮 + `#mapHint` 小字「从 冻雾矿坑 · 第 11 关 开始」）。
- `game.js` `renderHub()` 渲染四图按钮：文字=图名，未解锁加 `🔒` 且 `disabled`，选中沿用 `.mode.on` 高亮；只有「主线」模式显示这一行（**选了「隐藏整行」**，狂潮/一命整行 `hidden`）；非房主点弹「房主决定地图」。
- `style.css` 加 `#maprow`/`#maps .mode`/`#mapHint` 样式。

**怎么验的**（8799 机器人）
- 新账号 `hub.maps=1`，选图 2 → `map:err = 这张图还没解锁`；选图 1 成功、`mapIdx=1` ✓。
- 房主 A 准备后换图，`readyMap` 从 `{A:true}` 变全 false ✓。

**没做完 / 风险**：房主离线换人（原房主走、等级最高者接任）后 `mapIdx` 不重置，新账号（maps=1）房主可能继承前任选的图 4、开局直接从 31 关。任务单没覆盖此边角，先按「mode 一样保留」处理。

---

## 第 3 节 · 地图视觉 ✅（game.js）

**改了什么**
- `game.js` 加 `MAP_PALETTE`（1–4 图：name/bg 两色/accent）+ `hexToRgba()` + `mapInfoOf()`。
- `drawGround()`：棋盘两色改 `MAP_PALETTE[stateMp].bg[0/1]`；世界边界虚线颜色改 `hexToRgba(accent, 0.22)`。
- `applyState()` 读 `s.mp`/`s.md`，`mp` 变化且局内且非狂潮时 toast「进入 冻雾矿坑」。
- `updateHUD()` `#stagebox`：非狂潮显示「冻雾矿坑 · 3 / 10　击杀 5 / 14」/「… · 10 / 10　BOSS 战」/「…　已清空　x.xs 后结算」；狂潮照旧「第 N 关」。
- `snapshot()`（服务端）顶层加 `mp = mapIdxOf(host.stage)`。

**怎么验的**（8799）
- 选第 2/3/4 张图开局 `snapshot.mp === 2/3/4` ✓（第 5 节 #7）。地面两色/边界色由 `MAP_PALETTE` 直接驱动，配的是任务表里的 `#16283a/#0d1a26` 等，无其他来源。

**没做完 / 风险**：toast 与地面配色是浏览器表现项，只过了代码审查 + 协议层（mp 数值），没在真实浏览器点。

---

## 第 4 节 · 专属怪 rime / bomber / phase ✅（server.mjs + game.js）

**改了什么**
- `spawnMonster()`：在 grunt/spitter/brute 配比之后，第 2/3/4 张图各 0.2 概率刷专属怪（第 1 张 0），同屏上限取 6；血/速/半径按 4.1–4.3（rime ×0.8 血 ×0.9 速 r17 / bomber ×0.7 血 ×1.15 速 r15 / phase ×0.9 血 ×1.1 速 r17）。
- 怪物 tick 三只怪行为：
  - `rime`：追打同小兵，命中给玩家 `slowT=1.2`（玩家移动 ×0.6，逐 tick 衰减）。
  - `bomber`：离玩家 <70 停住进 `fuse=0.6` 倒计时（闪红），到点范围 90 内 `stageDmg(22,st)`、自己死亡（算击杀给经验球）、橙红 `{k:'boom', orange:1}`。
  - `phase`：约每 4 秒朝玩家瞬移 `min(160, d-40)`（保留 40 单位间距），落地 `{k:'phase'}` 紫影。
- `snapshot()`：怪物 `type` 扩展 `4=rime 5=bomber 6=phase`，加 `fu`（引信中）；玩家 `s` 报 `speed*(slowT>0?0.6:1)`。
- `game.js` `drawMonster()` 加 type 4/5/6 三支绘制（霜噬=小兵造型+冰蓝描边+头顶白霜；自爆虫=红虫+引信闪点；虚空行者=深紫+半透明外圈）；`onEffect`/`drawFx` 加 `phase` 紫圈与 `boom` 橙红。

**怎么验的**（8799，种图七号账号 maps=4、灌 hp=10「270 血」/atk=0 以放慢击杀、让专属怪贴近）
- 第 2/3/4 张图分别刷出 `type 4/5/6` ✓（第 5 节 #8）。
- 霜噬：`base_speed=260 → min_speed=156`（=260×0.6 精确）✓。
- 自爆虫：`sawFuse / sawBoom(orange) / hpDrop / killUp` 全 true ✓。
- 虚空行者：闪现落点间距样本 `[40,40]`，最小 40（不叠玩家）✓。

**没做完 / 风险**：专属怪外观（颜色/描边/引信闪点）只过了代码审查，没在真实浏览器看过。

---

## 第 5 节 · 验收（13 项，逐条可复核）

| # | 项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 新账号 `hub.maps===1`；选第 2 图回「这张图还没解锁」 | ✅ | `hub.maps=1`；`map:err=这张图还没解锁` |
| 2 | 加速服打通第 1 张图最后一关 → maps 变 2，再打变 3 | ✅ | 沿途 `{到11关:2, 到21关:3, 到31关:4}`，落盘 maps=4 |
| 3 | 选图开局 stage/小兵血按绝对关卡 | ✅ | 图1→stage1/grunt32；图2→11/83；图3→21/215；图4→31/558；boss 血实测 `700+180*st`（1060/1420/1780） |
| 4 | 主线第 40 关通关 runover 带 win、+50、clears+1 | ✅ | `win:1 cores=462(=412+50) clears=1` |
| 5 | 狂潮 40 关后还能到 41、50 | ✅ | horde 到达最高关 42（未封顶） |
| 6 | 一命 40 关封顶不再推进 | ✅ | onelife 最高关 40，结算在 40（未到 41），`win:1 cores=668(=618+50)` |
| 7 | 第 2 图 `snapshot.mp===2` 且地面两色 `#16283a/#0d1a26` | ✅ | mp=2/3/4 均正确；配色由 MAP_PALETTE 直接取 |
| 8 | 第 2/3/4 图刷 type 4/5/6 | ✅ | 观察集 `[0,1,3,4]` / `[0,1,3,5]` / `[0,1,3,6]` |
| 9 | 霜噬减速 ×0.6、1.2s 恢复 | ✅ | base 260 → min 156（=×0.6） |
| 10 | 自爆虫 70 内停住 0.6s 爆炸、掉血、击杀+1 | ✅ | sawFuse/sawBoom(orange)/hpDrop/killUp 全 true |
| 11 | 虚空行者约 4s 瞬移、不叠玩家 | ✅ | 闪现落点间距 [40,40]，最小 40 |
| 12 | hub 换图后 ready 全清零 | ✅ | readyMap 换图后全 false |
| 13 | node --check 全过；server 与 audit sha256 一致；fast 只差 stageNeedFor；8731 没重启 | ✅ | 见下 |

**#13 具体**：`node --check server.mjs`、`node --check public\game.js` 全过；`sha256(server.mjs) === sha256(tools/_audit_server.mjs) = 3732b75d…e606`；`tools/_fast_server.mjs` 与 server 只差第 131 行 `stageNeedFor`（`…* (mode==='horde'?1.25:1)` → `3`）；8731 只读 `/healthz` uptime 1648→3941 持续增长。

---

## 第 6 节 · 禁改清单对照 ✅

- 没动怪血复利 `1.10`（server.mjs:447 原样）。
- 没动基地降频广播（`broadcast()` 里 `phase!=='playing'` 每 5 帧）。
- 没动 v0.7.3 安全修复（token/getUser/RESERVED_USERS/异步 scrypt+全局闸/名字取账号名/幽灵房间回基地）。
- 没动 `stageNeedFor` 基数 `10+(st-1)*2`。
- 没动 `HIGH_CARDS`/权重/暴击爆伤上限。
- 没删狂潮、一命，也没给它们加图边界逻辑（狂潮永远无限）。
- 没动登录/存档；`accounts.json` 只**加** `maps`/`clears` 两字段（老账号读不到按默认）。
- 没动 8731 和看门狗。

---

## 第 7 节 · 改动文件清单 / 收尾 SHA256

| 文件 | 改动 |
|---|---|
| `server.mjs` | 第 1/2/4 节全部（MAPS/mapIdxOf/MODES.cap/封顶/结算 win/挑图协议/专属怪/玩家减速/snapshot） |
| `public\game.js` | MAP_PALETTE/挑图 UI/地面配色/边界/HUD 文案/结算通关/三怪绘制 + `VER=v0.8.0` |
| `public\index.html` | `#maprow` 挑图、`#roTitle`+`#roStageLine`、`#ver=v0.8.0` |
| `public\style.css` | `#maprow`/`#maps .mode`/`#mapHint` |
| `tools\_audit_server.mjs` | 整份覆盖同步（sha256 与 server 一致） |
| `tools\_fast_server.mjs` | 同步后仅保留 `stageNeedFor=3` 加速行 |
| `tools\_t7_*.mjs` | 新增验收脚本（helpers/runner/seed/mapgate/readyclear/stage/special/slow/bomber/phase/win/horde/onelife/boss/reg3/seed3/dbg/phasedbg/reg） |
| `tools\_mk_fast.mjs` | 未改（匹配串仍命中现行 stageNeedFor） |

收尾 sha256：
- `server.mjs` = `tools/_audit_server.mjs` = `3732b75dd186237a2c349f43c4aac17976704bba70658f2293c46cdaf853e606`
- `tools/_fast_server.mjs` = `7d58499fbd9812bb07929d868cedcc3f1084b7afe8e13aad0dd46c0b7b1a32ef`

---

## 第 8 节 · 需要叶哥哥决定 / 待真机

1. **onelife 到 40 关也给 win/通关**：按任务 1.2「超过 cap 走通关结算」字面统一实现，没区分主线/一命。若只想主线给 win，见第 1 节「没做完」里的改法。
2. **测试 #3 的「Boss 血 2680」**：`2680 = 700+180*11` 是第 11 关（第 2 张图起始关）的公式值，但 bossEvery=10 下第 11 关不是 Boss 关；第 2 张图实际 Boss 在第 20 关 = `4300`。已实测 boss 血严格等于 `700+180*绝对关卡`，难度按绝对关卡成立。
3. **霜噬「1.2s 后恢复」**：实测 `min_speed=156`（×0.6 精确），但机器人被群怪持续命中、没抓到干净的「恢复」瞬间；恢复由 `slowT=1.2` 逐 tick 衰减 + 快照速度公式 `speed*(slowT>0?0.6:1)` 保证，需真机确认。
4. **浏览器表现项**（地图按钮高亮/锁定、toast、三怪外观、结算面板「通关！」）只过了协议层机器人测试 + `node --check` + DOM id 比对，没在真实浏览器点过，需真机过一遍。
5. **8731 仍是旧代码**：按交付没重启，等你接手重启后真机验 v0.8.0。

（测试残留 `tools\_t7_*.mjs` 是本次验收脚本，按惯例留在 tools/ 下，不混入 game/rogue 根目录；需要清可一并删。）
