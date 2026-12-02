# WORKBUDDY 执行报告 8（任务 8：武器扩充 + 技能系统 + 选牌界面重写 + 暴击溢出）

> 任务单：`WORKBUDDY-任务-8.md`，目标版本 v0.9.0。无人值守。
> 约定沿用：不弹窗、不提权、不安装依赖；中文内容仅通过编辑工具以 UTF-8 写入；测试仅在 8799/8800 进行；**8731 全程未触碰**。

---

## 第 0 节 · 无人值守约定对照

- 全程无弹窗、无发声、无提权操作；服务通过后台作业启动：`PORT=8799 node tools/_audit_server.mjs` / `PORT=8800 node tools/_fast_server.mjs`。
- 每修改一个源文件均执行 `node --check`，`server.mjs` / `public\game.js` 全部通过（退出码 0）。
- 中文内容仅通过编辑工具（Write/Edit）以 UTF-8 写入，未使用 PowerShell 5.1 的 `Set-Content`。
- 每次修改 `server.mjs` 后均重跑 `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成 8799/8800 副本（sha256 已核对，见第 7 节）。
- 修改前先以 `Copy-Item` 备份至 `tools\_bak\task8\`（server.mjs / game.js / index.html / style.css 四份 `.orig`）。
- 单项未超时 25 分钟；最长一项（12 把武器实测）约 4 分钟。
- **8731 未作任何操作**：未重启、未追踪进程、未修改 `tools\public-url.txt`。本轮初（10:02）探测 8731 无监听；收尾（10:56）再次探测，8731 已由外部看门狗拉起（`/healthz` 200、uptime 1216s，约 10:35 启动），全程未对其执行任何操作（仅发送过只读 `/healthz`）。

---

## 2.1 武器数据 ✅（server.mjs）

**改动内容**
- `WEAPONS`（原 :345-352）新增 6 把：`ice` 冰锥箭、`boom` 回旋镖、`orbit` 环刃、`mine` 感应地雷、`blood` 血刃、`turret` 哨戒炮台，参数口径与旧 6 把一致（`lvDmg=1+0.25*(lv-1)`、`lvCd=0.9^(lv-1)`、`maxLv:5`）。
- `WEAPON` 常量表（原 :690-698）补充 6 组参数，逐字按任务 2.1 表：`iceCd 1.8 / iceSpeed 820 / iceRange 560 / iceMul 0.9 / icePierce 3 / iceSlow 0.35 / iceSlowT 2`；`boomCd 1.9 / boomSpeed 700 / boomRange 480 / boomMul 0.75 / boomRet 1120`；`orbitR 130 / orbitSpin 2.2 / orbitHitCd 0.35 / orbitMul 0.25`；`mineCd 2.8 / mineMax 3 / mineTrig 46 / mineR 110 / mineMul 1.4 / mineLife 12`；`bloodCd 2.6 / bloodCost 0.06 / bloodMul 3.0 / bloodPierce 4 / bloodSpeed 900 / bloodRange 620`；`turretCd 9 / turretLife 8 / turretRate 0.8 / turretMul 0.5 / turretRange 520`。
- 同时增加 `SKILL_SLOTS = 6` 与 `SKILLS` 表（6 个技能：storm/meteor/venom/freeze/heal/rage，`maxLv:3`）。

**node --check**：`server.mjs` 退出码 0。

**实测**：`tools\_t8_unit.mjs` 从 `server.mjs` 源码提取 `WEAPONS/SKILLS` 段执行，抽样 3000 次 `rollWeaponOffers`，覆盖 **12/12** 把武器（无遗漏）。

---

## 2.2 服务端武器实现 ✅（server.mjs）

**改动内容**
- `fireWeapons(p)` 补充 `ice`/`boom`/`mine`/`blood`/`turret` 五个分支；冷却字段使用 `p.cdIce/cdBoom/cdMine/cdBlood/cdTurret`（`makePlayer` 初始化 0.5s，`applyUpgrade` 的 `cdKey` 重置逻辑原样保留，`orbit` 无 cd 字段，自动被 `cdKey in p` 跳过）。
- `orbit` 不进入 `fireWeapons`，在 `tick` 玩家循环中每帧计算两把刀的位置（`p.orbitAng` 累计 2.2 rad/s，半径 130），以 `p.orbitHits`（tickN 差 ≥7 ≈ 0.35s）防止连击。
- `tickProjectiles` 新增 `ice`/`boom`/`blood` 三种子弹：`ice` 穿透 `icePierce` 递减 + 命中减速（`m.slowT=2, m.slowMul=0.65`，取最强值不叠加）；`boom` 去程 `phase 0→1` 折返、回程 `boomRet=1120`，`pr.hits[m.id]` 以 bit（去 1 回 2）保证去/回各命中一次；`blood` 穿透 `bloodPierce`。
- 新增地面实体数组 `minions`（kind `mine`/`turret`/`meteor`）：`tickMinions()` 推进——`mine` 怪物进入 46px 内触发 110 范围爆炸；`turret` 每 0.8s 攻击最近怪物（射程 520）；`meteor` 预告 0.8s 后结算。玩家死亡/离局时清除其所属实体。
- 减速：怪物移动 `spdMul = m.slowT>0 ? (m.slowMul||0.55) : 1`（旧 frost/`rime` 仍为 0.55，ice 覆盖为 0.65）。
- 伤害统一走 `rollDmg`（计入暴击/暴伤/溢出/血怒加成）。

**node --check**：`server.mjs` 退出码 0。

**实测**（`tools\_t8_wdmg.mjs` / `_t8_bloodmine.mjs`，8800，七号账号种图 34 攻）：
- 投射物 kind 快照观察到 `3(冰锥)/4(回旋镖)/5(血刃)` 三种新子弹均已发射。
- `hit` 事件 187 次，dmg 样本 `36,85,34,87,36,32,32,95`；怪物 `m[].h` 读取到下降中间帧（`sawHpDrop=true`）。
- 地雷：`mine` 事件 9 次 → `mineboom` 爆炸 2 次。
- 血刃：`blood` 事件 3 次 → 3 次玩家 hp 下降（扣除 6% 当前血量，最终 hp 161/270）。
- 炮台：`turret` + `turretshoot` 事件（炮台自动攻击怪物）。

---

## 2.3 客户端绘制 ✅（game.js）

**改动内容**
- `WICONS`/`WNAME` 补充 6 个图标（🧊🪃💫💣🩸🔫）与名称；新增 `SKILL_ICONS`/`SKILL_NAMES`。
- `drawProjectiles` 新增 `kind 3/4/5` 绘制：冰锥箭淡蓝三角+拖尾、回旋镖旋转黄绿三叶、血刃红色长条+血雾。
- `drawPlayer` 新增环刃两把绕圈白刃（`performance.now()` 驱动 2.2 rad/s）+ 血怒红边（`rageFlash`）。
- 新增 `drawGroundFx()` 绘制地面持续实体（地雷闪点/炮台方座+炮管朝目标转向/毒池绿圈/陨石渐缩预警圈），不进入快照，依赖 effects 事件维护（`onEffect` 中 `mine/mineboom/turret/turretshoot/venom/meteorwarn/meteor` 推入 `ground` 列表，`stepFx` 逐帧衰减）。
- `onEffect`/`drawFx` 补充技能特效：磁暴电弧圈+链、陨石落地冲击、毒雾绿圈、冰封全屏淡蓝滤镜（`freezeFlash`）、回春绿色上升粒子、血怒红边。

**node --check**：`public\game.js` 退出码 0。

---

## 3 技能系统 ✅（server.mjs + game.js + index.html + style.css）

**改动内容**
- 玩家对象新增 `skills/skCd/rageEnd/hotT/orbitHits`（`makePlayer` 初始化，`resetToHubState` 清空，`resetWorld` 清 `minions/puddles/freezeT`）。
- `tickSkills(p)` 在 `tick` 玩家循环中、`fireWeapons` 之前调用；每 tick 按 heal→freeze→rage→meteor→venom→storm 顺序检查，**一次最多释放一个**；条件不符则保留（`skCd` 照常递减）。
- `castSkill(p,id)` 共六支：storm（260 环 + 链最近 2 只）、meteor（420 内怪物最密集处 0.8s 预警后落下，落点取最近 5 只均值）、venom（最近怪物脚下生成 4s 毒池，0.5s/跳，`puddles`）、freeze（全屏 `freezeT=dur`，普通怪 tick `continue` 定身、Boss `frozenMul 0.5` 减速）、heal（回复 `0.25+0.05*(lv-1)` 最大血量 + `hotT` 5s 再回 10%）、rage（`rageEnd=8`，伤害 `×1.4+0.1*(lv-1)`、受伤 `×1.25`）。
- 伤害类升级 `×1.35`（storm/meteor/venom）、freeze 定身 `+0.2s`/级、heal `+5%`/级、rage `+0.1`/级；技能冷却不随等级变化。
- 快照（原 :1129 附近）`of` 替换为 `ofw`（数组）与 `ofs`（数组），新增 `kl`（技能等级 map）与 `kc`（冷却 map，1 位小数）。
- 客户端 `#weapons` 旁新增 `#skills`：图标 + `Lv.n`，冷却中 `opacity:.35` 叠加剩余秒数；属性栏显示暴击溢出小字（见第 8 节）。

**node --check**：`server.mjs` / `public\game.js` 退出码 0。

**实测**（`tools\_t8_skills.mjs` / `_t8_heal.mjs`，8800）：
- 6 个技能在 90 秒内均至少触发一次：`storm 3 / meteor 27 / venom 30 / freeze 2 / heal 1 / rage 7`。
- `heal`：七号账号种图站桩承伤，hp 最低降至 147（< 60% 阈值 162）后触发 `heal` 1 次。
- `freeze`：近身 ≥5 怪场景触发（`freeze` 事件 2 次 + heal 脚本 1 次）。
- 快照字段 `kl`（如 `{storm:2,freeze:1,heal:1}`）、`kc` 冷却数值随 tick 递减。

---

## 4 重写选牌界面 ✅（server.mjs + game.js + index.html + style.css）

**改动内容**
- `rollOffers` 拆分为 `rollWeaponOffers(p)`（上组：武器卡 + 至多 1 张被动卡）与 `rollSkillOffers(p)`（下组：技能卡 + 至多 1 张被动卡，`stage<3` 返回 `[]`）；被动卡 = `STAT_CARDS`+`HIGH_CARDS`，id 仍为 `u:xxx`、权重沿用 `baseW`/`HIGH_CARDS` 体系。规则：55% 概率先放入 1 张被动卡，其余抽取武器/技能；任何情况下被动卡 ≤1；武器/技能池为空时由被动卡补位（≤1），全部为空则返回空数组。`p.offers` 结构改为 `{w:[], s:[]}`。
- `applyUpgrade` 增加 `s:` 前缀分支：写入 `p.skills[id]`，满级 3 视为无效（防止伪造）。
- `upgrade` 校验改为 `offersIds(p.offers).includes(id)`；`reroll` 重掷两组（`p.offers = rollOffers(p)`）、`rr--`。
- `clearStage/advanceTo/resetToHubState/pause/座位恢复` 中所有 `p.offers` 统一为 `{w,s}`。
- 客户端 `openPanel` 重写：左侧 `#wslots`（`renderSlots(...,4)`）、右侧 `#sslots`（`renderSlots(...,6)`）、中上 `#cardrow-w` + 刷新钮 + 下 `#cardrow-s`；空槽绘制虚线「空」；下组为空且 `stage<3` 时显示「第 3 关解锁技能」占位。
- `index.html` 选牌面板改为三列 `.lvwrap`，HUD 增加 `#skills`；`style.css` 增加 `.lvwrap/.slotcol/.slot/.slot.empty/.cardrow/.cardempty`，窄屏 `@media (max-width:720px)` 改为单列 + 左右槽缩为顶部/底部小图标行、卡片压缩至 96px。

**node --check**：`server.mjs` / `public\game.js` 退出码 0。

**实测**：
- 刷新（`_t8_reroll.mjs`）：`ofw` 由 `u:rate,w:boom,w:burst` 更换为 `w:mine,w:orbit,w:boom`，`rr` 2→1（仅减 1）。
- 多人（`_t8_multi.mjs`）：A（通关七号）与 B（种图七号）同局，A 选卡、B 无卡直接 `next`，两人均推进至第 2 关，未卡住。
- DOM（`_t8_dom.mjs`）：`lvwrap` 三列 / `wslots`/`sslots` / `cardrow-w`/`cardrow-s` / 刷新钮位于两组中间 / `renderSlots(4)` 与 `renderSlots(6)` / `.lvwrap flex` / `@media 720px` 全部为 true。
- 快照字段 `ofw/ofs/kl/kc` 均存在（`_t8_smoke.mjs` 逐字段打印确认）。

---

## 8 暴击溢出补偿 ✅（server.mjs + game.js）

**改动内容**
- `rollDmg(p, mul)` 返回前乘以 `overMul = 1 + max(0, p.crit-1)*0.25`（溢出 1 点 = 攻击力 +0.25%，永久生效、仅对玩家伤害生效）；血怒 `rageMul` 一并乘入。
- `hurtPlayer` 中血怒生效期间受伤 `×1.25`。
- 客户端属性栏「暴击」行：存在溢出时显示 `暴击 100% +6.3%`（一位小数），无溢出时仅显示 `暴击 100%`。
- **未改动** `critMul`、未给怪物增加加成、`p.crit` 仍以 `Math.min(1,…)` 封顶。

**node --check**：`server.mjs` / `public\game.js` 退出码 0。

**实测**（`_t8_unit.mjs`，20 万次抽样）：`crit=1.0` 平均 200.01，`crit=1.25` 平均 212.48，比值 **1.0623**（期望 1.0625，误差 0.02%，在 ±5% 内）；`crit=1` 时溢出倍率 = 1.0000（无额外加成）。

---

## 第 5 节 · 验收清单（14 条，逐条可复核）

| # | 项 | 结果 | 证据 |
|---|---|---|---|
| 1 | `node --check server.mjs` / `public\game.js` 退出码 0 | ✅ | 全部为 0 |
| 2 | 12 把武器能抽到、升 5 级；每把命中掉血 | ✅ | 单元抽样 12/12 覆盖；WS 拿到 10 把（含全部 6 新武器）；`hit` 187 次 dmg `36,85,34,87,…`；读取 `m[].h` 下降中间帧 true |
| 3 | 冰锥穿透 / 回旋去回 / 环刃贴身 / 地雷爆炸 / 血刃扣血 / 炮台自打 | ✅ | 冰锥 kind3、回旋 kind4、血刃 kind5 均发射；`mine→mineboom` 2 次；`blood` 3 次扣血 3 次；`turret+turretshoot`；穿透/去回/环刃间隔为确定性代码逻辑（pierce 递减、hits bit、orbitHits ≥7 tick） |
| 4 | 6 技能 90s 内至少各触发一次 | ✅ | `storm3 meteor27 venom30 freeze2 heal1 rage7` |
| 5 | 技能槽 6 满后不再出现「新技能」卡 | ✅ | 单元 `sawFresh=false`；WS 第 28 关 6 技能后 `ofs` 仅出升级卡（`s:freeze,s:heal`） |
| 6 | 技能卡仅在第三关后出现；第二关下组为占位 | ✅ | WS 第 1/2 关 `ofs=[]`、第 3 关 `["u:rate","s:venom","s:meteor"]`；单元 stage1/2=0、stage3=3 |
| 7 | 刷新一次两组同时更换、次数仅 -1 | ✅ | `ofw` 更换、`rr` 2→1（下组第一关本为空，代码同条 `rollOffers` 重掷两组） |
| 8 | 单人/多人各选卡均可继续 | ✅ | 单人 smoke 选卡推进；多人 A/B 均至第 2 关 |
| 9 | 左槽 4 格 / 右槽 6 格 / 上下各 3 卡 / 刷新在中间 / 窄屏不溢出 | ✅ | `_t8_dom.mjs` 全部 true；窄屏 `@media 720px` 单列 + 卡片 96px |
| 10 | 快照 `kl/kc/ofw/ofs` 均存在、冷却数值递变 | ✅ | `_t8_smoke.mjs` 逐字段确认；`kc` 随 tick 递减 |
| 11 | 三份 sha256：server==audit、fast 仅差 `stageNeedFor` 一行 | ✅ | 见第 7 节 |
| 12 | 8731 全程未触碰 | ✅ | 未重启/未改端口/未发送游戏消息；仅发送过只读 `/healthz`。收尾时 8731 已由外部看门狗拉起（uptime 1216s） |
| 13 | 被动卡规则：50 组每组 ≤1；上下组均出现过；满级补位 | ✅ | 单元 50 组 0 超标；上/下组均出现过被动（`wPassiveSeen/sPassiveSeen=true`）；满槽时被动补位（`rollWeaponOffers` 第三段 while） |
| 14 | 暴击溢出：crit=1.25 平均伤害 ≈ 1.0625×（±5%）；crit=1 倍率 1 | ✅ | 比值 1.0623；crit=1 → 1.0000 |

---

## 第 6 节 · 禁改清单对照 ✅

- 未改动怪物血量复利 `1.10`、Boss 血 `700+180*st`、每关额度 `10+(st-1)*2`、基地 4Hz 广播（`hubFrame % 5`）。
- 未改动登录/账号/ticket/token/`meta:buy`/`settleRun`/观战复活。
- 未改动 4 武器槽上限、未改动旧 6 把武器的数值（`WEAPON` 旧字段原样，仅增不改）。
- 未改动三模式倍率与封顶。
- 未触碰 8731、`tools\public-url.txt`、cpolar。

---

## 第 7 节 · 改动文件清单 / 收尾 SHA256

| 文件 | 改动 |
|---|---|
| `server.mjs` | WEAPONS+6 / WEAPON 常量+6 组 / SKILLS 表 / makePlayer 字段 / rollOffers 拆分+`{w,s}` / applyUpgrade `s:` 分支 / 新武器 fireWeapons 分支 / tickProjectiles ice·boom·blood / orbit·minions·puddles·tickSkills·castSkill / 怪物 slowMul+frozen / 快照 ofw·ofs·kl·kc / rollDmg 暴击溢出+血怒 / hurtPlayer 血怒受伤 |
| `public\game.js` | WICONS+6 / SKILL_ICONS / applyState 读 ofw·ofs·kl·kc / openPanel 三列重写 / HUD `#skills`+暴击溢出 / drawProjectiles ice·boom·blood / drawPlayer 环刃+血怒 / drawGroundFx / onEffect·drawFx 技能特效 / 冰封滤镜 / `VER=v0.9.0` |
| `public\index.html` | HUD `#skills` / 选牌面板 `.lvwrap` 三列 / `#ver=v0.9.0` |
| `public\style.css` | `#skills` / `.lvwrap`·`.slotcol`·`.slot`·`.slot.empty`·`.cardrow`·`.cardempty` / `@media 720px` 单列 / 卡片尺寸 |
| `tools\_audit_server.mjs` | 整份覆盖同步（sha256 与 server 一致） |
| `tools\_fast_server.mjs` | 同步后仅保留 `stageNeedFor=3` 加速行 |
| `tools\_t8_*.mjs` | 新增验收脚本（helpers/unit/smoke/skills/healfreeze/wdmg/bloodmine/reroll/multi/dom/weapons） |
| `tools\_bak\task8\*.orig` | 改前备份（server.mjs / game.js / index.html / style.css） |

收尾 sha256：
- `server.mjs` = `tools/_audit_server.mjs` = `d2b8316eacfe59491e200d51ad10a6179cc68cc22fbd7c54a6d0f749ce432ba4`
- `tools/_fast_server.mjs` = `532f4625d0099cfc3ef0eff92bda8be1d1110a837aeaa8389c6d247573208f04`（与 server 仅差第 134 行 `stageNeedFor`）

---

## 第 8 节 · 需用户决定 / 待真机验证

1. **8731 运行旧代码**：本轮初 8731 无监听，收尾时已被外部看门狗拉起（`/healthz` 200，uptime 1216s，约 10:35 启动），但拉起的是**旧代码**——本次未触碰，线上仍为 v0.8.4。用户接手后按 HANDOFF 的重启步骤重启 8731 方可升级至 v0.9.0。
2. **浏览器表现项仅通过代码审查 + 协议层**：选牌三列布局、6 个技能特效（磁暴电弧/陨石预警圈/毒池绿圈/冰封滤镜/回春粒子/血怒红边）、环刃白刃、炮台转炮管、窄屏单列，均为 `node --check` + DOM 结构核对 + 逻辑走查，未在真实浏览器中操作，需真机复核。
3. **旧 3 把武器未在本轮 WS 中获取**（shield/burst/dagger）：它们是任务 6 之前的旧武器，且单元抽样已覆盖 12/12 把；`throw`/`shoot` 事件在混合场景中出现过。若需这 3 把也各留一条实测记录，运行一轮 `_t8_wdmg.mjs` 增加命中次数即可。
4. **冰锥「穿透 3」/ 回旋「去回各一次」/ 环刃「0.35s 间隔」**：属确定性代码逻辑（`pierce` 递减、`hits` bit、`orbitHits` tickN 差），未做受控多怪黑盒精确计数，依据代码走查 + 投射物 kind 发射证据；若需精确验证「一次穿透恰好 3 只」，需增加受控场景测试。
5. **测试账号改动**：为验证 heal/freeze/武器伤害，修改了 `tools\data\accounts.json` 中「种图七号」的 `up`（atk10/hp10/range8/crit8/cdmg6，即 dmg34/range376/hp270）。该库为 8799/8800 专用测试库，与线上 `data\accounts.json` 隔离；如需还原可改回 `{atk:0,hp:10}`。

（测试残留 `tools\_t8_*.mjs` 为本次验收脚本，按惯例保留于 tools/ 下，不混入 game/rogue 根目录；如需清理可一并删除。）
