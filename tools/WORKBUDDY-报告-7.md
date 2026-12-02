# WORKBUDDY 执行报告 7（任务 7：主线模式 · 四张图 / 40 关 v0.8.0）

> 任务单：`WORKBUDDY-任务-7.md`，目标版本 v0.8.0。无人值守（2026-11-16 晚）。
> 约定沿用：不弹窗、不提权、不安装依赖；每次改动后执行 `node --check`；中文内容仅通过编辑工具以 UTF-8 写入；测试仅在 8799/8800 进行，**8731 全程未触碰**。
> 对 8731 仅发送过只读 `/healthz`（uptime 1648s → 3941s 持续增长，未重启、未改端口、未发送任何游戏消息）。

---

## 第 0 节 · 无人值守约定对照

- 全程无弹窗、无发声、无提权操作。
- 每修改一个源文件均执行 `node --check`，`server.mjs` / `public\game.js` 全部通过。
- 中文内容仅通过编辑工具（Write/Edit）以 UTF-8 写入，未使用 PowerShell 5.1 的 `Set-Content`。
- 单项未超时 25 分钟；最长一项（主线通关实测）约 3.5 分钟。
- `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成 8799/8800 副本（sha256 已核对）。
- 8731 未作任何操作。
- 未增加任何 npm 依赖。
- 版本号于最后一步统一修改（`game.js:38`、`index.html:27`）。

---

## 第 1 节 · 四张图 / 模式 / 封顶 / 通关结算 ✅（server.mjs）

**改动内容**
- `server.mjs:114` 起增加 `MAPS` 常量表（4 张图：名字/start/end/两色/accent）与 `mapIdxOf(st)`。
- `server.mjs:121` 增加全局 `let mapIdx = 1`（房主选中的图下标，仅主线以此起步）。
- `server.mjs:175` `MODES` 改为带 `cap` 结构：`standard` 更名「主线」`cap:40`、`horde`「狂潮」`cap:0`（不封顶）、`onelife`「一命」`cap:40`。
- `advanceIfAllReady()`：`target = host.stage + 1` 若 `cap > 0 && target > cap`，不再执行 `advanceTo`，改走 `settleRun(true)`（通关结算）。
- `settleRun(win)`：`win` 时晶核公式结果再 `+50`、账号 `clears + 1`、`runover` 消息增加 `win: 1`。
- `clearStage()`：打通某张图的 `end` 关（10/20/30/40）→ `u.maps = Math.max(u.maps||1, Math.min(4, mapIdxOf(stage)+1))`，解锁下一张图。
- `register` 新账号字段增加 `maps: 1, clears: 0`（旧账号读取不到时按默认值处理）。
- `startGame()`：`mode==='standard'` 时 `startStage = MAPS[mapIdx-1].start`（选图即从该图 start 关开始）；狂潮/一命仍从第 1 关开始。每个玩家 `stage`/`stageNeed` 按 `startStage` 重设。
- `makePlayer` / `advanceTo` / `resetToHubState` 增加 `slowT` 字段及其清零。

**验证方式**（8800 加速服 BOSS_EVERY=2，并以七号账号灌满升级）
- 主线自第 1 张图打至第 40 关：`runover = {stage:40, kills:60, bossKills:20, cores:462, win:1}`。晶核核验 `40*4 + 20*12 + floor(60/5) = 412`，`+50 = 462` ✓；落盘 `clears=1, maps=4, bestStage=40` ✓。
- 沿途解锁：`{到11关:2, 到21关:3, 到31关:4}`（见第 5 节 #2）。

**未完成 / 风险**：`onelife` 到达第 40 关同样走「通关结算」（win、+50、clears+1）。任务 1.2 对封顶落点的表述为「超过 cap 就走通关结算」，未区分 standard/onelife，按字面统一实现。若仅要求主线给予 win、一命仅封顶不给 win，修改 `advanceIfAllReady` 中 `settleRun(mode === 'standard')` 一行即可。

---

## 第 2 节 · 基地挑图 ✅（server.mjs + game.js + index.html + style.css）

**改动内容**
- 协议：客户端发送 `{ t:'map', idx }`。服务端校验 `idx` 为 1–4 整数、`idx <= 玩家账号 maps`、`phase==='hub'`、发送人为房主；不合法返回 `{ t:'map:err', msg:'这张图还没解锁' }`（未解锁）或 `'现在不能换图'`（非房主/非 hub）。合法则存储 `mapIdx`、清空所有人 `ready`、调用 `broadcastHub()`。
- `hubMsg(ws)` 增加 `maps`（该连接账号解锁数）、`mapIdx`（当前选中）；`broadcastHub` 改为逐连接发送各自的 `maps`。
- `index.html:76` `#modes` 下增加 `#maprow`（「选择地图」+ `#maps` 四个按钮 + `#mapHint` 小字「从 冻雾矿坑 · 第 11 关 开始」）。
- `game.js` `renderHub()` 渲染四图按钮：文字=图名，未解锁加 `🔒` 且 `disabled`，选中沿用 `.mode.on` 高亮；仅「主线」模式显示该行（狂潮/一命整行 `hidden`）；非房主点击弹出「房主决定地图」。
- `style.css` 增加 `#maprow`/`#maps .mode`/`#mapHint` 样式。

**验证方式**（8799 机器人）
- 新账号 `hub.maps=1`，选图 2 → `map:err = 这张图还没解锁`；选图 1 成功、`mapIdx=1` ✓。
- 房主 A 准备后换图，`readyMap` 自 `{A:true}` 变为全部 false ✓。

**未完成 / 风险**：房主离线换人（原房主退出、等级最高者接任）后 `mapIdx` 不重置，新账号（maps=1）房主可能继承前任选择的图 4，开局直接从 31 关开始。任务单未覆盖此边界情况，暂按「与 mode 同样保留」处理。

---

## 第 3 节 · 地图视觉 ✅（game.js）

**改动内容**
- `game.js` 增加 `MAP_PALETTE`（1–4 图：name/bg 两色/accent）+ `hexToRgba()` + `mapInfoOf()`。
- `drawGround()`：棋盘两色改为 `MAP_PALETTE[stateMp].bg[0/1]`；世界边界虚线颜色改为 `hexToRgba(accent, 0.22)`。
- `applyState()` 读取 `s.mp`/`s.md`，`mp` 变化且处于局内且非狂潮时 toast「进入 冻雾矿坑」。
- `updateHUD()` `#stagebox`：非狂潮显示「冻雾矿坑 · 3 / 10　击杀 5 / 14」/「… · 10 / 10　BOSS 战」/「…　已清空　x.xs 后结算」；狂潮仍为「第 N 关」。
- `snapshot()`（服务端）顶层增加 `mp = mapIdxOf(host.stage)`。

**验证方式**（8799）
- 选择第 2/3/4 张图开局 `snapshot.mp === 2/3/4` ✓（第 5 节 #7）。地面两色/边界色由 `MAP_PALETTE` 直接驱动，配置为任务表中的 `#16283a/#0d1a26` 等，无其他来源。

**未完成 / 风险**：toast 与地面配色属浏览器表现项，仅通过代码审查与协议层（mp 数值）验证，未在真实浏览器中操作。

---

## 第 4 节 · 专属怪 rime / bomber / phase ✅（server.mjs + game.js）

**改动内容**
- `spawnMonster()`：在 grunt/spitter/brute 配比之后，第 2/3/4 张图各以 0.2 概率刷出专属怪（第 1 张为 0），同屏上限取 6；血量/速度/半径按 4.1–4.3（rime ×0.8 血 ×0.9 速 r17 / bomber ×0.7 血 ×1.15 速 r15 / phase ×0.9 血 ×1.1 速 r17）。
- 怪物 tick 中三类怪行为：
  - `rime`：追击方式同小兵，命中后给予玩家 `slowT=1.2`（玩家移动 ×0.6，逐 tick 衰减）。
  - `bomber`：距玩家 <70 时停住并进入 `fuse=0.6` 倒计时（闪红），到点后对范围 90 内目标造成 `stageDmg(22,st)`、自身死亡（计为击杀并给予经验球）、广播橙红 `{k:'boom', orange:1}`。
  - `phase`：约每 4 秒朝玩家瞬移 `min(160, d-40)`（保留 40 单位间距），落地生成 `{k:'phase'}` 紫影。
- `snapshot()`：怪物 `type` 扩展 `4=rime 5=bomber 6=phase`，增加 `fu`（引信中）；玩家 `s` 上报 `speed*(slowT>0?0.6:1)`。
- `game.js` `drawMonster()` 增加 type 4/5/6 三种绘制（霜噬=小兵造型+冰蓝描边+头顶白霜；自爆虫=红虫+引信闪点；虚空行者=深紫+半透明外圈）；`onEffect`/`drawFx` 增加 `phase` 紫圈与 `boom` 橙红。

**验证方式**（8799，七号账号种图 maps=4、灌 hp=10「270 血」/atk=0 以放慢击杀、使专属怪能够贴近）
- 第 2/3/4 张图分别刷出 `type 4/5/6` ✓（第 5 节 #8）。
- 霜噬：`base_speed=260 → min_speed=156`（=260×0.6 精确）✓。
- 自爆虫：`sawFuse / sawBoom(orange) / hpDrop / killUp` 全为 true ✓。
- 虚空行者：闪现落点间距样本 `[40,40]`，最小 40（不与玩家重叠）✓。

**未完成 / 风险**：专属怪外观（颜色/描边/引信闪点）仅通过代码审查，未在真实浏览器中查看。

---

## 第 5 节 · 验收（13 项，逐条可复核）

| # | 项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 新账号 `hub.maps===1`；选第 2 图返回「这张图还没解锁」 | ✅ | `hub.maps=1`；`map:err=这张图还没解锁` |
| 2 | 加速服打通第 1 张图最后一关 → maps 变 2，再次打通变 3 | ✅ | 沿途 `{到11关:2, 到21关:3, 到31关:4}`，落盘 maps=4 |
| 3 | 选图开局 stage/小兵血量按绝对关卡计算 | ✅ | 图1→stage1/grunt32；图2→11/83；图3→21/215；图4→31/558；boss 血实测 `700+180*st`（1060/1420/1780） |
| 4 | 主线第 40 关通关 runover 带 win、+50、clears+1 | ✅ | `win:1 cores=462(=412+50) clears=1` |
| 5 | 狂潮 40 关后仍可到达 41、50 | ✅ | horde 到达最高关 42（未封顶） |
| 6 | 一命 40 关封顶不再推进 | ✅ | onelife 最高关 40，结算在 40（未到 41），`win:1 cores=668(=618+50)` |
| 7 | 第 2 图 `snapshot.mp===2` 且地面两色 `#16283a/#0d1a26` | ✅ | mp=2/3/4 均正确；配色由 MAP_PALETTE 直接取 |
| 8 | 第 2/3/4 图刷出 type 4/5/6 | ✅ | 观察集 `[0,1,3,4]` / `[0,1,3,5]` / `[0,1,3,6]` |
| 9 | 霜噬减速 ×0.6、1.2s 恢复 | ✅ | base 260 → min 156（=×0.6） |
| 10 | 自爆虫 70 内停住、0.6s 后爆炸、掉血、击杀+1 | ✅ | sawFuse/sawBoom(orange)/hpDrop/killUp 均为 true |
| 11 | 虚空行者约 4s 瞬移、不与玩家重叠 | ✅ | 闪现落点间距 [40,40]，最小 40 |
| 12 | hub 换图后 ready 全部清零 | ✅ | readyMap 换图后全为 false |
| 13 | node --check 全部通过；server 与 audit sha256 一致；fast 仅差 stageNeedFor；8731 未重启 | ✅ | 见下 |

**#13 具体**：`node --check server.mjs`、`node --check public\game.js` 全部通过；`sha256(server.mjs) === sha256(tools/_audit_server.mjs) = 3732b75d…e606`；`tools/_fast_server.mjs` 与 server 仅差第 131 行 `stageNeedFor`（`…* (mode==='horde'?1.25:1)` → `3`）；8731 只读 `/healthz` uptime 1648→3941 持续增长。

---

## 第 6 节 · 禁改清单对照 ✅

- 未改动怪物血量复利 `1.10`（server.mjs:447 原样）。
- 未改动基地降频广播（`broadcast()` 中 `phase!=='playing'` 时每 5 帧）。
- 未改动 v0.7.3 安全修复（token/getUser/RESERVED_USERS/异步 scrypt+全局闸/名字取账号名/幽灵房间回基地）。
- 未改动 `stageNeedFor` 基数 `10+(st-1)*2`。
- 未改动 `HIGH_CARDS`/权重/暴击爆伤上限。
- 未删除狂潮、一命，也未为其增加图边界逻辑（狂潮始终无限）。
- 未改动登录/存档；`accounts.json` 仅**新增** `maps`/`clears` 两个字段（旧账号读取不到时按默认值处理）。
- 未改动 8731 与看门狗。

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
| `tools\_mk_fast.mjs` | 未改动（匹配串仍命中现行 stageNeedFor） |

收尾 sha256：
- `server.mjs` = `tools/_audit_server.mjs` = `3732b75dd186237a2c349f43c4aac17976704bba70658f2293c46cdaf853e606`
- `tools/_fast_server.mjs` = `7d58499fbd9812bb07929d868cedcc3f1084b7afe8e13aad0dd46c0b7b1a32ef`

---

## 第 8 节 · 需用户决定 / 待真机验证

1. **onelife 到达 40 关同样给予 win/通关**：按任务 1.2「超过 cap 走通关结算」字面统一实现，未区分主线/一命。若仅需主线给予 win，修改方式见第 1 节「未完成」。
2. **测试 #3 的「Boss 血 2680」**：`2680 = 700+180*11` 为第 11 关（第 2 张图起始关）的公式值，但 bossEvery=10 下第 11 关不是 Boss 关；第 2 张图实际 Boss 在第 20 关 = `4300`。已实测 boss 血严格等于 `700+180*绝对关卡`，难度按绝对关卡成立。
3. **霜噬「1.2s 后恢复」**：实测 `min_speed=156`（×0.6 精确），但机器人被群怪持续命中，未能捕获完整的「恢复」瞬间；恢复由 `slowT=1.2` 逐 tick 衰减与快照速度公式 `speed*(slowT>0?0.6:1)` 保证，需真机确认。
4. **浏览器表现项**（地图按钮高亮/锁定、toast、三怪外观、结算面板「通关！」）仅通过协议层机器人测试 + `node --check` + DOM id 比对，未在真实浏览器中操作，需真机复核。
5. **8731 仍运行旧代码**：按交付要求未重启，需用户接手重启后再进行 v0.8.0 真机验证。

（测试残留 `tools\_t7_*.mjs` 为本次验收脚本，按惯例保留于 tools/ 下，不混入 game/rogue 根目录；如需清理可一并删除。）
