# WORKBUDDY · 任务 10（v0.13.5 修订版）：新六把武器的进化线

一句话：给任务 8 加的那六把武器（ice 冰锥箭 / boom 回旋镖 / orbit 环刃 / mine 感应地雷 / blood 血刃 / turret 哨戒炮台）各补一条进化线，走 **A 分支**（`p.evolved[wid] === 1`），与任务 9 那六条老线、任务 12 那六条 B 分支并存。

目标版本：`v0.14.0`。项目目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。

> 原 v0.11.0 版任务单留档在 `tools\_bak\task10\WORKBUDDY-任务-10.v0.11.0.md`，行号和写法都过期了，以本文为准。

---

## 第 0 节 开工前必读

1. **先读 `WORKBUDDY-复用地图.md`**（同目录）。服务端行号索引、选卡链路、快照字段、测试跑法、踩过的坑、现成函数都在里面，别整仓重读。
2. **不碰正在跑的服务**：8731 端口的进程、`tools\cpolar\`、`tools\public-url.txt` 一律不许动、不许停、不许重启。
3. **不许提权、不许弹窗**；需要管理员权限的步骤跳过并在报告里写「需要提权，跳过」。
4. **每完成一项就往 `tools\WORKBUDDY-报告-10.md` 追加一节**，别攒到最后。
5. **改含中文的源码只用 edit / write**，绝对不要 `Get-Content | Set-Content` 回写（PowerShell 5.1 是 GB2312，会把 UTF-8 写坏，已栽过两次）。
6. **每改一次 `server.mjs`，立刻跑 `node tools\_mk_audit.mjs` 和 `node tools\_mk_fast.mjs`** 重生成副本，报告里贴 `node tools\_chk_hash.mjs` 的输出（应为 `audit same: true` 与 `fastDiff: 2`）。
7. **起服务只用后台作业**：`$env:PORT='8799'; $env:DATA_DIR='tools\data'; node tools\_audit_server.mjs` 跑在后台 job 里；测完把它关掉。
8. **改之前先备份**：`Copy-Item server.mjs tools\_bak\task10\server.mjs.<时间戳>`，`public\game.js` 同理。
9. **单阶段 25 分钟没进展就跳过**，报告里写清卡在哪。

---

## 1 可复用的地方（别重复造）

| 要用的东西 | 在哪 | 怎么用 |
|---|---|---|
| 进化表 | `server.mjs` 的 `EVOLVE`（`:1615`） | **只许追加 6 条**，老 6 条一个字段都不许改 |
| B 分支表 | `EVOLVE_B`（`:1625`） | 不动；本轮不加 B |
| 出进化卡 | `rollWeaponOffers`（`:884-907`） | 已通用：`lv === maxLv` 且表里有条目就出 `e:<wid>`，权重 1.2；`p.evolved[id]` 非 0 的武器整把跳过 |
| 收进化卡 | `applyUpgrade` 的 `e:` 分支（`:1006-1019`） | 已通用：校验 `WEAPONS[wid]` + `lv >= 5` + 该武器没进化过，写 `p.evolved[wid] = 1/2` |
| 卡面文案 | `decorateOffers`（`:953`） | 进化卡自动金边；desc 里的数字必须能在 `EVOLVE` 里找到来源 |
| 找目标 | `nearestMonster`（`:1566`）、`nearestTarget`（`:1306`） | 别自己写循环 |
| 伤害 | `rollDmg(p, base)`（`:1470`）→ `damageMonster(m, p, dmg, false)`（`:1541`） | 一律走这两个，别直接改 `m.hp` |
| 区域持续伤 | `puddles` + `tickPuddles`（`:2728`，每 0.5s 按 `mul` 掉血，任意 `kind` 都认） | 地雷火圈用它，别塞 `hazards`（那是场地元素） |
| 一次性特效 | `effects.push({ k: 'xxx', x, y, r })` | 新 kind 要在客户端 `game.js` 的特效分派里加 case |
| 测试地基 | `tools\_t8_helpers.mjs`（`makeBot/auth/join/me/waitFor`）、`tools\_t9_evolve.mjs`（A 分支进化卡测试模板）、`tools\_t12_evo.mjs`（B 分支模板） | 新测试照抄模板 |
| 真机副本 | `tools\_audit_server.mjs`（8799）/`tools\_fast_server.mjs`（8800 加速） | 数据在 `tools\data`，随便造 |

**已经通用、不许重写的东西**：快照 `ev: p.evolved || {}`（`:3173`）、客户端 `evoMap` 金边、`.slot.evo` / `.card.evo` 样式、选牌三栏逻辑、`offersKey`/`offerVer` 缓存。

**`WEAPON` 表原数值一个都不许改**，进化只读它、在分支里乘系数。

---

## 2 现状（v0.13.5，改前核对一遍）

- `WEAPON` 表：`server.mjs:1595-1601`，六把武器在这张表里（`WEAPONS` 表 `:741` 只放名字/图标/maxLv/desc，数值全在 `WEAPON`）
- 发射：`fireWeapons` 里六段独立分支，`ice` `:2035-2053`、`boom` `:2055-2073`、`mine` `:2075-2091`、`blood` `:2093-2115`、`turret` `:2117-2127`
- 飞行/命中：`tickProjectiles` 的 `ice` `:1702-1716`、`boom` `:1717-1740`、`blood` `:1741-1753`
- 环刃：`tick()` 里 `:2878-2897`，两把刃、命中间隔按 tick 数 `>= 7`（约 0.35s）
- 地雷/炮台：`tickMinions` 的 `mine` `:2697-2711`、`turret` `:2712-2722`
- 客户端：环刃绘制 `public\game.js:2011` 起；特效分派 `:642` 起（`mineboom` `:642`、`turret` `:646`）；地面物绘制 `:2607` 起
- 现在这六把武器**没有任何进化条目**，所以 `EVOLVE` 里缺 `ice/boom/orbit/mine/blood/turret` 六个键

---

## 3 六条进化线（全部 A 分支：`p.evolved[wid] === 1`）

写法统一：`const evoA = p.evolved.ice === 1;` 这种，分支里乘 `EVOLVE.<wid>` 提供的系数；`EVOLVE` 条目的 `desc` 要按「机制，数值」结构写，数字全部来自本条目字段。

### 3.1 ice 冰锥箭 →「裂霜棱镜」

`EVOLVE.ice = { name: '裂霜棱镜', desc: '穿透 3→5，穿到第 3 个目标时原地炸开（半径 90、伤害 ×0.6、同样减速 2s）', pierce: 5, shatterAt: 3, shatterR: 90, shatterMul: 0.6 }`

- 发射 `:2047`：`pierce: evoA ? EVOLVE.ice.pierce : WEAPON.icePierce`
- `tickProjectiles` 的 ice 分支：加 `pr.hits = pr.hits || {}`（按 `m.id` 去重，现在**没有去重**，同一只怪可能被同一发连续命中多帧，顺手修掉）；命中数用 `pr.hitN` 记，到 `EVOLVE.ice.shatterAt` 时：对 `shatterR` 内的怪造成 `rollDmg(owner, pr.dmg * EVOLVE.ice.shatterMul)`、不是本体那只也吃减速 `WEAPON.iceSlowT`；然后 `pr.dead = true`
- 特效：`effects.push({ k: 'iceshatter', x: pr.x, y: pr.y, r: EVOLVE.ice.shatterR })`
- 单发基础伤害不变

### 3.2 boom 回旋镖 →「三叉回旋」

`EVOLVE.boom = { name: '三叉回旋', desc: '一次 3 枚，±0.25rad 扇形，单发伤害 ×0.7，射程 ×0.9', count: 3, spread: 0.25, dmgMul: 0.7, rangeMul: 0.9 }`

- 发射分支 `:2062-2070`：`const n = evoA ? EVOLVE.boom.count : 1;` 循环 push，角度 `ang + (i - (n - 1) / 2) * EVOLVE.boom.spread`，伤害乘 `EVOLVE.boom.dmgMul`，`maxDist: WEAPON.boomRange * EVOLVE.boom.rangeMul`
- 特效沿用 `k:'throw'`（一次就够，别推 3 次）

### 3.3 orbit 环刃 →「四重星环」

`EVOLVE.orbit = { name: '四重星环', desc: '刃数 2→4，半径 ×1.15，单刃伤害 ×0.85，命中间隔 0.35s→0.25s', count: 4, rMul: 1.15, dmgMul: 0.85, hitCd: 0.25 }`

- `tick()` `:2878-2897`：`const n = evoA ? EVOLVE.orbit.count : 2;`；角度 `p.orbitAng + b * (Math.PI * 2 / n)`；半径 `WEAPON.orbitR * (evoA ? EVOLVE.orbit.rMul : 1)`；伤害 `rollDmg(p, omul * (evoA ? EVOLVE.orbit.dmgMul : 1))`
- **`orbitHits` 的键必须带刃编号**：`p.orbitHits[m.id + ':' + b]`，否则 4 把刃共用一个冷却、互相吃掉
- 命中间隔从「tick 数 >= 7」改成时间：`Math.round(EVOLVE.orbit.hitCd / DT)`（`DT` 在 `server.mjs:95`，`let DT = TICK_MS / 1000;`）

### 3.4 mine 感应地雷 →「连锁爆破」

`EVOLVE.mine = { name: '连锁爆破', desc: '同屏上限 3→5，爆炸半径 110→150、伤害 ×0.85，炸完留 2s 火圈（半径 90、每秒 ×0.35）', max: 5, r: 150, dmgMul: 0.85, fireR: 90, fireT: 2, fireMul: 0.35 }`

- 发射分支 `:2079-2088`：上限用 `evoA ? EVOLVE.mine.max : WEAPON.mineMax`；地雷对象自带 `r: evoA ? EVOLVE.mine.r : WEAPON.mineR`、`dmg: rollDmg(p, WEAPON.mineMul * lvDmg(lv) * (evoA ? EVOLVE.mine.dmgMul : 1)).dmg`、`ev: evoA ? 1 : 0`
- `tickMinions` 引爆 `:2703-2711`：半径读 `mn.r || WEAPON.mineR`；`mn.ev` 时 push 一片火：`puddles.push({ id: seq++, kind: 'minefire', x: mn.x, y: mn.y, r: EVOLVE.mine.fireR, life: EVOLVE.mine.fireT, tick: 0, owner: owner.id, mul: EVOLVE.mine.fireMul * 0.5, dead: false })`（`tickPuddles` 每 0.5s 跳一次，所以 `mul` 要乘 0.5 才是「每秒 ×0.35」）
- 客户端画火圈用橙红半透明圆 + 呼吸，别跟「灰烬领域」的 `kind:'flame'` 混色（那个是暗紫）

### 3.5 blood 血刃 →「噬血之刃」

`EVOLVE.blood = { name: '噬血之刃', desc: '抽血 6%→3%，穿透 4→6，每次命中回复 1% 最大生命（单次投掷最多回 6%）', cost: 0.03, pierce: 6, healPct: 0.01, healCap: 6 }`

- 发射 `:2099-2111`：放行阈值从 `p.hp > p.maxHp * 0.06` 改成 `p.hp > p.maxHp * (evoA ? EVOLVE.blood.cost : WEAPON.bloodCost)`；`cost` 用 `EVOLVE.blood.cost`；`pierce: evoA ? EVOLVE.blood.pierce : WEAPON.bloodPierce`；生成时带 `healN: 0`
- `tickProjectiles` 的 blood 分支 `:1741-1753`：命中处若 `owner.evolved.blood === 1 && (pr.healN || 0) < EVOLVE.blood.healCap`，`pr.healN++` 并回血 `Math.round(owner.maxHp * EVOLVE.blood.healPct)`，封顶 `owner.maxHp`；回血**不要**改 `hurtPlayer` 里既有的「最低 1 点」保护
- 同样加 `pr.hits` 去重（现在也没有），避免一发多帧重复回血
- 特效：`effects.push({ k: 'bloodheal', x: owner.x, y: owner.y })`，客户端画绿色加号飘字

### 3.6 turret 哨戒炮台 →「双生炮台」

`EVOLVE.turret = { name: '双生炮台', desc: '一次放 2 座（第二座在朝向对角 60px 外），上限 2，射速 0.8→0.7，单发伤害 ×0.8', count: 2, offset: 60, cap: 2, rate: 0.7, dmgMul: 0.8 }`

- 发射 `:2122-2126`：进化后**不再无条件清掉旧炮台**，改成「现存数量 + 要放的数量 > cap 时，先杀最早那座（按 `id` 最小）」；放 2 座，第一座在 `p.x,p.y`，第二座在 `p.x + cos(朝向 + 2.35) * 60`、`p.y + sin(朝向 + 2.35) * 60`（`p.dirx/diry` 为 0 时就放正上方 `p.y - 60`）；`rate: EVOLVE.turret.rate`、伤害乘 `EVOLVE.turret.dmgMul`、`life` 仍是 `WEAPON.turretLife`
- `tickMinions` 的 turret 分支 `:2717`：`mn.cd = mn.rate || WEAPON.turretRate`
- 客户端地面炮台绘制按实际座数画（`:2607` 附近），两座不能叠在同一坐标

---

## 4 客户端改动清单（只这五样，别扩散）

1. `iceshatter` 特效：冰蓝扩散环 + 3~5 根短冰刺
2. 环刃按 `ev.orbit` 画 4 刃、半径 ×1.15（`public\game.js:2011` 起）
3. `minefire` 火圈绘制（橙红半透明 + 呼吸）
4. `bloodheal` 绿色加号飘字
5. 双炮台位置（`ground` 里按 id 各自画，别叠）

`applyState` 里 `ev` 已经在解析，不用加字段。**不许改**选牌面板、`.slot.evo` 样式、结算面板、HUD 三组栏。

---

## 5 平衡口径（写进报告，别自己乱调）

| 进化 | 理论倍率 | 说明 |
|---|---|---|
| ice | ~1.5 | 穿透 3→5 + 一次范围爆炸 |
| boom | ~1.6 | 3 × 0.7，覆盖变宽 |
| orbit | ~1.7 | 4 × 0.85 对 2 × 1，半径也变大 |
| mine | ~1.7 | 范围 + 数量 + 火圈 |
| blood | ~1.4 | 主要收益在回血与穿透 |
| turret | ~1.8 | 2 × 0.8 × (0.8/0.7) |

允许 ±0.3 倍；超出在报告里写清改了哪个系数、改成多少。**不许为了让数字好看去动 `WEAPON` 原表。**

---

## 6 不变量

- `WEAPON` 表每一行原值不动；`EVOLVE` 老六条（shield/chain/burst/flame/frost/dagger）的 name/desc/数值不动；`EVOLVE_B` 六条不动
- 一把武器只能进化一次（A/B 二选一），本条规则已在 `applyUpgrade` 里，别改
- 快照字段名不许改（`ev` / `wp` / `kl` / `kc` / `ofw` / `ofs` / `ofp` / `ofv` / `cm` / `dm` / `cd` / `lc` 这些）
- 任务 9 的精英/Boss/场地/拉人逻辑、任务 12 的新武器新技能新被动与三组选牌、v0.13.5 的叠层/图鉴/结算用时，一行都不许碰
- 卡面文案铁律：数字只从代码来 /「机制，数值」结构 / 禁虚词 / 参数用中文全称

---

## 7 验收清单（每条都要在报告里贴命令与输出）

1. `node --check server.mjs`、`node --check public\game.js` 均无输出
2. `node tools\_mk_audit.mjs` + `node tools\_mk_fast.mjs` 后 `node tools\_chk_hash.mjs` 打印 `audit same: true`、`fastDiff: 2`
3. `node tools\_t9_cards.mjs` 输出里能看到 6 张新进化卡（`e:ice` / `e:boom` / `e:orbit` / `e:mine` / `e:blood` / `e:turret`）的 `id | name | desc`
4. 写 `tools\_t10_evolve.mjs`（照 `_t9_evolve.mjs` 改）：六把武器各塞到 Lv5 → 断言卡池出现 `e:<wid>` 且没有 `e:<wid>:b`；`applyUpgrade` 后 `p.evolved[wid] === 1`；进化后不再出该武器普通卡与进化卡；Lv3 伪造进化卡被拒；进化卡 desc 里的数字能在 `EVOLVE[wid]` 里找到来源
5. 新机制单测：ice 第 3 个目标炸（圈内掉血 + 减速）、boom 3 枚方向正确、orbit 4 刃半径与冷却（`orbitHits` 键不串）、mine 上限 5 + 火圈持续伤、blood 单发回血上限 6%、turret 两座并存与 cap=2 顶掉最早
6. 六把武器各跑 30 秒（8800 加速副本）记录进化前后总伤害，六组数字进报告，对照第 5 节
7. 回归：`node tools\_t12_evo.mjs`、`_t12_pool.mjs`、`_t9_evolve.mjs`、`_t9_cards.mjs`、`_t8_unit.mjs`、`_t15_stacks.mjs` 全 exit 0 且无 FAIL；真机 `_t12_live.mjs`、`_t14_offers.mjs` 在 8799 上 PASS
8. 快照 `ev` 能带上新武器的 `1`（真机测试里断言）
9. `node tools\_t9_art.mjs` 的 path 数仍在 14 以内

---

## 8 禁改清单（碰了就是搞坏线上）

- 8731 进程、`tools\public-url.txt`、`tools\cpolar\`：一律不碰
- `WEAPON` 表、`EVOLVE` 老六条、`EVOLVE_B` 六条、`BOSS_HP_MUL`、`BOSS_NAMES`、怪血复利 `1.10`、每关额度 `10 + (stage-1)*2`、`hubFrame % 5`、登录/账号/结算、武器槽 4 / 技能槽 6、三模式倍率、狂潮锁第 1 关
- 任务 9 的 `eliteQueue` / 光环 / `tier` / `cdWave2` / `slam` / `hazards` / `revProg` / `invT` / `downs`
- `public\style.css` 里 `#pausebox` 那两条 `pointer-events`
- 进化卡不许多给槽位、不许多给选牌次数

---

## 9 报告格式

`tools\WORKBUDDY-报告-10.md`，每完成一项追加：

```
## 阶段 N：<做什么>

- 改了什么：`文件:行号` 具体内容一句话
- 改前：原逻辑要点 / 改后：新逻辑要点
- 自检：`node --check` 结果、`_chk_hash` 输出
- 实测：命令 + 关键输出（原始数值，别只写「通过」）
- 没做完 / 偏离：原因
```

## 10 追加规则

- 有疑问按「任务单原文 > 现有代码风格 > 自己的直觉」处理，把判断写进报告
- 测试只许写「vm 覆盖」或「8799/8800 实测」，**不许写「线上验证」**——8731 由叶鲸鲸自己重启
- 沙箱里起不了浏览器（Edge 报 `mojo platform_channel` 拒绝访问），外观类只能写「代码审查通过，待真机验收」
- 收尾时把「已改文件清单 + 三份副本一致性 + 遗留问题」写成最后一节
