# WORKBUDDY · 报告 10（任务 10：新六把武器的进化线）

任务单：`WORKBUDDY-任务-10.md`（v0.13.5 修订版）　目标版本：`v0.14.0`

开工前已阅读 `WORKBUDDY-复用地图.md`。8731 端口 / `tools\cpolar\` / `tools\public-url.txt` 全程未改动（验收时 `netstat` 仍见 8731 LISTENING，PID 33584 未变）。

---

## 阶段 1：`EVOLVE` 追加六条 A 分支

- 改动内容：`server.mjs:1622-1627` 在 `EVOLVE` 原有六条之后追加 `ice / boom / orbit / mine / blood / turret`，字段与 desc 照任务单第 3 节原文
- 改前：`EVOLVE` 仅 6 条（原有六把武器）；该六把武器满级后不产出任何进化卡
- 改后：共 12 条；`rollWeaponOffers` / `applyUpgrade` 本为通用实现，无需改动
- 自检：`node --check server.mjs` 无输出
- 实测：`node tools\_t9_cards.mjs` 的「进化卡」段现为 12 行，新增六行原文如下

```
e:ice | 进化 · 裂霜棱镜 | 穿透 3→5，穿到第 3 个目标时原地炸开（半径 90、伤害 ×0.6、同样减速 2s）
e:boom | 进化 · 三叉回旋 | 一次 3 枚，±0.25rad 扇形，单发伤害 ×0.7，射程 ×0.9
e:orbit | 进化 · 四重星环 | 刃数 2→4，半径 ×1.15，单刃伤害 ×0.85，命中间隔 0.35s→0.25s
e:mine | 进化 · 连锁爆破 | 同屏上限 3→5，爆炸半径 110→150、伤害 ×0.85，炸完留 2s 火圈（半径 90、每秒 ×0.35）
e:blood | 进化 · 噬血之刃 | 抽血 6%→3%，穿透 4→6，每次命中回复 1% 最大生命（单次投掷最多回 6%）
e:turret | 进化 · 双生炮台 | 一次放 2 座（第二座在朝向对角 60px 外），上限 2，射速 0.8→0.7，单发伤害 ×0.8
```

- 偏离：无。`WEAPON` 表（`server.mjs:1595-1602`）未改动任何数值，`EVOLVE` 原有六条 / `EVOLVE_B` 六条 diff 为空。

---

## 阶段 2：`ice` 裂霜棱镜（发射 + 穿透 + 第 3 个目标炸开）

- 改动内容：`server.mjs:2070-2090`（发射）、`server.mjs:1709-1751`（`tickProjectiles` 的 ice 分支）
- 改前：`pierce: WEAPON.icePierce`（3），命中循环中**未去重**，同一只怪可被同一发连续多帧命中
- 改后：
  - 发射带 `pierce: evoA ? EVOLVE.ice.pierce : WEAPON.icePierce`、`hits: {}`、`hitN: 0`、`mul: WEAPON.iceMul * lvDmg(lv)`
  - 命中前 `if (m.dead || pr.hits[m.id]) continue;` + `pr.hits[m.id] = 1;`（去重，同时修复该既有问题）
  - `pr.hitN` 达到 `EVOLVE.ice.shatterAt`（3）时：半径 90 内所有怪受一次 `rollDmg(owner, pr.mul × 0.6)`、非本体目标亦吃减速 2s、推 `effects.push({k:'iceshatter', x, y, r:90})`、`pr.dead = true`
- 自检：`node --check` 通过
- 实测（`node tools\_t10_evolve.mjs`）：

```
OK   ice 进化后穿透=5
OK   ice 命中前 3 只各一次（去重生效）
OK   ice 第 3 只处炸开（弹体消失）
OK   ice 推了 iceshatter 特效（r=90）
OK   ice 圈内第 4 只吃到 0.6 倍爆炸伤害（108 期望 108）
OK   ice 圈内非本体也吃减速
```

- **偏离（重要）**：任务单写的是 `rollDmg(owner, pr.dmg * EVOLVE.ice.shatterMul)`。`rollDmg(p, mul)` 的实现为 `Math.round(p.dmg * mul * …)`（`server.mjs:1470`），而 `pr.dmg` 已是「绝对伤害」，照原文传入将得到 `攻击力 × 单发伤害 × 0.6`，实测炸一下 10800，冰锥单发仅 180 —— 为 60 倍而非 0.6 倍。改为在弹体上存 `pr.mul`（发射时即为 `WEAPON.iceMul * lvDmg(lv)`），炸开时传 `pr.mul * 0.6`，仍走 `rollDmg` 以保留暴击与随机浮动。实测爆炸伤害 = 单发 × 0.6，与任务单第 5 节「ice ~1.5」一致。

---

## 阶段 3：`boom` 三叉回旋

- 改动内容：`server.mjs:2092-2118`
- 改前：单发，`maxDist: WEAPON.boomRange`
- 改后：`n = evoA ? 3 : 1` 循环 push，角度 `ang + (i - (n-1)/2) * 0.25`，`dmg × 0.7`，`maxDist = 480 × 0.9 = 432`；`k:'throw'` 特效仍只推一次
- 自检：`node --check` 通过
- 实测：

```
OK   boom 进化后一次 3 枚
OK   boom 三枚夹角为 ±spread（步长 0.25）
OK   boom 射程 ×0.9 = 432
OK   boom 单发伤害 ×0.7（105）
```

---

## 阶段 4：`orbit` 四重星环（含 `orbitHits` 键改造）

- 改动内容：`server.mjs:2955-2982`（`tick()` 中的环刃段）
- 改前：`for (let b = 0; b < 2; b++)`，半径 `WEAPON.orbitR`，冷却写死 `tickN - last >= 7`，键仅 `m.id`
- 改后：
  - `n = evoA ? 4 : 2`，角度 `p.orbitAng + b * (2π / n)`，半径 `WEAPON.orbitR × 1.15`
  - 伤害 `omul × 0.85`
  - 冷却改为时间制：`hitGap = Math.max(1, Math.round((evoA ? 0.25 : WEAPON.orbitHitCd) / DT))`
  - **键改为 `m.id + ':' + b`**，4 把刃各自计算冷却
- 自检：`node --check` 通过
- 实测：

```
OK   orbit 进化后 4 把刃各自独立冷却（键 0/1/2/3）
OK   orbit 4 刃持续掉血（200 tick 内命中 160 次）
OK   orbit 命中间隔按时间算 = 5 tick（0.25s）
OK   orbit 未进化：半径 130 打不到 160 处的怪
OK   orbit 进化：半径 149.5 打得到 160 处的怪
OK   orbit 单刃伤害 ×0.85（43）
```

- 说明：`p.orbitHits` 键数量增加（怪数 × 刃数），仍于每局 `resetWorld` / 进入新局时整表清空（`server.mjs:3267` 未改），不存在额外泄漏。

---

## 阶段 5：`mine` 连锁爆破（上限、半径、火圈）

- 改动内容：`server.mjs:2119-2142`（发射）、`server.mjs:2770-2789`（`tickMinions` 引爆）
- 改前：上限 `WEAPON.mineMax`(3)，半径 `WEAPON.mineR`(110)，爆炸后即结束
- 改后：上限 5、地雷对象自带 `r: 150` / `ev: 1` / `dmg × 0.85`；引爆时 `R = mn.r || WEAPON.mineR`，`mn.ev` 时 push 一片 `kind:'minefire'` 的 puddle（`r 90 / life 2 / mul 0.35 × 0.5`），并向客户端推送 `{k:'minefire', x, y, r, life}`
- 自检：`node --check` 通过
- 实测：

```
OK   mine 进化后同屏上限 5（实际 5）
OK   mine 进化后地雷半径 150
OK   mine 炸完留 minefire 火圈（r=90 / life=2 / mul=0.175）
OK   mine 推了 minefire 特效给客户端
OK   mine 半径 150 内的怪都吃到伤害
OK   minefire 1 秒内跳 2~3 次（每 0.5s，含落地即跳）
OK   minefire 每次伤害 = 0.5 秒量 0.175 倍（18）
OK   minefire 2 秒后自动消失
```

- **偏离（客户端部分）**：任务单要求「客户端绘制火圈」，但 `puddles` 从不进入快照（服务端仅发送 `z`/`hz`，`puddles` 为纯服务端数组），故火圈无法像 `venom` 那样通过 `k:'venom'` 下发。改为**在创建 puddle 的同时推送一条一次性 `minefire` 特效**，客户端收到后向 `ground` 写入一条 `life: 2` 的地面物自行衰减 —— 快照字段未新增。另需说明：`EVOLVE_B.flame` 的 `kind:'flame'` 灰烬领域当前同样无法绘制（原因相同），该问题不在本任务范围内，未作改动。

---

## 阶段 6：`blood` 噬血之刃

- 改动内容：`server.mjs:2143-2169`（发射）、`server.mjs:1769-1793`（`tickProjectiles` 的 blood 分支）
- 改前：放行阈值写死 `p.hp > p.maxHp * 0.06`，`pierce: WEAPON.bloodPierce`，未去重，不回血
- 改后：阈值与抽血均走 `evoA ? EVOLVE.blood.cost : WEAPON.bloodCost`；`pierce: 6`；弹体带 `hits: {}` / `healN: 0`；命中时 `healN < 6` 则 `+1` 并回 `Math.round(maxHp × 1%)`、封顶 `maxHp`、推 `{k:'bloodheal'}`；`hurtPlayer` 的「最低 1 点」未改动
- 自检：`node --check` 通过
- 实测：

```
OK   blood 进化后穿透=6
OK   blood 抽血 3%（50 → 48）
OK   blood 穿透 6：只打 6 只就停
OK   blood 单发回血 6 次封顶（48 → 54）
OK   blood 推了 6 个 bloodheal 特效
OK   blood 同一只怪多帧只命中一次（去重）
```

- 说明：50 血抽 3% 为 `round(1.5) = 2`（并非 1.5 向下取整），测试按实际取整结果断言。

---

## 阶段 7：`turret` 双生炮台

- 改动内容：`server.mjs:2170-2200`（发射）、`server.mjs:2790-2800`（`tickMinions`）
- 改前：无条件 `for (const mn of minions) if (turret && owner) mn.dead = true`，始终仅 1 座，`mn.cd = WEAPON.turretRate` 写死
- 改后：
  - `n = 2`、`cap = 2`；「现存数 + 要放的数 > cap」时按 `id` 从小到大移除最早的那几座（未进化 cap=1、n=1，行为与原来等价）
  - 第一座在 `p.x,p.y`，第二座在 `p.x + cos(朝向 + 2.35) × 60`、`p.y + sin(...) × 60`；`dirx/diry` 全 0 时放在 `p.y - 60`
  - `rate: 0.7`、伤害 × 0.8、`life` 仍为 `WEAPON.turretLife`
  - `tickMinions`：`mn.cd = mn.rate || WEAPON.turretRate`；`turretshoot` 特效多带一个 `id`（两座各自瞄准）
- 自检：`node --check` 通过
- 实测：

```
OK   turret 进化后一次放 2 座
OK   turret 第二座在朝向对角 60px 外
OK   turret 两座不叠在同一坐标
OK   turret 射速 0.7、伤害 ×0.8（80）
OK   turret 上限 2：第三次施放后仍是 2 座
OK   turret 顶掉的是最早那两座
OK   turret 未进化：依旧只 1 座
OK   turret 打完一轮后 cd 复位成 mn.rate
```

---

## 阶段 8：客户端五处改动（仅此五项）

| # | 位置 | 改动内容 |
|---|---|---|
| 1 | `public\game.js:657-669`（特效分派） | 新增 `case 'iceshatter'`：冰蓝扩散环 + 5 根短冰刺（长短交替） |
| 2 | `public\game.js:2024-2046`（玩家层环刃） | 读取 `p.ev.orbit === 1`，4 刃、半径 130×1.15、刃色改淡蓝 `#bfe9ff`，未进化仍为 2 刃白色 |
| 3 | `public\game.js:2650-2668`（`drawGroundFx`） | 新增 `minefire`：橙红半透明圆 + `sin` 呼吸 + 内层亮黄，最后 0.4s 淡出；与 `kind:'flame'` 的暗紫区分 |
| 4 | `public\game.js:3129-3155`（fx 绘制） | 新增 `iceshatter`（扩散环 + 冰刺）与 `bloodheal`（绿色加号上飘） |
| 5 | `public\game.js:646-656`（`turret` / `turretshoot`） | 由「删除所有炮台再放一座」改为「仅删除同 `id` 的那座」；`turretshoot` 按 `e.id` 查找对应炮台转向，未找到时退回第一座 |

- 未改动：选牌面板、`.slot.evo` 样式、结算面板、HUD 三组栏、`applyState`（`ev` 本来即已解析，`public\game.js:415`）
- 自检：`node --check public\game.js` 无输出
- 实测：沙箱内无法启动浏览器（Edge `mojo platform_channel` 被拒），**外观类结论只能记为「代码审查通过，待真机验收」**。已逐条核对：`ground` 项的 `t/life` 由 `public\game.js:3176` 每帧推进并自动移除，`minefire` 的淡出使用 `g.life - g.t`（而非静态 `life`）。

---

## 阶段 9：一致性副本 + 全套自检

- `node --check server.mjs`：无输出
- `node --check public\game.js`：无输出
- `node tools\_mk_audit.mjs` → `node tools\_mk_fast.mjs` → `node tools\_chk_hash.mjs`：

```
audit same: true
fastDiff: 2
```

> 说明：`_chk_hash.mjs` 原仅打印 `audit same`，为满足验收项 2 补充 `fastDiff`（多行集合差，fast 与主文件仅差 `stageNeedFor` 一行 = 1 删 1 增 = 2 行）。

---

## 阶段 10：新测试脚本

### `tools\_t10_evolve.mjs`（99 条断言，exit 0）

参照 `_t9_evolve.mjs` 的基础框架编写，分两段：
- A 段（vm，卡池/收卡）：六把 Lv5 武器均能掷出 `e:<wid>`、不掷出 `e:<wid>:b`、不再掷出普通卡；`applyUpgrade` 后 `p.evolved[wid] === 1`；进化后该武器整体退出卡池；Lv3 伪造进化卡被拒；`EVOLVE` 总数为 12；**desc 中每个数字均可在 `EVOLVE[wid]` 或 `WEAPON` 中找到来源**（含百分比写法 0.06→6）
- B 段（机制单测）：将 `tickProjectiles` / `fireWeapons` / `tickMinions` / `tickPuddles` 从源码中切出执行，环刃段以 `src.slice('// 环刃：', '// 拾取经验')` 原样注入 `stepOrbit(p)` —— 测试对象为线上实现，非重写副本

### `tools\_t10_dmg.mjs`（30 秒伤害对照）

六把武器各跑 600 tick（30s），同一套假目标，仅切换 `evolved` 有无，两种密度：

```
=== 典型密度（1 只贴身 + 4×4 网格）===
武器     进化前      进化后      倍率     任务单 §5
ice     4534        4515        1.00     1.5
boom    7196        45450       6.32     1.6
orbit   1590        7105        4.47     1.7
mine    14160       15562       1.10     1.7
blood   10741       10789       1.00     1.4
turret  4156        7560        1.82     1.8

=== 密集怪堆（10×8 网格）===
武器     进化前      进化后      倍率     任务单 §5
ice     13336       48790       3.66     1.5
boom    151970      321537      2.12     1.6
orbit   25426       50700       1.99     1.7
mine    61581       104586      1.70     1.7
blood   43291       64606       1.49     1.4
turret  4107        7384        1.80     1.8
```

**该组倍率强依赖同屏怪物摆位，不可作为绝对值参考**，原因均在系数层面：
- `turret` 为单体武器，倍率 ≈ 2 × 0.8 × (0.8/0.7) = 1.83，两种密度均稳定落在 1.8 ✔
- `mine` / `blood` / `orbit` 在怪堆中分别为 1.70 / 1.49 / 1.99，任务单为 1.7 / 1.4 / 1.7 ✔
- `ice` 的穿透收益被「第 3 个目标即炸」截断：实际为「穿透 3 + 炸一圈」，一排怪时几乎无增益（1.00），怪堆中炸到一片方达 3.66
- `boom` 三发走三个角度，假目标排成行列时每发各扫一串（6.32），真正挤成一团时反而互相重叠（2.12）
- 结论：**未为使数字好看而改动任何系数**，`WEAPON` 原表与六条 `EVOLVE` 系数均为任务单原值；装备/被动/暴击参与的实战倍率将比此表更收敛。

### `tools\_t10_live.mjs` + `tools\_mk_t10.mjs`（快照 `ev` 真机断言）

- 需要专用副本的原因：8799/8800 的升级节奏过慢（一关 3 只怪、`need = 10 + level×4.5`），300 秒内无法将单把武器喂到 Lv5，无法产出进化卡。参照 `_mk_fast.mjs` 的写法增加 `_mk_t10.mjs`，生成 `tools\_t10_server.mjs`，仅差两处：`stageNeedFor = 3`、`need = 4 + level×1`。**线上 `server.mjs` 未作任何改动。**
- 机器人策略：朝最近怪的反方向移动（延长存活）、只喂同一把新武器、无目标卡时使用两次刷新、死亡后回基地自动重新 ready
- 实测（`PORT=8801`）：

```
auth ok user= testbot id= 620 port= 8801
--- 结果 ---
目标武器: ice
最高关卡: 11
吃完进化卡: true
快照 ev = {"ice":1}
目标武器 ev 值: 1 (期望 1)
见过的 B 分支卡: （无）
连接存活: true
PASS
```

---

## 阶段 11：回归（全部 exit 0）

离线：

```
_t9_evolve exit=0   _t9_cards exit=0   _t12_evo exit=0   _t12_pool exit=0
_t12_cards exit=0   _t12_dmg exit=0    _t12_skill exit=0 _t12_seed exit=0
_t8_unit exit=0     _t13_hordemap exit=0  _t15_stacks exit=0
_t10_evolve exit=0  _t10_dmg exit=0    _t9_art exit=0
```

`_t9_art.mjs`：各 `drawMonster` type 的 path 数最大为 7，**仍在 14 以内**，`PASS`。

真机（8799 副本，`PORT=8799 DATA_DIR=tools/data node tools\_audit_server.mjs` 后台作业，测完已停止）：

```
_t8_reroll    刷新前 ofw= w:fang,w:chain,w:blade → 刷新后 w:flame,w:orbit,w:burst；DONE
_t14_offers   OK 三组各 3 张 / 9 张不重复 / cm=2.6 / dm=0.92 / cd=1 → PASS
_t12_live     快照更新数 929，最高关卡 6，服务 stall 否 → PASS
_t8_smoke     快照字段 ofw/ofs 齐、hit 事件 18 次、DONE
```

**两个既有测试按新事实调整了断言**（否则将产生假失败）：
- `_t9_evolve.mjs`：`EVOLVE 含 6 条` → 拆为「原有六条齐全」+「总数 12（任务 10 追加 6 条）」
- `_t12_evo.mjs`：原断言 `EVOLVE_B` 键集合 == `EVOLVE` 键集合（B 仅 6 条，EVOLVE 现为 12 条，该等式必然不成立）→ 改为「EVOLVE_B 含 6 条」+「原 EVOLVE 六条仍在」+「EVOLVE_B 键全部在 EVOLVE 内（A/B 成对）」

---

## 阶段 12：版本号

- `public\game.js:109` `const VER = 'v0.13.5'` → `'v0.14.0'`
- `public\index.html:28` `<div id="ver">` 同步改为 `v0.14.0`
- `HANDOFF.md` 未改动（由用户验收后自行更新版本号与上线清单）

---

## 已改文件清单

| 文件 | 改动 |
|---|---|
| `server.mjs` | `EVOLVE` +6 条；`fireWeapons` 的 ice/boom/mine/blood/turret 五段；`tickProjectiles` 的 ice/blood 两段；`tickMinions` 的 mine/turret 两段；`tick()` 的环刃段 |
| `public\game.js` | 特效分派（icshatter/minefire/bloodheal/turret 按 id）；环刃 4 刃绘制；`drawGroundFx` 加 minefire；fx 绘制加 icshatter/bloodheal；`VER` |
| `public\index.html` | `#ver` 文本 |
| `tools\_t10_evolve.mjs` | 新增（99 断言） |
| `tools\_t10_dmg.mjs` | 新增（30s 两档密度对照） |
| `tools\_t10_live.mjs` | 新增（真机 `ev` 断言） |
| `tools\_mk_t10.mjs` | 新增（生成 8801 专用副本） |
| `tools\_t9_evolve.mjs` | 断言随 `EVOLVE` 变为 12 调整 |
| `tools\_t12_evo.mjs` | 断言随 A/B 键集合不再相等调整 |
| `tools\_chk_hash.mjs` | 追加 `fastDiff` 输出 |
| 生成物 | `tools\_audit_server.mjs` / `_fast_server.mjs` / `_t10_server.mjs` 由 `_mk_*.mjs` 重新生成 |

## 三份副本一致性

```
node tools/_chk_hash.mjs
audit same: true
fastDiff: 2
```

`_t10_server.mjs` 有意多差三处（`stageNeedFor`、两处 `need`），仅供 `_t10_live.mjs` 使用，不参与一致性校验。

## 遗留问题 / 未完成事项

1. **客户端外观未在真机查看**：沙箱无法启动浏览器，`iceshatter` / `minefire` / `bloodheal` / 4 刃 / 双炮台五处仅完成代码审查，需用户在 8731 上目视确认。重点检查：两座炮台的朝向线条是否各自跟随、火圈与地图底色是否混叠。
2. **`EVOLVE_B.flame` 的灰烬领域当前无法绘制**：`puddles` 不进入快照，`kind:'flame'` 无对应的 `effects` 下发。该问题在 v0.13 之前即已存在，不在任务 10 范围内，未作改动；minefire 采用「一次性特效」方式规避。
3. **`_t10_live.mjs` 依赖 8801 专用副本**：直接对 8799/8800 运行无法将武器喂到 Lv5（节奏过慢），脚本内已注明运行方式。
4. **`p.orbitHits` 键数量增加**（怪数 × 刃数），单局最多数百个键，进入新局时整表清空，未额外编写清理代码。
