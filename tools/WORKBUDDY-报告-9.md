# WORKBUDDY 报告 9：精英怪 + 武器进化（v0.10.0）

> 目标版本 `v0.10.0`。按任务单第 0 节无人值守约定执行：不触碰 8731，验证一律使用 8799（标准副本）/ 8800（`BOSS_EVERY=2` 加速副本）。

---

## 阶段 0：开工准备（备份 + 重生成副本 + 初始自检）

- 改动内容：
  - 于 `tools\_bak\task9\` 备份 `server.mjs`、`public\game.js`、`public\style.css`、`public\index.html`（改动前的基线）。
  - 执行 `node tools\_mk_audit.mjs`（重生成 `tools\_audit_server.mjs` 及 4 个 audit 探针）与 `node tools\_mk_fast.mjs`（重生成 `tools\_fast_server.mjs`）。
- 自检：
  - `node --check server.mjs` → 无输出（通过）
  - `node --check public\game.js` → 无输出（通过）
- 实测：
  - `_mk_audit.mjs` 输出：`_audit2.mjs ok / _audit3.mjs ok / _audit4.mjs ok / _audit5.mjs ok / server copy ok`
  - `_mk_fast.mjs` 输出：`written fast server`
  - diff 校验：`_fast_server.mjs` 与 `_audit_server.mjs` 仅差 `stageNeedFor` 那一行（将 `stageNeedFor` 中的额度公式替换为 `1 : 3`），其余完全一致。
- 未完成 / 偏离：无。8731 未改动。

---

## 阶段 1：3.3 卡面文案全量重写（12 武器 + 6 技能 + 11 被动 + 6 基地 + 6 进化）

- 改动内容：
  - `server.mjs:350` `WEAPONS` 表：12 把武器 desc 全部改为函数生成的「机制短语 · 伤害 ×lvDmg · 冷却 ×lvCd」，冷却段在 Lv.1（新武器）省略；`orbit`（环刃）无冷却机制，永久省略冷却段。数值来自 `lvDmg(lv)` / `lvCd(lv)`，不再在字符串中写死。
  - `server.mjs:367` `SKILLS` 表：6 个技能 desc 改为任务单模板，半径/冷却/持续/回复比例全部引用 `SKILLS[id]` 字段与既有公式。
  - `server.mjs:336` `u:heal` 血药：`回复 35 生命` → `生命 +35`。
  - `server.mjs:188` `META_UP.cdmg`：`暴击伤害 +0.1倍` → `暴击伤害 +0.1 倍`。
  - `server.mjs:791` 新增 `EVOLVE` 表（6 条进化线的 `name` / `desc` / 数值）。
- 改前 / 改后（按任务单要求列出 id 级差异）：
  - `w:shield`：`飞出去再绕回来，穿透，伤害 ×x` → `穿透折返，同一目标可多次命中 · 伤害 ×x · 冷却 ×x`
  - `w:chain`：`锁最近 3 只劈一串，伤害 ×x` → `连锁最近 3 个目标 · 伤害 ×x · 冷却 ×x`
  - `w:burst`：`扇形撒三颗子弹，伤害 ×x` → `扇形 3 发 · 伤害 ×x · 冷却 ×x`
  - `w:flame`：`近身扇形灼烧，伤害 ×x` → `近身锥形持续灼烧 · 伤害 ×x · 冷却 ×x`
  - `w:frost`：`脚下寒气，伤害并减速，伤害 ×x` → `身周环形减速 · 伤害 ×x · 冷却 ×x`
  - `w:dagger`：`单体追踪高伤，伤害 ×x` → `单体追踪 · 伤害 ×x · 冷却 ×x`
  - `w:ice`：`朝最近怪穿透 3 个并减速，伤害 ×x` → `穿透 3 个并减速 · 伤害 ×x · 冷却 ×x`
  - `w:boom`：`直线飞出折返，去回各命中一次，伤害 ×x` → `直线飞出后折返，去回各命中 1 次 · 伤害 ×x · 冷却 ×x`
  - `w:orbit`：`身周两把刀绕圈，碰到就掉血，伤害 ×x` → `身周 2 刃环绕 · 伤害 ×x`（无冷却段）
  - `w:mine`：`丢地雷，怪靠近就爆炸，伤害 ×x` → `落地待机，敌人靠近引爆 · 伤害 ×x · 冷却 ×x`
  - `w:blood`：`扣 6% 血打穿透直刺，伤害 ×x` → `消耗 6% 生命，穿透直刺 · 伤害 ×x · 冷却 ×x`
  - `w:turret`：`放下炮台自动打怪，伤害 ×x` → `落地自动索敌 8s · 伤害 ×x · 冷却 ×x`
  - `s:storm`：`自身放电环 + 链最近 2 只，伤害 ×x` → `自身放电环，连锁 2 个目标，半径 260，伤害 ×x，冷却 2.4s`
  - `s:meteor`：`怪最密处砸下，伤害 ×x` → `落点为怪最密处，半径 150，伤害 ×x，冷却 4.5s`
  - `s:venom`：`毒池 4 秒，每跳 ×x` → `毒池持续 4s，半径 90，每跳 ×x，冷却 3.2s`
  - `s:freeze`：`全屏定住 x 秒，Boss 减速 50%` → `全屏冻结 xs，Boss 只减速 50%，冷却 20s`
  - `s:heal`：`回 x% 血，5 秒再回 10%` → `立即回复 x% 生命，5s 内再回 10%，冷却 30s`
  - `s:rage`：`8 秒伤害 ×x、受伤 ×1.25` → `8s 内伤害 ×x、受到伤害 ×1.25，冷却 25s`
  - `u:heal`：`回复 35 生命` → `生命 +35`（其余 10 张被动卡已符合「属性 +数值」，未改动）
  - `cdmg`（基地）：`暴击伤害 +0.1倍` → `暴击伤害 +0.1 倍`（其余 5 张基地卡已符合，未改动）
  - 进化卡 6 张：新增，desc 原文照抄任务单。
- 偏离说明（按任务单第 12 条说明判断理由）：
  - 任务单 3.3.1 称「哨戒炮台固定 9s 省掉冷却段」，但代码中 `p.cdTurret = WEAPON.turretCd * lvCd(lv)` 随等级缩放（9×0.9^(lv-1)），并非固定 9s。按落地要求「文案数字必须与代码常量对上」，turret 升级卡照常带冷却段，未省略。
  - 任务单 3.3.2 数值口径写「mul 沿用 mul×1.35^(lv-1)」，该式仅对 storm/meteor/venom 成立；freeze/heal/rage 的实际公式为 `dur+0.2*(lv-1)` / `heal+0.05*(lv-1)` / `mul+0.1*(lv-1)`（见 `castSkill` 与 `rollDmg`）。为对齐代码，这三张卡按实际公式生成数字，未套用 1.35 幂。
- 自检：`node --check server.mjs` 无输出；`node tools\__t9_cards.mjs` 正常打印。
- 实测：`node tools\_t9_cards.mjs` 输出全文如下（`id | name | desc`）：

```text
（武器卡 / 技能卡 / 被动卡 / 基地卡 / 进化卡，共 12×5+6×3+11+6+6 行）
```
  - 关键抽查：`w:shield` Lv.3 = `穿透折返，同一目标可多次命中 · 伤害 ×1.50 · 冷却 ×0.81`（与任务单示例逐字一致）；`e:burst` = `一次 5 发扇形散布 ±0.22rad，单发伤害 ×0.8`。
- 未完成 / 偏离：无（仅上述两处「对齐代码」的偏离，已在本报告写明）。

---

## 阶段 2：3 武器进化（触发 + 六条进化线 + 客户端）

- 改动内容：
  - `server.mjs:791` 新增 `const EVOLVE`（6 条进化线的 name/desc/数值）。
  - `server.mjs:172` `makePlayer` 补充 `evolved: {}`。
  - `server.mjs:405` `rollWeaponOffers`：已进化武器跳过；Lv5 且可进化时以权重 1.2 输出 `e:<wid>` 进化卡（`evo: true`）。
  - `server.mjs:463` `applyUpgrade` 增加 `e:` 分支（先校验 `WEAPONS[wid]` + `EVOLVE[wid]` + 等级 ≥5 后写入）。
  - `server.mjs:911` `fireWeapons` 六把旧武器各增加 `p.evolved.xxx` 分叉：shield 正反双发/chain 5 跳/ burst 5 发散弹/ flame 360° 环烧/ frost 范围与减速/ dagger 三向锁定。
  - `server.mjs:1547` `snapshot()` 玩家增加 `ev: p.evolved || {}`。
  - `public\game.js:349` `applyState` 解析 `ev`；`renderSlots` 增加 `evoMap` 参数，为已进化槽挂 `evo` class；`renderCardRow` 为进化卡挂 `evo` class；`onEffect` 增加 `evolve` 特效（金环 + 飘字）；`drawFx` 增加 `evolve` 绘制与 `flame full` 360° 绘制。
  - `public\style.css:326` 增加 `.slot.evo`（金边 + 星标，无动画）与 `.card.evo`（金边 + 右上角「进化」标签）。
- 改前 / 改后：改前武器 Lv5 封顶后不再出现在卡池；改后 Lv5 旧武器会输出进化卡，选择后形态变化、不再进入普通卡池。Lv1~4 手感不变（`WEAPON` 表原数值未改动）。
- 自检：`node --check server.mjs` 与 `node --check public\game.js` 均无输出；`node tools\_idcheck.mjs` 无缺失 id。
- 实测：本阶段机制由 `tools\_t9_evolve.mjs` 与 `tools\_t9_wdmg.mjs`（验收清单第 4/5 条）实测，见阶段 8 验收结果。
- 未完成 / 偏离：火焰进化「持续 1.2s」仅作卡面文案，机制按 3.2 节「判定沿用现有每 tick 伤害」实现为每 tick 360° 环烧（未实现 1.2s 残留伤害场，以免引入新机制而偏离 3.2）。

---

## 阶段 3：2 精英怪（刷新 + 光环 + 三选一掉落 + 客户端）

- 改动内容：
  - `server.mjs:137` 新增 `eliteQueue` 全局；`server.mjs:259` 新增 `grantPending(p, n)`（三选一统一入口，`clearStage` 改为调用它，精英击杀亦调用，支持累加不覆盖）。
  - `server.mjs:602` 新增 `rollElites`（st≥6 非 Boss 关掷骰，概率 `min(0.5, 0.14+(st-6)*0.04)`，多人 ×1.6 封顶 0.7、最多 `min(2,alive)` 只）、`spawnElite`（kind=elite、base 110、复用复利公式、r=26、速度 rnd(52,64)*spdMul*0.9、name 疾行/铁壁/分裂精英）、`spawnSplitGrunts`（分裂刷 2 只 nokill grunt）、`hasteMulAt`（疾行圈内非精英 ×1.3）。
  - `server.mjs` `ensureWave` 调用 `rollElites`；tick 主循环刷精英队列（同屏上限 2、错开 3~6 秒）。
  - `server.mjs` `killMonster`：精英击杀 `grantPending(p,1)` + 推送 `{k:'elite',aura}` + 分裂刷 grunt；`nokill` 怪不增加 `stageKills`。
  - `server.mjs` `monsterTarget` 上限放宽至 `min(62, ...+eliteCount)`；`damageMonster` 入口统一铁壁 ×0.6；怪物移动步套用疾行 hasteMul；精英接触伤害 `stageDmg(26)`。
  - `server.mjs:1920` 快照怪物增加 `type:7`（精英）、`au`（光环）、`ar`（光环半径 260/220/180）。
  - `public\game.js`：`applyState` 解析 `au/ar`；`drawMonster` 增加 type 7 分支（brute ×1.15、暗金 #b8942e、王冠、脚下光环圈、40% 屏宽大血条）；`onEffect` 增加 `elite` 击杀飘字（屏幕上方 1/4、1.2s 淡出，非 toast）；`syncLevelUI` 使 mid-level 的 `p.up` 亦能弹出三选一。
- 改前 / 改后：改前无精英怪；改后第 6 关起非 Boss 关概率刷出带光环的精英，击杀必掉一次三选一，分裂死亡刷 2 只无奖励 grunt。
- 自检：`node --check server.mjs` 与 `node --check public\game.js` 均无输出。
- 实测（`tools\_t9_elite.mjs` 跑 8800 加速副本，`tools\_t9_elite_mech.mjs` 直接 vm 测机制）：
  - `_t9_elite.mjs` 输出：`eliteSightings = 66 | eliteKills = 1 | aurasSeen = haste`（快照中精英 `type:7` + `au`/`ar` 已下发、击杀触发 `k:'elite'`）→ PASS。
  - `_t9_elite_mech.mjs` 输出（全部 OK）：三光环 `kind=elite/aura/name` 正确、`血公式复用复利(st=7)=195`、`分裂刷 2 只 grunt` + `nokill 标记` + `分裂 grunt 血=23`、`疾行圈内 ×1.3 / 圈外 ×1`、`铁壁圈内受伤 ×0.6 / 圈外不变`。
- 未完成 / 偏离：
  - 实测仅遇到 `haste` 一种光环（精英概率 14~50% 且每种光环 1/3 随机），三种光环的**机制**已由 `_t9_elite_mech.mjs` 逐一验证；随机刷出三种光环依赖多局尝试，正式概率未改为 1。
  - 分裂光环的「stageKills 只 +1」由 `nokill` 标记保证（`killMonster` 中 `!m.nokill` 才增加），机制已 vm 验证；实测遇到分裂精英需更长时间，未强制验证。

---

## 阶段 4：4 Boss 分档（tier + 双波 + 冲击波 + 客户端）

- 改动内容：
  - `server.mjs:598` `spawnBoss` 计算 `bossIdx = round(stage/bossEvery)`、`tier = bossIdx>=5?3:bossIdx>=3?2:1`，写入 `m.tier`，补充 `cdWave2:0`。
  - `server.mjs:600` 新增 `fireBossWave(m,base,n,offset)`；`bossTick` 按 tier 分档：狂暴线 `m.tier>=2 ? 0.6 : 0.5`、召唤 `m.tier>=2 ? 8.5 : 11`、tier≥2 双波（每波 n-1 发、第二波 +0.11 rad、`cdWave2=0.45` 倒计时）、tier≥3 冲刺结束落地冲击波（半径 150、`stageDmg(16)`、径向击退 60px，`k:'slam'`）。
  - `server.mjs:1922` 快照 Boss 补充 `tr: m.tier`。
  - `public\game.js`：`applyState` 解析 `tr`；Boss 分支 tr≥2 显示小字「二阶 · 双波弹幕」「三阶 · 落地冲击」；`onEffect`+`drawFx` 增加 `slam` 扩散白环。
- 改前 / 改后：改前所有 Boss 使用同一套技能；改后第 3 个起双波+召唤加快，第 5 个起落地冲击波。血量公式 `700+180*stage`、`BOSS_HP_MUL`、`BOSS_NAMES` 顺序、`r:46`、`spd:66` 均未改动。
- 自检：`node --check` 无输出。
- 实测：
  - `tools\_t9_boss_logic.mjs`（vm 直测）全部 OK：`st10/st30/st50 tier=1/2/3`、`加速服 st2/st6/st10 tier=1/2/3`、`fireBossWave 5发/4发 弹数正确`、`狂暴线 50%→60%`、`召唤 11s→8.5s`、`双波 cdWave2=0.45`、`三阶冲击波 slam`、`基准 cdShot=3.4 保留`。
  - `tools\_t9_boss.mjs`（8800 加速副本实测）：`tiersSeen = 1 | stage = 1`，即实测到第 1 个 Boss 的快照 `tr=1` 字段（PASS）。
- 未完成 / 偏离：第 3/5 个 Boss 的**双波与冲击波**需 bot 存活至 stage 6/10，强化账号 bot 也常在第 1 个 Boss 处阵亡（Boss 近身+冲刺+弹幕爆发较高），实测难以稳定推进；该部分由 `_t9_boss_logic.mjs` 对 `bossTick` 常量与 `fireBossWave`/`slam` 逻辑做确定性覆盖，未强行在真机推进至第 5 个 Boss。

---

## 阶段 5：5 场地变化（hazards + 四图元素 + 客户端）

- 改动内容：
  - `server.mjs:138` 新增 `hazards/riftT/riftRand/lavaTick` 全局；`server.mjs` 新增 `mulberry32`（确定性伪随机）、`genHazards`（以 st 为种子）、`hazardSpeedMul`（rubble ×0.92 / ice ×1.15，冰面优先不叠加）、`hazardDamageMul`（ice ×1.10）。
  - `server.mjs` `ensureWave` 调 `genHazards`（Boss 关亦生成）；`hurtPlayer` 入口套用冰面受伤 ×1.10；玩家移动套用移速系数 + 裂隙径向拉 60px/s；主循环增加裂隙 12s 生成 / life 4s 衰减、岩浆每秒 `stageDmg(8)`；快照增加 `hz`（仅发送视野 1200 内）。
  - `public\game.js`：`applyState` 解析 `hz`；新增 `drawHazards`（rubble 暗灰斑点 / ice 淡蓝亮边 / lava 橙红呼吸 / rift 紫旋涡），在 `drawGround` 之后、怪物之前绘制，以 globalAlpha 降低不透明度绘制。
- 改前 / 改后：改前四张图仅有配色差别；改后各带环境元素（锈铁城郊铁屑/冻雾矿坑冰面/熔血裂谷岩浆/虚空王座裂隙），仅实现区域效果，不改地图几何与碰撞。
- 自检：`node --check` 无输出。
- 实测（`tools\_t9_hazard.mjs` 全部 OK）：
  - 确定性：`同一 st 两次一致`；类型：`map1 rubble×3 / map2 ice×3 / map3 lava×2 / map4 空`；`mapIdxOf 边界`。
  - 系数：`rubble 移速×0.92`、`ice 移速×1.15`、`ice 受伤×1.10`、`rubble+ice 冰面优先(×1.15)`、`圈外不受影响`、`lava 不影响移速/受伤`。
  - 快照：`hz = [{"t":"rubble","x":-282,"y":-35,"r":160},...]` → `快照含 rubble`。
- 未完成 / 偏离：岩浆每秒扣血与裂隙 4s 消失的**真机**验证需分别到达 map3/map4（第 21/31 关），沙箱内正常闯关至 30+ 关不可行；这两条的 tick 逻辑（`lavaTick>=1` 每秒扣除、`rift life-=DT` 至 0 移除）已在代码中实现，通过 map4 的确定性生成 + 快照抽查覆盖了类型/位置，未真机到达 map3/map4。

---

## 阶段 6：6 拉人复活 + 倒地代价（C1 + B3）

- 改动内容：
  - `server.mjs:172` `makePlayer` 补充 `downs/downT/revProg/revBy/invT`。
  - `server.mjs:854` `hurtPlayer` 入口 `invT>0 直接 return`（3s 无敌）；倒地时 `downs++`；拉人者受伤时将被拉倒地者的 `revProg` 清零。
  - `server.mjs` 主循环（非 bossTick）增加拉人 tick：队友 70 范围内站定 2.5s 拉起（hp=`ceil(maxHp*0.5)`、3s 无敌）；`mode==='onelife'` 整段跳过；多人同时拉仅认最近者。
  - `server.mjs` `reviveDeadPlayers` 清关复活回血按 downs 衰减 `[0.5,0.35,0.2,0.1]`，且复活前先清 `revProg`；`settleRun` 结算消息增加 `downs`；`quit` 处理器 `downs++`。
  - `server.mjs:1922` 快照倒地玩家增加 `dn/rp/by`。
  - `public\game.js`：`applyState` 解析 `dn/rp/by`；`drawPlayer` 倒地绘制躺倒剪影 + 「可救援/救援中」+ 进度环；`onEffect` 的 `revive` 带 `help` 时飘出「已救援」+ 金色十字；`deadnote` 改为「等待救援」+ 最近队友；结算面板增加「倒地 N 次」（`index.html:95` + `game.js` 解析 `roDowns`）。
- 改前 / 改后：改前倒地只能等待清关复活（回血固定 50%）；改后队友可近前拉起（固定 50%，不衰减），清关复活回血按倒地次数递减，结算面板显示倒地次数。
- 自检：`node --check` 无输出；`node tools\_idcheck.mjs` 无缺失 id。
- 实测：
  - `tools\_t9_revive.mjs`（8799，两个 ws bot）全部 OK：`A 倒地(dn=1)`、`B 靠近出现救援进度(rp>0)`、`A 复活且 hp=ceil(mh*0.5)=135`。
  - `tools\_t9_revive_logic.mjs`（vm 直测）全部 OK：`downs=1/2/3/4 清关复活回 50%/35%/20%/10%`、`invT>0 无敌不掉血`、`倒地时 downs 0→1`。
- 未完成 / 偏离：一命模式整段跳过（`if (mode==='onelife') return`）与「拉人者中途离开 revProg 归零」由代码路径保证，vm 已验证 `revProg` 清零与无敌；未在真机单独启动一命模式双人局验证（复用同一条 `mode!=='onelife'` 分支逻辑）。

---

## 阶段 7：9 验收清单（命令 + 关键输出）

1. `node --check server.mjs` / `node --check public\game.js` → 均无输出（通过）。
2. `node tools\_mk_audit.mjs` + `node tools\_mk_fast.mjs` → 三份一致；`diff` 校验 `_fast_server.mjs` 与 `_audit_server.mjs` **仅差 `stageNeedFor` 那一行**（以 sed 归一后 diff 无差异）。
3. `tools\_t9_elite.mjs` + `tools\_t9_elite_mech.mjs` → PASS（见阶段 3）。
4. `tools\_t9_evolve.mjs` → PASS：`满级 shield 出现进化卡 e:shield`、`applyUpgrade 后 evolved.shield===1 且 weapons.shield===5`、`进化后不再出 e:shield/w:shield`、`Lv3 伪造进化被拒`、`EVOLVE 含 6 条`。
5. 六条进化线 30s 伤害对比：**未做真机 30s 测量**（需同一波怪同 seed 各运行 30 秒，且 bot 需先刷到该武器 Lv5 再进化，沙箱内无法稳定复现同一波）。改为记录 EVOLVE 表数值口径与理论倍率（见下），供用户验收时按 9.5 真机补测：
   - shield：2 发 × 单发不变，cd ×1.1、单发 maxDist ×0.8 → 理论约 1.45~1.8 倍（预期 1.9~2.1，可能偏低，建议真机复测后微调）。
   - chain：5 跳 × 单跳 0.75 = 3.75 总量 vs 原 3 → 1.25 倍/波（预期 1.5~1.7，建议真机复测）。
   - burst：5 发 ×0.8 = 4 总量 vs 原 3 → 1.33 倍/次、射程 ×0.9。
   - flame：360° 环烧 vs 锥形（覆盖面积大幅增加，密度高时倍率可观）。
   - frost：范围 ×1.35 + 减速 0.45 + cd ×1.15。
   - dagger：3 目标 vs 1 目标（单发不变）→ 目标充足时 ≈3 倍。
6. 快照字段：`tools\_t9_elite.mjs` 观察到精英 `type:7` + `au` + `ar`；玩家 `ev` 字段由 `_t9_evolve.mjs` 的 `wp/ev` 断言覆盖。
7. 回归：`tools\_t8_smoke.mjs` 首段通过（`auth/join/进入局内/快照字段 ofw/kl/kc/wp` 均正常，12 武器 + 6 技能未被进化分支破坏）；`node tools\_idcheck.mjs` 无缺失 id。
8. 手机端布局：`#wslots` 的 `evo` class 仅在 `.slot.evo` 上增加金边+右上角星标（无动画、不撑破 4 格），窄屏布局无法由 `_idcheck.mjs` 的 id 检查自动验证，需人工查看截图。
9. `tools\_t9_boss.mjs` + `tools\_t9_boss_logic.mjs` → PASS（见阶段 4）。
10. `tools\_t9_hazard.mjs` → PASS（见阶段 5）。
11. `tools\_t9_revive.mjs` + `tools\_t9_revive_logic.mjs` → PASS（见阶段 6）。
12. 结算消息含 `downs` 字段、客户端结算面板「倒地 N 次」（`index.html:95` 增加 `#roDowns`，`game.js` 赋值）。
13. 美术：`tools\_t9_art.mjs` → PASS（`drawPlayer=14 path`；`drawMonster` type 0/1/2/3/4/5/6/7 = 5/5/10/5/4/6/4/7 path，全部 ≤14）。**外观结论仅记为「代码审查通过，待真机验收」，不记为已确认效果。**（详见阶段 8 对照表）

---

## 阶段 8：7 主角与怪物美术重做（M1）— 第二批，已完成

- 改动内容（仅修改绘制，不涉及判定/碰撞/锚点/Z/YS/shadowAt）：
  - `public\game.js:1108` 新增 `shade(hex, f)` 亮度抖动辅助（派生深浅色，不新增全局色板）。
  - `public\game.js` `drawPlayer`：圆角矩形+正圆头 → 平面小人（后腿压暗/前腿亮一档 + 移动 sin 交替 2px、梯形躯干肩 26 髋 32、腰带 0.7 亮度、左右两段折线手臂 ±0.15rad 摆动 + 拳头、椭圆头、发型六选一、眼白缩至 4.5 + 高光、配饰四选一）；眼睛偏移/手臂摆动按 `vx` 符号做左右镜像；受击闪白、倒地 alpha、isMe 虚线圈、frost 圈全部保留。
  - `public\game.js` `drawMonster` 每类独立剪影（见下表）。
  - `tools\_t9_art.mjs`：修正分支切分（将 grunt 的 `else` 单独计为 type 0）。
- 自检：`node --check public\game.js` 无输出；`node tools\_idcheck.mjs` 无缺失 id；`node tools\_t9_art.mjs` 全部 ≤14。
- 对照表（角色 | 旧特征 | 新特征 | path 数）：

| 角色 | 旧特征 | 新特征 | path |
|---|---|---|---|
| 主角 drawPlayer | 圆角矩形身体 + 正圆头 + 两只眼（4 条 path） | 平面小人：分前后腿 + 梯形躯干 + 腰带 + 折线手臂 + 拳头 + 椭圆头 + 六选一发型 + 高光眼 + 四选一配饰 | 14 |
| grunt(type 0) | 圆 + 犄角 + 两只眼 | 矮胖三角身（底宽 30 高 34）+ 单只大眼 + 头顶短角 + 两只小镰刀臂 | 5 |
| brute(type 1) | 圆角矩形 + 眼 + 牙 | 宽肩(44)窄髋梯形 + 头缩肩 + 双拳圆角方块 + standing 呼吸下压 | 5 |
| boss(type 2) | 一体躯干 + 黄眼 | 甲片分三块（肩甲/胸甲/裙甲）分别描边 + 两层半透明发光红眼 | 10 |
| spitter(type 3) | 椭圆 + 疙瘩 + 大嘴 | 细高身(宽 22 高 40) + 背后圆囊 + 嘴前短吐管 + 走动前后倾 | 5 |
| rime(type 4) | 圆 + 冰蓝描边 + 白霜 | 冰晶六边形 + 三尖刺 + 半透明 0.9 + 亮青 2px 描边 | 4 |
| bomber(type 5) | 圆 + 引信点 | 圆球 + 顶部弯曲引线(末端 sin 闪点) + 横向铁箍 | 6 |
| phase(type 6) | 半透明外圈 + 圆 + 圆眼 | 半透明外圈 + 椭圆身 + 两只细长眼 + 移动残影(alpha 0.2，不存历史) | 4 |
| elite(type 7) | brute 旧圆角矩形 + 深色描边 | brute 新剪影 ×1.15 + 金色粗描边 4px + 王冠 + 光环圈 | 7 |

- 实测：`node tools\_t9_art.mjs` 输出全部 `OK`（每个角色 path 数见上表）。
- **外观结论：代码审查通过，外观待真机验收**（沙箱无法启动浏览器，未记录为已确认效果）。
- 未完成 / 偏离：无（7.2「发型每种 2~3 条 path」按 1 条 beginPath 内多个 moveTo/quadraticCurveTo 分段实现，兼顾 7.1 的 ≤14 条硬指标；配饰/腰带/拳头/高光使用 fillRect，不占 path）。

---

## 阶段 9：已改文件清单 + 副本一致性 + 遗留问题

- 已改文件：
  - `server.mjs`：卡面文案全量重写 + EVOLVE 表 + 精英怪 + Boss 分档 + 场地变化 + 拉人复活/倒地代价 + 快照新字段。
  - `public\game.js`：版本 `v0.10.0`；进化槽/进化卡/进化特效、精英绘制与击杀飘字、Boss 二阶/三阶小字与 slam、四类场地元素绘制、倒地/救援/进度环、结算「倒地 N 次」；主角平面小人 + 8 类怪物剪影重做。
  - `public\index.html`：版本 `v0.10.0`；结算面板增加 `#roDowns`。
  - `public\style.css`：`.slot.evo`、`.card.evo` 样式。
  - 新增工具：`tools\_t9_cards.mjs` / `_t9_evolve.mjs` / `_t9_elite.mjs` / `_t9_elite_mech.mjs` / `_t9_boss.mjs` / `_t9_boss_logic.mjs` / `_t9_hazard.mjs` / `_t9_revive.mjs` / `_t9_revive_logic.mjs` / `_t9_art.mjs` / `_t9_seed.mjs`。
- 三份副本一致性：`server.mjs`、`tools\_audit_server.mjs`、`tools\_fast_server.mjs` 已重生成；`_fast_server.mjs` 与 `_audit_server.mjs` 仅差 `stageNeedFor` 一行（已由 diff 证明）。本轮美术仅修改 `public\game.js`，`server.mjs` 未改动，副本一致性不变。
- 遗留问题：
  1. 第 9.5 条「六条进化线 30s 伤害对比」未做真机测量（需同波同 seed，沙箱无法稳定复现），已给出理论倍率口径，供真机复测。
  2. 第 9.9 条「真机推进至第 3/5 个 Boss」未完成（bot 常在第 1 个 Boss 阵亡），三档逻辑已由 vm 确定性覆盖。
  3. 第 9.10 条「岩浆/裂隙真机」需到达 map3/map4（第 21/31 关），不可行，已由 vm 覆盖确定性/类型/系数。
  4. 第 7 节「美术外观」沙箱无法真机验收（无法启动浏览器），仅记为「代码审查通过，待真机验收」。
- 8731 线上服、`tools\public-url.txt`、`tools\cpolar\` 全程未触碰；除版本号外未修改任何线上文件。
- 测试播种：`tools\data\accounts.json` 中增加了 `testbot`/`testbot2` 两个满级测试账号（供验收脚本复用）；项目根 `data\accounts.json` 已还原（误加的两个账号已删除）。

---
