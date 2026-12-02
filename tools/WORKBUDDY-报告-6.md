# WORKBUDDY 执行报告 6（任务 6：局外成长 v0.7.0）

> 任务单：`WORKBUDDY-任务-6.md`，目标版本 v0.7.0。无人值守（2026-11-16 晚）。
> 规矩：不弹窗、不提权、不改系统设置、不装依赖；每项改完先 `node --check`；中文只用编辑工具写 UTF-8。
> 范围：`server.mjs` + `public\game.js` + `public\index.html` + `public\style.css` + `data\`（新增）。
> **8731 全程没碰**：改动期间只对 `/healthz` 发过只读 GET（uptime 一直涨），未重启、未向其发任何游戏消息。

---

## 开工前 SHA256

| 文件 | 哈希 |
|---|---|
| `server.mjs` | `629766295d…0488`（与 `tools/_audit_server.mjs` 一致 ✓） |
| `tools/_fast_server.mjs` | `89764dbdee…4156d`（仅差 `stageNeedFor=3` 加速那一行） |
| `public/game.js` | `5901b21e…830b` |
| `public/index.html` | `1ed1f0fb…c78` |

---

## 第 1 节 · 局内：倒地 / 观战 / 复活 / 全灭 ✅（`server.mjs`）

**1.1 取消自动复活**：`makePlayer` 去掉 `respawnT`；`hurtPlayer` 里 `p.respawnT = 3.5` 改成只 `p.hp=0; p.alive=false`，并加全灭判定入口；tick 玩家循环里 `respawnT -= DT / 复活` 那一段整段删除，改成 `if (!p.alive) continue;`。`#deadnote` 文案改「倒地 · 观战中 · 队友清掉本关后复活」。

**1.2 观战视角（客户端）**：`frame()` 里相机从「死了停在原地」改成「死了跟随最近存活队友（`!p.alive` 且 `ig`）」，没有存活队友就停原地。

**1.3 清关复活**：`makePlayer` 新增 `stageExp`、`bossKills`；`advanceTo` 每关清零 `stageExp` 并重置 `revivedStage`；两处吃经验珠（tick 拾取 + clearStage 吸珠）都同步 `p.stageExp += o.v`。新增 `reviveDeadPlayers()`：非 onelife 时把 `!alive && inGame` 的玩家 `hp = Math.ceil(maxHp*0.5)`、`alive=true`、`exp += round(0.7 * Σ存活者.stageExp)`，广播 `{k:'revive', exp}`；在 `clearStage` 开头用 `revivedStage` 旗标保证每关只跑一次。升级交给复活者自己的 `clearStage` 顺带兑掉。Boss 关同样走 `clearStage`（`killMonster` boss 分支设 clearT，复活同理）。

**1.4 全灭 = 本局结束**：`hurtPlayer` 里倒地后 `checkRunOver()`；`anyAliveInRun()` 同时查 `players` 和 `seats`（离线座位也算），没有一个 `alive && inGame` 就置 `settlePending`，tick 末尾 `settleRun()`：每人按 `runover` 结算并广播、写盘、`backToHub()`。另在 playing tick 开头加一条兜底 `if (!anyAliveInRun()) settlePending = true`（处理「观战位的人离线后座位过期」的卡局）。单人一倒即全灭、立刻结算。

**1.5 结束后回基地**：`backToHub()` 把 `phase='hub'`、`resetWorld()`、每人 `resetToHubState()`（`alive=true`、`hp` 满、`inGame=false`、`stage/level/kills` 复位）、`ready` 清掉、广播 hub。`{t:'restart'}` 在 hub 里清 ready + 复位。断线重连的座位逻辑不动（close 仍进 `seats`，10 分钟 TTL，回来仍落基地）。

### 第 1 节验证（8799 副本，两机器人）

- 单人（`_t6_death.mjs`）：登录→落基地 `phase=hub`（无怪）；选「标准」点准备→立刻 `playing` 进第 1 关；撞怪致死→收 `runover`，回基地后 `ph=0 alive=true hp=120 lvl=1 kills=0`（血满、能走动）。`cores=5`，公式核验：`stage 1*4 + boss 0*12 + floor(6/5)=4+1=5` ✓。
- 复活（`_t6_revive.mjs`，A 站着挨打、B 绕圈风筝+自动选卡/下一关）：A 在第 2 关倒地（`alive=false` 一直没自动复活，验证 1.1），B 清关后 A 复活。关键数字：`revive effect exp=15`；B 清关时 `stageExp=22`；`round(0.7*22)=15` ✓；A 复活后 `hp=60 = ceil(120*0.5)` ✓。

---

## 第 2 节 · 局外：晶核 / 账号 / 升级 / 基地 ✅（`server.mjs`）

**2.1 晶核**：`settleRun` 里 `raw = stage*4 + bossKills*12 + floor(kills/5)`，乘模式倍率后 `Math.round`。`killMonster` 加 `p.bossKills`（还站着的 inGame 玩家各 +1）。

**2.2 存档与账号**：新增 `data/accounts.json`（`DATA_DIR = path.join(ROOT,'data')`，`mkdirSync recursive`）。`import crypto`；密码 `scryptSync(pass, salt, 64)`、`salt=randomBytes(16)`，绝不存明文、不下发 salt/hash/sessions。用户名 `2~16` 位仅中文/字母/数字/下划线（正则）；密码 `4~32` 位。`sessions` 32 字节 hex、最多留 5 条 30 天过期。`lastToken` 登录下发、join 时回写（换设备同 token 走接管分支）。只在**结算/购买/登录注册/join 改 lastToken** 时原子写盘（`.tmp` + `rename`），启动时读一次，坏了当空档。**限流**：同连接 10 秒内 auth 失败 >5 次断开。

**2.3 升级项**：`META_UP` 表（atk/hp/spd/range/crit/cdmg，价格 `25+15lv / 25+15lv / 40+20lv / 30+15lv / 45+25lv / 60+30lv`，上限 10/10/8/8/8/6）。`applyMeta(p, meta)` 只在 `startGame`（新角色出生）时套，暴击率 `Math.min(1,…)`、暴伤不封顶。

**2.4 协议**：`auth(register/login/session)` → `auth:ok{user,session,token,meta}` / `auth:err`；未登录 join → `auth:err '请先登录'`；登录入座后发 `meta`；`meta:buy` → `meta` / `meta:err`；`restart` → 1.5 逻辑；全灭主动发 `runover`。

**2.5 基地大厅**：全局 `phase`('hub'/'playing') + `mode`。`BOSS_STAGE_EVERY`（const）改成每局 `bossEvery`（standard 10 / horde 5 / onelife 10，`BOSS_EVERY` 环境变量仍可覆盖给 8800）。`stageNeedFor` 非 boss 关 horde 时 `×1.25`；`spawnMonster` 血 horde `×0.85`。`mode` 仅房主可改、换模式清所有人 ready；`ready` 全员就绪+已选模式→`startGame()`（`resetWorld` + 每人 `makePlayer`+`applyMeta` + `phase='playing'`）。局中进来的人 `inGame=false` 落观战位，下一局自动带上。`hub` 消息由服务端主动下发。

### 第 2 节验证（8799/8800，机器人脚本）

- **准备流程**（`_t6_ready.mjs`）：非房主改模式被拒（mode 仍 null）→ 房主选 standard → 只有 A 准备不开局 → 房主换模式两人 ready 清空 → 两人都准备自动开局 → 局中 mode/ready 被忽略。全 ✓。
- **模式**（`_t6_horde.mjs` 8800 / `_t6_onelife.mjs` 8799）：horde 第 1 关 grunt `mh=27`（32×0.85 ✓）、第 5 关 Boss「铁皮暴君 mh=1600」（每 5 关 Boss ✓）、`cores=29 = round((5*4+floor(12/5))*1.3)=round(22*1.3)` ✓；onelife `cores=8 = round((1*4+floor(6/5))*1.5)=round(5*1.5)` ✓。
- **局中新人**（`_t6_midjoin.mjs`）：A 打到第 3 关时 C 登录进房 → `C.ig=0`、`C.hp=120` 满血不挨打、`C.stage=1` 没跟 A 进度、`players.size=2`、A 仍 `ig=1` 在打；持续 6 秒 C 满血+进度不动 ✓。
- **存档**：`accounts.json` 生成；文件里搜不到 `1234`/明文（`hash` 128 字符 = scrypt 64 字节 hex、`salt` 32 字符）；同账号跨重启读回（购买乙 `up.atk=10`、`cores=1075` 在多次重启后不变）✓。真实 `server.mjs` 在测试端口起后生成的是 `rogue/data/accounts.json`（路径正确）。
- **购买**（`_t6_buy.mjs`）：余额 30 买 atk(25) 成功（30→5、up.atk=1）；余额 5 再买(40) → `晶核不够`；余额 2000 连买 11 次 → `up.atk=10` 封顶、最后 `已满级` ✓。
- **注册/登录**（`_t6_auth.mjs`）：重名 → `用户名已存在`；密码错 → `用户名或密码不对`（不区分是哪个错）；正确登录 → `auth:ok` 带 meta；session 自动登录 → ok ✓。
- **同账号两设备**（`_t6_auth.mjs`）：设备 2 登录拿到 `lastToken=设备1的 token`，用该 token join → `id` 相同、`players.size=1`（没变两个）、设备 1 被踢、两台 cores/up 一致 ✓。
- **两账号局外互不影响**（`_t6_meta.mjs`）：购买乙(atk=10) `dmg=34`(=14+20)、新号 `dmg=14` ✓。

### ⚠️ 过程中发现并修掉的一个 bug

horde 怪血 `×0.85` 原本写成 `Math.max(base, round(base*1.14^(st-1)*0.85))`——`Math.max(base,…)` 把第 1 关 grunt 从 27 又抬回 32，×0.85 完全失效。改成 `Math.max(1, round(base*1.14^(st-1)*(horde?0.85:1)))`（旧公式里 `Math.max(base,…)` 本就是冗余保险，标准模式数值不变）。修完重测 grunt mh=27 ✓。

---

## 第 3 节 · 客户端 UI ✅（`game.js` / `index.html` / `style.css`）

**3.0 登录界面**：`#join` 换成 `#login`（登录/注册两个 tab + 用户名 + `type=password` 密码 + 「进入」+ 错误行）。启动先看 `localStorage['rogue_session']`，有就发 `auth mode:'session'` 自动登录，失败才弹登录；`auth:ok` 把 `token` 写 `localStorage['rogue_token_v1']`（换设备同 token 接管角色），角色名用账号名，直接进基地。断线重连用 session 自动登录。

**3.1 基地主界面**：右侧常驻竖排面板 `#hub`（DOM，不碰 canvas），顶行 用户名/晶核/累计/最佳，六行升级项（图标+名称+Lv.x/N+效果+价格+升级按钮，余额不够/满级置灰），模式三选一（非房主点弹「房主决定模式」），底部准备按钮（准备后变取消准备，没选模式置灰提示「先选模式」）。窄屏改底部抽屉。

**3.2 结算面板**：`#runover` overlay「本局结束」+ 到达 N 关/击杀/Boss/晶核 +「回基地」「再来一局（回基地准备）」。显示时 `inputLock` 禁移动，画面继续渲染。

**3.3 观战提示**：`!alive` 时 `#deadnote` 显示「倒地 · 观战中 · 队友清掉本关后复活」+「还活着：名字」小字；onelife 改「倒地 · 本局出局，等队友打完」；结算时藏掉不叠。

**3.4 基地场景**：`lastState.ph===0` 时 `draw()` 画基地（圆形平台 + 内圈纹路 + 一圈脉冲小灯 + 玩家脚下光圈），不显示血条/经验/关卡文字（`body.hub` CSS 隐藏），名字牌照常、房主皇冠沿用。

**3.5 设置与视野**：`const Z` → `let Z`，加 `Z_MIN/MAX/DEF_TOUCH/DEF_DESK`；`applyZoom(v)` 写 `localStorage['rogue_zoom']`、实时更新 `w2s`/视口剔除；启动读存档、没存按 `IS_TOUCH` 给默认（0.85/1.15）；`index.html` 加 `⚙ #setbtn`（跟 copy/mute/pause 一组）和 `#setbox`（远←滑块→近 0.6~1.7、恢复默认、关闭、点面板外也关、不暂停游戏）。检查过 game.js 所有 `Z` 用法都是绘制/坐标转换里现用，无顶层预计算常量。

### 第 3 节验证

- `node --check public\game.js` 过；game.js 引用的全部 DOM id 都在 index.html（脚本比对过，无缺失）。
- 服务端协议层（auth/meta/hub/runover/mode/ready/buy）已由第 1、2 节的机器人脚本全链路跑通。
- **真机**：登录面板交互、基地面板点按、视野滑块拖动、观战相机、基地渲染——这些纯浏览器表现项只过了代码审查 + DOM 比对，没在真实浏览器点过（同报告 5 的做法），需你/真机再过一遍。

---

## 第 4 节 · 验收（13 项，可复核数字）

| # | 项 | 结果 | 证据 |
|---|---|---|---|
| 1 | `node --check` 两文件 | ✅ | server.mjs / game.js 均过 |
| 2 | 单人落地→开局→死→runover→回基地 | ✅ | runover `cores=5=1*4+floor(6/5)`；回基地 `hp=120 alive=true` |
| 3 | A 倒地不复活，B 清关 A 复活 exp=round(0.7*B.stageExp) | ✅ | revive `exp=15=round(0.7*22)`；A `hp=60=ceil(120*0.5)` |
| 4 | 准备流程 / 房主换模式清 ready / 非房主被拒 | ✅ | 六步全过（见 2.5 验证） |
| 5 | horde 每 5 关 Boss、血×0.85、cores×1.3；onelife 不复活、×1.5 | ✅ | grunt mh=27、第5关Boss、cores=29；onelife cores=8 |
| 6 | 局中新人落基地不下场、下一局带上 | ✅ | C.ig=0 满血不动进度；下一局 C.ig=1 |
| 7 | accounts.json 生成、重启读回、无明文密码 | ✅ | 文件无明文、hash 128 字符、跨重启 cores/up 不变 |
| 8 | 购买：30买atk成、10买败、满级败 | ✅ | 30→5/up=1；`晶核不够`；`已满级` |
| 9 | 重名拒/密码错拒/正确带 meta/session 重启仍可登录 | ✅ | 全部按预期回 msg |
| 10 | 同账号两设备接管、players.size 不变、cores/up 一致 | ✅ | device2 拿 lastToken 接管，size=1，一致 |
| 11 | 两账号局外加成互不影响 | ✅ | X dmg=34（+20），Y dmg=14 |
| 12 | 视野滑块缩放 + 刷新保持 + 手机横屏默认 0.85 | ⚠️ | 代码+审查通过；**真机未点** |
| 13 | v0.6.6 → v0.7.0 | ✅ | game.js `VER`、index.html `#ver` 均已改 |

---

## 第 5 节 · 禁改清单对照 ✅

- 8731 没碰（只 `/healthz` 只读）；测试服 8799/8800 自己起、测完已停、已释放端口。
- 没动 boss 生成/伤害公式、没动 `stageDmg`、没动卡池权重。
- 没加 npm 依赖：存档/密码只用 `node:fs` + `node:crypto`。
- 凭据不进日志：密码/hash/session 从不下发、不打印（机器人脚本只打印 user/meta，不打印密码）。
- 中文只用编辑工具写 UTF-8（没动 PowerShell 5.1 的 Set-Content）。
- 客户端没每帧写 DOM：基地/结算面板在 `meta`/`hub`/`runover` 消息到来时才 `renderHub`，不在帧循环里刷。

---

## 改动文件清单

| 文件 | 改动 |
|---|---|
| `server.mjs` | 第 1 节（倒地/观战/复活/全灭）+ 第 2 节（晶核/账号/升级/基地大厅/模式/协议） |
| `public/game.js` | 登录/基地面板/结算/观战/基地场景/视野缩放 + `VER=v0.7.0` |
| `public/index.html` | `#login`、`#hub`、`#runover`、`#setbtn`、`#setbox`、`#deadnote` 文案、`#ver=v0.7.0` |
| `public/style.css` | 登录 tabs、基地面板、结算、设置、`body.hub` HUD 隐藏、窄屏抽屉 |
| `tools/_audit_server.mjs` | 整份覆盖同步 server.mjs（哈希一致） |
| `tools/_fast_server.mjs` | 同步后仅保留 `stageNeedFor=3` 加速行 |
| `tools/_mk_fast.mjs` | 修正 stageNeedFor 匹配串（随 v0.7.0 的新公式更新） |
| `tools/_t6_*.mjs` | 新增：我的测试机器人脚本（`_t6_helpers` + death/revive/ready/horde/onelife/midjoin/meta/buy/auth/seed/smoke） |
| `tools/data/accounts.json` | 测试产生的存档（28 个测试号，测试服专用，隔离在 tools/ 下） |

**没动**：基础卡与武器数值、卡池权重、`stageDmg`、boss 公式、20Hz 快照字段名、断线座位逻辑、手机摇杆、`_test*.mjs` / `_probe*.mjs`（叶哥的调试残留）。

---

## 收尾 SHA256

| 文件 | 哈希 |
|---|---|
| `server.mjs` | `b8d4c8d046…5329b` |
| `tools/_audit_server.mjs` | `b8d4c8d046…5329b`（与 server 一致 ✓） |
| `tools/_fast_server.mjs` | `e027952f80…59db8`（仅差 stageNeedFor=3） |
| `public/game.js` | `9244030e2e…2e4aa` |
| `public/index.html` | `1df6355ff0…2b1435` |
| `public/style.css` | `42e4b132fa…79253` |

---

## 需要叶哥哥决定 / 待真机

1. **真机**：登录/基地面板/视野滑块/观战相机/基地场景——浏览器表现项只过了代码审查 + 协议层机器人测试，没在真实浏览器点（环境里没有可用的无头浏览器，且本单不许加依赖）。
2. **离线座位计入全灭判定**：按任务单「离线座位也算 players」实现——一个存活玩家断线期间，全队不会结算（等他回来或座位 10 分钟过期）。死掉的玩家断线后本局结算时**不**在 `players` 里，会少拿这一局的晶核（边角情况，任务单没覆盖，先按简单条件实现并写清）。
3. **模式在结算后保留**：回基地后 `mode` 不清空（房主不用每次重选），只在房间重开时重置。任务单只写了「ready 清掉」，没提 mode，我按保留实现。
4. **8731 仍是旧代码**：按交付没重启，等你接手重启后真机验。
5. **`?name=xx` 自动进战场**的 URL 预设已随昵称面板一起移除（现在靠账号登录），需要的话我再补。
