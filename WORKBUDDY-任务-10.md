# WORKBUDDY · 任务 10（v0.13.5 修订版）：新六把武器的进化线

概述：为任务 8 新增的六把武器（ice 冰锥箭 / boom 回旋镖 / orbit 环刃 / mine 感应地雷 / blood 血刃 / turret 哨戒炮台）各补充一条进化线，走 **A 分支**（`p.evolved[wid] === 1`），与任务 9 的六条既有进化线、任务 12 的六条 B 分支并存。

目标版本：`v0.14.0`。项目目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。

> 原 v0.11.0 版任务单留档于 `tools\_bak\task10\WORKBUDDY-任务-10.v0.11.0.md`，其行号与写法均已过期，以本文为准。

---

## 第 0 节 开工前必读

1. **先读 `WORKBUDDY-复用地图.md`**（同目录）。服务端行号索引、选卡链路、快照字段、测试跑法、此前遇到的问题、现成函数均在其中，不得重新通读整仓。
2. **不得触动正在运行的服务**：8731 端口的进程、`tools\cpolar\`、`tools\public-url.txt` 一律不得改动、停止或重启。
3. **不得提权、不得弹窗**；需要管理员权限的步骤直接跳过，并在报告中写明「需要提权，跳过」。
4. **每完成一项即向 `tools\WORKBUDDY-报告-10.md` 追加一节**，不得积压至最后统一写入。
5. **修改含中文的源码仅使用 edit / write**，绝对不得使用 `Get-Content | Set-Content` 回写（PowerShell 5.1 为 GB2312，会将 UTF-8 写坏，此前已出现两次）。
6. **每修改一次 `server.mjs`，立即运行 `node tools\_mk_audit.mjs` 与 `node tools\_mk_fast.mjs`** 重新生成副本，并在报告中附上 `node tools\_chk_hash.mjs` 的输出（应为 `audit same: true` 与 `fastDiff: 2`）。
7. **启动服务仅使用后台作业**：`$env:PORT='8799'; $env:DATA_DIR='tools\data'; node tools\_audit_server.mjs` 运行于后台 job；测试结束后关闭该作业。
8. **修改前先备份**：`Copy-Item server.mjs tools\_bak\task10\server.mjs.<时间戳>`，`public\game.js` 同理。
9. **单阶段 25 分钟无进展即跳过**，并在报告中写明阻塞位置。

---

## 1 可复用的部分（不得重复实现）

| 需要的对象 | 位置 | 使用方式 |
|---|---|---|
| 进化表 | `server.mjs` 的 `EVOLVE`（`:1615`） | **仅允许追加 6 条**，原 6 条不得改动任何字段 |
| B 分支表 | `EVOLVE_B`（`:1625`） | 不动；本轮不新增 B |
| 出进化卡 | `rollWeaponOffers`（`:884-907`） | 已通用：`lv === maxLv` 且表内有条目即出 `e:<wid>`，权重 1.2；`p.evolved[id]` 非 0 的武器整把跳过 |
| 收进化卡 | `applyUpgrade` 的 `e:` 分支（`:1006-1019`） | 已通用：校验 `WEAPONS[wid]` + `lv >= 5` + 该武器未进化过，写入 `p.evolved[wid] = 1/2` |
| 卡面文案 | `decorateOffers`（`:953`） | 进化卡自动金边；desc 中的数字必须能在 `EVOLVE` 中找到来源 |
| 目标查找 | `nearestMonster`（`:1566`）、`nearestTarget`（`:1306`） | 不得自行编写遍历逻辑 |
| 伤害 | `rollDmg(p, base)`（`:1470`）→ `damageMonster(m, p, dmg, false)`（`:1541`） | 一律经由上述两个函数，不得直接修改 `m.hp` |
| 区域持续伤害 | `puddles` + `tickPuddles`（`:2728`，每 0.5s 按 `mul` 掉血，任意 `kind` 均可用） | 地雷火圈使用该机制，不得放入 `hazards`（那是场地元素） |
| 一次性特效 | `effects.push({ k: 'xxx', x, y, r })` | 新增 kind 须在客户端 `game.js` 的特效分派中增加 case |
| 测试基础设施 | `tools\_t8_helpers.mjs`（`makeBot/auth/join/me/waitFor`）、`tools\_t9_evolve.mjs`（A 分支进化卡测试模板）、`tools\_t12_evo.mjs`（B 分支模板） | 新测试按模板编写 |
| 真机副本 | `tools\_audit_server.mjs`（8799）/`tools\_fast_server.mjs`（8800 加速） | 数据位于 `tools\data`，可自由构造 |

**已通用、不得重写的部分**：快照 `ev: p.evolved || {}`（`:3173`）、客户端 `evoMap` 金边、`.slot.evo` / `.card.evo` 样式、选牌三栏逻辑、`offersKey`/`offerVer` 缓存。

**`WEAPON` 表的原数值一律不得改动**，进化仅读取该表并在分支中乘算系数。

---

## 2 现状（v0.13.5，修改前须核对）

- `WEAPON` 表：`server.mjs:1595-1601`，六把武器位于该表（`WEAPONS` 表 `:741` 仅存名字/图标/maxLv/desc，数值全部在 `WEAPON`）
- 发射：`fireWeapons` 中六段独立分支，`ice` `:2035-2053`、`boom` `:2055-2073`、`mine` `:2075-2091`、`blood` `:2093-2115`、`turret` `:2117-2127`
- 飞行/命中：`tickProjectiles` 的 `ice` `:1702-1716`、`boom` `:1717-1740`、`blood` `:1741-1753`
- 环刃：`tick()` 中 `:2878-2897`，两把刃、命中间隔按 tick 数 `>= 7`（约 0.35s）
- 地雷/炮台：`tickMinions` 的 `mine` `:2697-2711`、`turret` `:2712-2722`
- 客户端：环刃绘制 `public\game.js:2011` 起；特效分派 `:642` 起（`mineboom` `:642`、`turret` `:646`）；地面物绘制 `:2607` 起
- 当前这六把武器**没有任何进化条目**，因此 `EVOLVE` 中缺少 `ice/boom/orbit/mine/blood/turret` 六个键

---

## 3 六条进化线（全部为 A 分支：`p.evolved[wid] === 1`）

写法统一：采用 `const evoA = p.evolved.ice === 1;` 的形式，分支内乘算 `EVOLVE.<wid>` 提供的系数；`EVOLVE` 条目的 `desc` 须按「机制，数值」结构书写，数字全部取自该条目字段。

### 3.1 ice 冰锥箭 →「裂霜棱镜」

`EVOLVE.ice = { name: '裂霜棱镜', desc: '穿透 3→5，穿到第 3 个目标时原地炸开（半径 90、伤害 ×0.6、同样减速 2s）', pierce: 5, shatterAt: 3, shatterR: 90, shatterMul: 0.6 }`

- 发射 `:2047`：`pierce: evoA ? EVOLVE.ice.pierce : WEAPON.icePierce`
- `tickProjectiles` 的 ice 分支：增加 `pr.hits = pr.hits || {}`（按 `m.id` 去重，当前**无去重**，同一只怪可能被同一发连续命中多帧，须一并修复）；命中数用 `pr.hitN` 记录，达到 `EVOLVE.ice.shatterAt` 时：对 `shatterR` 内的怪造成 `rollDmg(owner, pr.dmg * EVOLVE.ice.shatterMul)`，非本体那只同样受减速 `WEAPON.iceSlowT`；随后置 `pr.dead = true`
- 特效：`effects.push({ k: 'iceshatter', x: pr.x, y: pr.y, r: EVOLVE.ice.shatterR })`
- 单发基础伤害不变

### 3.2 boom 回旋镖 →「三叉回旋」

`EVOLVE.boom = { name: '三叉回旋', desc: '一次 3 枚，±0.25rad 扇形，单发伤害 ×0.7，射程 ×0.9', count: 3, spread: 0.25, dmgMul: 0.7, rangeMul: 0.9 }`

- 发射分支 `:2062-2070`：`const n = evoA ? EVOLVE.boom.count : 1;` 循环 push，角度 `ang + (i - (n - 1) / 2) * EVOLVE.boom.spread`，伤害乘 `EVOLVE.boom.dmgMul`，`maxDist: WEAPON.boomRange * EVOLVE.boom.rangeMul`
- 特效沿用 `k:'throw'`（仅推送一次，不得推送 3 次）

### 3.3 orbit 环刃 →「四重星环」

`EVOLVE.orbit = { name: '四重星环', desc: '刃数 2→4，半径 ×1.15，单刃伤害 ×0.85，命中间隔 0.35s→0.25s', count: 4, rMul: 1.15, dmgMul: 0.85, hitCd: 0.25 }`

- `tick()` `:2878-2897`：`const n = evoA ? EVOLVE.orbit.count : 2;`；角度 `p.orbitAng + b * (Math.PI * 2 / n)`；半径 `WEAPON.orbitR * (evoA ? EVOLVE.orbit.rMul : 1)`；伤害 `rollDmg(p, omul * (evoA ? EVOLVE.orbit.dmgMul : 1))`
- **`orbitHits` 的键必须包含刃编号**：`p.orbitHits[m.id + ':' + b]`，否则 4 把刃共用同一冷却并相互消耗
- 命中间隔由「tick 数 >= 7」改为按时间计算：`Math.round(EVOLVE.orbit.hitCd / DT)`（`DT` 位于 `server.mjs:95`，`let DT = TICK_MS / 1000;`）

### 3.4 mine 感应地雷 →「连锁爆破」

`EVOLVE.mine = { name: '连锁爆破', desc: '同屏上限 3→5，爆炸半径 110→150、伤害 ×0.85，炸完留 2s 火圈（半径 90、每秒 ×0.35）', max: 5, r: 150, dmgMul: 0.85, fireR: 90, fireT: 2, fireMul: 0.35 }`

- 发射分支 `:2079-2088`：上限使用 `evoA ? EVOLVE.mine.max : WEAPON.mineMax`；地雷对象自带 `r: evoA ? EVOLVE.mine.r : WEAPON.mineR`、`dmg: rollDmg(p, WEAPON.mineMul * lvDmg(lv) * (evoA ? EVOLVE.mine.dmgMul : 1)).dmg`、`ev: evoA ? 1 : 0`
- `tickMinions` 引爆 `:2703-2711`：半径读取 `mn.r || WEAPON.mineR`；`mn.ev` 为真时 push 一片火：`puddles.push({ id: seq++, kind: 'minefire', x: mn.x, y: mn.y, r: EVOLVE.mine.fireR, life: EVOLVE.mine.fireT, tick: 0, owner: owner.id, mul: EVOLVE.mine.fireMul * 0.5, dead: false })`（`tickPuddles` 每 0.5s 跳一次，因此 `mul` 须乘 0.5 才对应「每秒 ×0.35」）
- 客户端绘制火圈使用橙红半透明圆 + 呼吸效果，不得与「灰烬领域」的 `kind:'flame'` 混色（后者为暗紫）

### 3.5 blood 血刃 →「噬血之刃」

`EVOLVE.blood = { name: '噬血之刃', desc: '抽血 6%→3%，穿透 4→6，每次命中回复 1% 最大生命（单次投掷最多回 6%）', cost: 0.03, pierce: 6, healPct: 0.01, healCap: 6 }`

- 发射 `:2099-2111`：放行阈值由 `p.hp > p.maxHp * 0.06` 改为 `p.hp > p.maxHp * (evoA ? EVOLVE.blood.cost : WEAPON.bloodCost)`；`cost` 使用 `EVOLVE.blood.cost`；`pierce: evoA ? EVOLVE.blood.pierce : WEAPON.bloodPierce`；生成时带 `healN: 0`
- `tickProjectiles` 的 blood 分支 `:1741-1753`：命中处若 `owner.evolved.blood === 1 && (pr.healN || 0) < EVOLVE.blood.healCap`，则 `pr.healN++` 并回血 `Math.round(owner.maxHp * EVOLVE.blood.healPct)`，封顶 `owner.maxHp`；回血**不得**修改 `hurtPlayer` 中既有的「最低 1 点」保护
- 同样增加 `pr.hits` 去重（当前亦无），避免一发在多帧内重复回血
- 特效：`effects.push({ k: 'bloodheal', x: owner.x, y: owner.y })`，客户端绘制绿色加号飘字

### 3.6 turret 哨戒炮台 →「双生炮台」

`EVOLVE.turret = { name: '双生炮台', desc: '一次放 2 座（第二座在朝向对角 60px 外），上限 2，射速 0.8→0.7，单发伤害 ×0.8', count: 2, offset: 60, cap: 2, rate: 0.7, dmgMul: 0.8 }`

- 发射 `:2122-2126`：进化后**不再无条件清除旧炮台**，改为「现存数量 + 待放数量 > cap 时，先移除最早的一座（按 `id` 最小）」；放置 2 座，第一座位于 `p.x,p.y`，第二座位于 `p.x + cos(朝向 + 2.35) * 60`、`p.y + sin(朝向 + 2.35) * 60`（`p.dirx/diry` 为 0 时置于正上方 `p.y - 60`）；`rate: EVOLVE.turret.rate`、伤害乘 `EVOLVE.turret.dmgMul`、`life` 仍为 `WEAPON.turretLife`
- `tickMinions` 的 turret 分支 `:2717`：`mn.cd = mn.rate || WEAPON.turretRate`
- 客户端地面炮台按实际座数绘制（`:2607` 附近），两座不得重叠于同一坐标

---

## 4 客户端改动清单（仅以下五项，不得扩散）

1. `iceshatter` 特效：冰蓝扩散环 + 3~5 根短冰刺
2. 环刃按 `ev.orbit` 绘制 4 刃、半径 ×1.15（`public\game.js:2011` 起）
3. `minefire` 火圈绘制（橙红半透明 + 呼吸）
4. `bloodheal` 绿色加号飘字
5. 双炮台位置（`ground` 中按 id 分别绘制，不得重叠）

`applyState` 中 `ev` 已在解析，无需增加字段。**不得修改**选牌面板、`.slot.evo` 样式、结算面板、HUD 三组栏。

---

## 5 平衡口径（须写入报告，不得自行调整）

| 进化 | 理论倍率 | 说明 |
|---|---|---|
| ice | ~1.5 | 穿透 3→5 + 一次范围爆炸 |
| boom | ~1.6 | 3 × 0.7，覆盖变宽 |
| orbit | ~1.7 | 4 × 0.85 对 2 × 1，半径也变大 |
| mine | ~1.7 | 范围 + 数量 + 火圈 |
| blood | ~1.4 | 主要收益在回血与穿透 |
| turret | ~1.8 | 2 × 0.8 × (0.8/0.7) |

允许 ±0.3 倍；超出时须在报告中写明修改了哪个系数、改为多少。**不得为使数值好看而改动 `WEAPON` 原表。**

---

## 6 不变量

- `WEAPON` 表每一行原值不动；`EVOLVE` 原六条（shield/chain/burst/flame/frost/dagger）的 name/desc/数值不动；`EVOLVE_B` 六条不动
- 一把武器只能进化一次（A/B 二选一），该规则已在 `applyUpgrade` 中实现，不得修改
- 快照字段名不得改动（`ev` / `wp` / `kl` / `kc` / `ofw` / `ofs` / `ofp` / `ofv` / `cm` / `dm` / `cd` / `lc` 等）
- 任务 9 的精英/Boss/场地/拉人逻辑、任务 12 的新武器新技能新被动与三组选牌、v0.13.5 的叠层/图鉴/结算用时，均不得改动任何一行
- 卡面文案铁律：数字只从代码来 /「机制，数值」结构 / 禁虚词 / 参数用中文全称

---

## 7 验收清单（每条均须在报告中附命令与输出）

1. `node --check server.mjs`、`node --check public\game.js` 均无输出
2. 运行 `node tools\_mk_audit.mjs` + `node tools\_mk_fast.mjs` 后，`node tools\_chk_hash.mjs` 打印 `audit same: true`、`fastDiff: 2`
3. `node tools\_t9_cards.mjs` 输出中可见 6 张新进化卡（`e:ice` / `e:boom` / `e:orbit` / `e:mine` / `e:blood` / `e:turret`）的 `id | name | desc`
4. 编写 `tools\_t10_evolve.mjs`（参照 `_t9_evolve.mjs` 修改）：六把武器各升至 Lv5 → 断言卡池出现 `e:<wid>` 且无 `e:<wid>:b`；`applyUpgrade` 后 `p.evolved[wid] === 1`；进化后不再产出该武器的普通卡与进化卡；Lv3 伪造进化卡被拒；进化卡 desc 中的数字能在 `EVOLVE[wid]` 中找到来源
5. 新机制单测：ice 在第 3 个目标处炸开（圈内掉血 + 减速）、boom 3 枚方向正确、orbit 4 刃半径与冷却（`orbitHits` 键不串）、mine 上限 5 + 火圈持续伤害、blood 单发回血上限 6%、turret 两座并存且 cap=2 时移除最早一座
6. 六把武器各运行 30 秒（8800 加速副本）记录进化前后总伤害，六组数字写入报告，对照第 5 节
7. 回归：`node tools\_t12_evo.mjs`、`_t12_pool.mjs`、`_t9_evolve.mjs`、`_t9_cards.mjs`、`_t8_unit.mjs`、`_t15_stacks.mjs` 全部 exit 0 且无 FAIL；真机 `_t12_live.mjs`、`_t14_offers.mjs` 在 8799 上 PASS
8. 快照 `ev` 能携带新武器的 `1`（于真机测试中断言）
9. `node tools\_t9_art.mjs` 的 path 数仍在 14 以内

---

## 8 禁改清单（改动即影响线上服务）

- 8731 进程、`tools\public-url.txt`、`tools\cpolar\`：一律不碰
- `WEAPON` 表、`EVOLVE` 原六条、`EVOLVE_B` 六条、`BOSS_HP_MUL`、`BOSS_NAMES`、怪血复利 `1.10`、每关额度 `10 + (stage-1)*2`、`hubFrame % 5`、登录/账号/结算、武器槽 4 / 技能槽 6、三模式倍率、狂潮锁第 1 关
- 任务 9 的 `eliteQueue` / 光环 / `tier` / `cdWave2` / `slam` / `hazards` / `revProg` / `invT` / `downs`
- `public\style.css` 中 `#pausebox` 的两条 `pointer-events`
- 进化卡不得额外增加槽位、不得额外增加选牌次数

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

- 存在疑问时按「任务单原文 > 现有代码风格 > 自行判断」的顺序处理，并将判断依据写入报告
- 测试结论仅可写「vm 覆盖」或「8799/8800 实测」，**不得写「线上验证」**——8731 由另一智能体自行重启
- 沙箱环境无法启动浏览器（Edge 报 `mojo platform_channel` 拒绝访问），外观类结论仅可写「代码审查通过，待真机验收」
- 收尾时将「已改文件清单 + 三份副本一致性 + 遗留问题」写为最后一节
