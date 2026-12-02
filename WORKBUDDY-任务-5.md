# WORKBUDDY 任务单 5 · 难度曲线 + 卡池（无尽模式）

> 工程目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。当前版本 v0.6.5。
> 线上 8731 正跑着，**改动期间别碰它**，全在 8799/8800 测试服验；验完别自己重启 8731。
> 本单只做 B1（难度曲线）和 B2（卡池稀释），做完升 v0.6.6 收口。
> 报告 append 到 `tools\WORKBUDDY-报告-5.md`。

## 第 0 节 · 已定的设计变更（叶哥哥 2026-11-16 定）

1. **无尽模式，没有终点**：可以一直打下去，不做过关、不设 `WIN_STAGE`。
   - 任务单 4 的 **B4（第 20 关 Boss 收尾）作废**，别加 `win` / `restart` 协议，别加 `#winbox`。
   - 关卡数、每关额度、怪血、怪伤都不封顶，一直涨。
2. **B2 照任务单 4 的表做**（三张高阶卡，外加「暴伤」共四张；基础卡随关卡降权），数值不改。
3. **暴击两条线（叶哥哥 2026-11-16 定）**：暴击率封顶改成 **100%**；另外新增一张「暴伤」高阶卡，**暴击伤害倍率不设上限**，一直叠。
4. 记录榜、localStorage 一律不碰（记录榜已删，别加回来）。

## 第 0.1 节 · 无人值守规矩（沿用）

- 不弹窗、不提权、不改系统设置、不开机自启。
- 每项一节 append 到 `tools\WORKBUDDY-报告-5.md`：改了哪行、怎么验的、数字。
- 最小可回滚改动；改完先 `node --check server.mjs` 和 `node --check public\game.js`。
- **客户端中文只用编辑工具改**（别用 PowerShell 5.1 的 Get-Content/Set-Content）。
- 一项卡 25 分钟就跳过，报告里写原因。

## 测试服

```powershell
$env:PORT='8799'; node tools\_audit_server.mjs
$env:PORT='8800'; $env:BOSS_EVERY='2'; $env:BOSS_HP_MUL='0.2'; node tools\_fast_server.mjs
```

两份副本开工前先按 `server.mjs` 对齐（先比 SHA256，不一样就整份覆盖），改完再对齐一次。

---

## B1 · 难度曲线（server.mjs）

### 1. 怪血（`spawnMonster()`，server.mjs:330）

现状：

```js
hp: kind === 'spitter' ? 34 + st * 9 : kind === 'brute' ? 60 + st * 18 : 24 + st * 8,
```

改成按关卡复利（`st` 是 `avgStage()`，浮点，取整用 `Math.round`）：

```js
const base = kind === 'spitter' ? 43 : kind === 'brute' ? 78 : 32;
m.hp = Math.max(base, Math.round(base * Math.pow(1.14, st - 1)));
```

> **为什么 base 是 43/78/32，不是任务单 4 写的 34/60/24**：任务单 4 同时要求「第 1~5 关数值和改之前一模一样」，可它给的 base 会把第 1 关血量从 32/43/78 砍到 24/34/60（−25%）。两 条打架，叶鲸鲸按「前期不变」这条走，取了现在第 1 关的实测值当 base。
> 三档对照（第 1 / 5 / 10 / 15 / 20 关）：

| 关卡 | 现状 小兵/酸液/蛮兵 | 本单 C 案 | 任务单 4 原式 B 案 |
|---|---|---|---|
| 1 | 32 / 43 / 78 | 32 / 43 / 78 | 24 / 34 / 60 |
| 5 | 64 / 79 / 132 | 54 / 73 / 132 | 41 / 57 / 101 |
| 10 | 104 / 124 / 240 | 104 / 140 / 254 | 78 / 111 / 195 |
| 15 | 144 / 169 / 330 | 200 / 269 / 488 | 150 / 213 / 376 |
| 20 | 184 / 214 / 420 | 386 / 518 / 940 | 289 / 410 / 723 |

> 若叶哥哥改口要 B 案，只改上面那行 base 常量即可，别的不用动。

### 2. 怪伤：统一走一个函数

在 `hurtPlayer`（server.mjs:451）前面加：

```js
const stageDmg = (base, st, mul = 1) => Math.round((base + (st - 1) * base * 0.07) * mul);
```

> 用 `(st - 1)` 不用 `st`：任务单 4 的写法在 st=1 时是 base×1.07，第 1 关会比现在疼 7%，跟「前期不变」冲突。

调用点全部换掉，一个也别漏（行号按当前 server.mjs）：

| 位置 | 现状 | 改成 |
|---|---|---|
| server.mjs:853 近战接触 | `hurtPlayer(best, m.kind === 'brute' ? 10 : 5)` | `hurtPlayer(best, stageDmg(m.kind === 'brute' ? 10 : 5, best.stage))` |
| server.mjs:391 Boss 冲锋 | `hurtPlayer(best, 18)` | `stageDmg(18, best.stage)` |
| server.mjs:432 Boss 贴身 | `hurtPlayer(best, 14)` | `stageDmg(14, best.stage)` |
| server.mjs:417 Boss 弹幕 | `dmg: 10` | 生成时 `dmg: stageDmg(10, m.stage)` |
| server.mjs:842 酸液弹 | `dmg: 7` | 生成时 `dmg: stageDmg(7, st)`（用当次 `avgStage()`，生成时算好存进弹体） |

`hurtPlayer` 本身不改签名，怪物 AOE 也别在 `hurtPlayer` 里再乘一次，避免叠加。

### 3. 每关额度（server.mjs:114）不封顶

```js
const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : 10 + (stage - 1) * 2;
```

去掉 `Math.min(34, …)` 和任务单 4 的 `Math.min(45, …)`。第 20 关额度 48，第 30 关 68。

### 4. 移速（`spawnMonster()`，server.mjs:332）

`spd` 末了乘一档，**基础区间不动**：

```js
const spdMul = Math.min(1.3, 1 + (st - 1) * 0.01);
spd: (原式) * spdMul,
```

1.3 的顶留着——不封顶会跑得比玩家（260）快，后期没法玩。精英怪的 0.85 乘在它自己那边（A2，本轮不做）。

### 验收（B1）

加速服（`BOSS_EVERY=2`、`BOSS_HP_MUL=0.2`）两机器人跑到第 20 关，再各往后跑到 25、30 关，记录：

- 第 1 / 5 / 6 / 10 / 15 / 20 / 25 / 30 关的：小兵·酸液·蛮兵 血量、挨一下掉多少血（对玩家实际扣血）
- 第 1~5 关的数值要和改之前**逐项一致**（改之前先在同一份副本上跑一遍基线，存报告）
- tick p50 / p99（毫秒）、每 tick 广播字节数
- 单关耗时（从进关到结算），看无尽后期会不会拖成一关十分钟

报告里贴表格。第 1~5 关有任何一项对不上，先停下查，别往下做。

---

## B2 · 卡池稀释（server.mjs，`rollOffers()` :235、`applyUpgrade()` :268）

### 1. 四张高阶卡（新数组，加在 `STAT_CARDS` 后面）

```js
const HIGH_CARDS = [
  { id: 'u:dmg2', name: '铁拳', desc: '攻击力 +10', ic: '🥊' },
  { id: 'u:rate2', name: '疾风', desc: '攻速 +25%', ic: '🌀' },
  { id: 'u:crit2', name: '弱点', desc: '暴击率 +25%', ic: '🎯' },
  { id: 'u:cdmg', name: '暴伤', desc: '暴击伤害 +0.5 倍', ic: '💢' },
];
```

### 2. 暴击改成「率 + 伤」两条线

现有 `rollDmg()`（server.mjs:462）里暴击是硬编码 ×2：

```js
const crit = Math.random() < p.crit;
return { dmg: ..., (crit ? 2 : 1) ..., crit };
```

改法：

- `makePlayer()`（server.mjs:142）加一项 `critMul: 2`，跟 `crit: 0.06` 放一起
- `rollDmg()` 里 `crit ? 2 : 1` → `crit ? p.critMul : 1`
- 暴击率上限 **0.75 → 1（100%）**：`applyUpgrade` 里 `u:crit`（server.mjs:285）和下面的 `u:crit2` 都用 `Math.min(1, …)`
- 暴击伤害**不设上限**：`u:cdmg` 就 `p.critMul += 0.5`，一直加

> 客户端 `game.js:430` 面板已经在显示暴击率百分比，100% 会显示成 100%，不用改；快照字段 `cr` 不动。

### 3. 权重

`rollOffers()` 里：

```js
const highOK = p.stage >= 8;
const baseW = highOK ? Math.max(0.35, 1 - (p.stage - 8) * 0.05) : 1;
```

- 七张基础卡 `w` 从 `1` 改成 `baseW`（只改 `STAT_CARDS` 那七张，**武器权重 1.7 / 1.25 不动**）
- `highOK` 时把四张高阶卡以 `w: 1` 推进 `pool`（不进 `wpool`，「首抽保底武器」那条逻辑别动）

### 4. `applyUpgrade` 补分支（加在现有分支旁边）

```js
case 'u:dmg2': p.dmg += 10; break;
case 'u:rate2': p.atkSpeed *= 1.25; break;
case 'u:crit2': p.crit = Math.min(1, p.crit + 0.25); break;
case 'u:cdmg': p.critMul += 0.5; break;
```

顺手把 `u:crit`（server.mjs:285）的 `Math.min(0.75, …)` 改成 `Math.min(1, …)`。

### 验收（B2）

只在测试服副本里加一条临时调试分支（`_audit_server.mjs`，`CARD_DEBUG` 环境变量控制），跑完删掉、不留在交付里：

1. 把某玩家 `p.stage` 直接设成 10，连调 `rollOffers()` 30 次，打印每次那三个 id：确认 `u:dmg2` / `u:rate2` / `u:crit2` / `u:cdmg` 四张都出现过，基础卡也还在出现
2. 同一法设 `p.stage = 5`，调 30 次：四张高阶卡**一次都不许出现**
3. 设 `p.stage = 20`，30 次：基础卡出现比例应明显低于高阶卡，贴统计（各 id 出现次数）
4. 暴击两条线单独验一行：连给 5 次 `u:crit2`，看 `p.crit` 停在 1.000 不再涨；连给 3 次 `u:cdmg`，`p.critMul` 从 2 涨到 3.5，**没有上限**；再拿 `rollDmg()` 打 200 次，暴击那部分伤害确实按 `p.critMul` 倍算（打印 min/mean/max 对照 `p.dmg × mul × critMul`）

---

## 交付

- `tools\WORKBUDDY-报告-5.md`：B1、B2 各一节，带实测数字
- 版本 `v0.6.5` → `v0.6.6`：`public\index.html` 的 `#ver`、`public\game.js` 的 `const VER`
- 三份服务端（`server.mjs` + `_audit_server.mjs` + `_fast_server.mjs`）SHA256 对齐，报告里写三个哈希
- 不重启 8731，真机验收交给叶哥哥 / 叶鲸鲸

## 禁改清单

基础卡与武器的现有数值、20Hz 快照结构与字段名、`TICK_MS`、`cpolar.yml`、不引新依赖、不开机自启；**不加记录榜、不写 localStorage、不改手机摇杆参数、不加通关/重开流程**。
