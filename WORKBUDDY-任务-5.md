# WORKBUDDY 任务单 5 · 难度曲线 + 卡池（无尽模式）

> 工程目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。当前版本 v0.6.5。
> 线上 8731 正在运行，**改动期间不得触动该进程**，全部改动须在 8799 / 8800 测试服验证；验证完成后不得自行重启 8731。
> 本单仅实施 B1（难度曲线）与 B2（卡池稀释），完成后升至 v0.6.6 收口。
> 报告追加至 `tools\WORKBUDDY-报告-5.md`。

## 第 0 节 · 已确定的设计变更（负责人 2026-11-16 确定）

1. **无尽模式，无终点**：可持续进行，不设通关流程、不设 `WIN_STAGE`。
   - 任务单 4 的 **B4（第 20 关 Boss 收尾）作废**，不得增加 `win` / `restart` 协议，不得增加 `#winbox`。
   - 关卡数、每关额度、怪血、怪伤均不封顶，持续增长。
2. **B2 按任务单 4 的表格实施**（三张高阶卡，另加「暴伤」共四张；基础卡随关卡降权），数值不变。
3. **暴击两条线（负责人 2026-11-16 确定）**：暴击率上限改为 **100%**；另新增一张「暴伤」高阶卡，**暴击伤害倍率不设上限**，可无限叠加。
4. 记录榜、localStorage 一律不得触及（记录榜已删除，不得重新加入）。

## 第 0.1 节 · 无人值守规则（沿用）

- 不弹窗、不提权、不修改系统设置、不设置开机自启。
- 每项一节追加至 `tools\WORKBUDDY-报告-5.md`：修改行号、验证方式、实测数据。
- 采用最小可回滚改动；修改完成后先执行 `node --check server.mjs` 与 `node --check public\game.js`。
- **客户端中文仅可使用编辑工具修改**（不得使用 PowerShell 5.1 的 Get-Content / Set-Content）。
- 单项受阻 25 分钟即跳过，并在报告中注明原因。

## 测试服

```powershell
$env:PORT='8799'; node tools\_audit_server.mjs
$env:PORT='8800'; $env:BOSS_EVERY='2'; $env:BOSS_HP_MUL='0.2'; node tools\_fast_server.mjs
```

两份副本开工前须先按 `server.mjs` 对齐（先比较 SHA256，不一致则整份覆盖），修改完成后再对齐一次。

---

## B1 · 难度曲线（server.mjs）

### 1. 怪血（`spawnMonster()`，server.mjs:330）

现状：

```js
hp: kind === 'spitter' ? 34 + st * 9 : kind === 'brute' ? 60 + st * 18 : 24 + st * 8,
```

改为按关卡复利计算（`st` 为 `avgStage()`，浮点，取整使用 `Math.round`）：

```js
const base = kind === 'spitter' ? 43 : kind === 'brute' ? 78 : 32;
m.hp = Math.max(base, Math.round(base * Math.pow(1.14, st - 1)));
```

> **base 取 43/78/32 而非任务单 4 的 34/60/24 的原因**：任务单 4 同时要求「第 1~5 关数值与修改前完全一致」，但其给定的 base 会使第 1 关血量由 32/43/78 降至 24/34/60（−25%），两项要求冲突。本次实施以「前期不变」为准，取当前第 1 关实测值作为 base。
> 三档对照（第 1 / 5 / 10 / 15 / 20 关）：

| 关卡 | 现状 小兵/酸液/蛮兵 | 本单 C 案 | 任务单 4 原式 B 案 |
|---|---|---|---|
| 1 | 32 / 43 / 78 | 32 / 43 / 78 | 24 / 34 / 60 |
| 5 | 64 / 79 / 132 | 54 / 73 / 132 | 41 / 57 / 101 |
| 10 | 104 / 124 / 240 | 104 / 140 / 254 | 78 / 111 / 195 |
| 15 | 144 / 169 / 330 | 200 / 269 / 488 | 150 / 213 / 376 |
| 20 | 184 / 214 / 420 | 386 / 518 / 940 | 289 / 410 / 723 |

> 若负责人改为采用 B 案，仅需修改上述 base 常量，其余不变。

### 2. 怪伤：统一由单一函数计算

在 `hurtPlayer`（server.mjs:451）之前增加：

```js
const stageDmg = (base, st, mul = 1) => Math.round((base + (st - 1) * base * 0.07) * mul);
```

> 采用 `(st - 1)` 而非 `st`：任务单 4 的写法在 st=1 时为 base×1.07，第 1 关伤害比现状高 7%，与「前期不变」冲突。

调用点须全部替换，不得遗漏（行号按当前 server.mjs）：

| 位置 | 现状 | 改成 |
|---|---|---|
| server.mjs:853 近战接触 | `hurtPlayer(best, m.kind === 'brute' ? 10 : 5)` | `hurtPlayer(best, stageDmg(m.kind === 'brute' ? 10 : 5, best.stage))` |
| server.mjs:391 Boss 冲锋 | `hurtPlayer(best, 18)` | `stageDmg(18, best.stage)` |
| server.mjs:432 Boss 贴身 | `hurtPlayer(best, 14)` | `stageDmg(14, best.stage)` |
| server.mjs:417 Boss 弹幕 | `dmg: 10` | 生成时 `dmg: stageDmg(10, m.stage)` |
| server.mjs:842 酸液弹 | `dmg: 7` | 生成时 `dmg: stageDmg(7, st)`（使用当次 `avgStage()`，生成时计算并存入弹体） |

`hurtPlayer` 本身不修改签名；怪物 AOE 不得在 `hurtPlayer` 内再次乘算，避免叠加。

### 3. 每关额度（server.mjs:114）不封顶

```js
const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : 10 + (stage - 1) * 2;
```

移除 `Math.min(34, …)` 与任务单 4 的 `Math.min(45, …)`。第 20 关额度为 48，第 30 关为 68。

### 4. 移速（`spawnMonster()`，server.mjs:332）

`spd` 末尾乘以系数，**基础区间不变**：

```js
const spdMul = Math.min(1.3, 1 + (st - 1) * 0.01);
spd: (原式) * spdMul,
```

保留 1.3 上限——不封顶时会快于玩家（260），后期无法进行。精英怪的 0.85 于其自身逻辑处理（A2，本轮不实施）。

### 验收（B1）

加速服（`BOSS_EVERY=2`、`BOSS_HP_MUL=0.2`）两机器人运行至第 20 关，再分别运行至 25、30 关，记录：

- 第 1 / 5 / 6 / 10 / 15 / 20 / 25 / 30 关的：小兵·酸液·蛮兵血量、单次受击掉血量（对玩家实际扣血）
- 第 1~5 关数值须与修改前**逐项一致**（修改前先在同一份副本上运行基线，结果存入报告）
- tick p50 / p99（毫秒）、每 tick 广播字节数
- 单关耗时（从进关到结算），评估无尽后期单关耗时是否过长

报告中以表格呈现。第 1~5 关存在任何一项不一致时，须先排查，不得继续后续工作。

---

## B2 · 卡池稀释（server.mjs，`rollOffers()` :235、`applyUpgrade()` :268）

### 1. 四张高阶卡（新数组，加在 `STAT_CARDS` 之后）

```js
const HIGH_CARDS = [
  { id: 'u:dmg2', name: '铁拳', desc: '攻击力 +10', ic: '🥊' },
  { id: 'u:rate2', name: '疾风', desc: '攻速 +25%', ic: '🌀' },
  { id: 'u:crit2', name: '弱点', desc: '暴击率 +25%', ic: '🎯' },
  { id: 'u:cdmg', name: '暴伤', desc: '暴击伤害 +0.5 倍', ic: '💢' },
];
```

### 2. 暴击改为「率 + 伤」两条线

现有 `rollDmg()`（server.mjs:462）中暴击为硬编码 ×2：

```js
const crit = Math.random() < p.crit;
return { dmg: ..., (crit ? 2 : 1) ..., crit };
```

修改方案：

- `makePlayer()`（server.mjs:142）增加 `critMul: 2`，与 `crit: 0.06` 并列
- `rollDmg()` 中 `crit ? 2 : 1` → `crit ? p.critMul : 1`
- 暴击率上限 **0.75 → 1（100%）**：`applyUpgrade` 中 `u:crit`（server.mjs:285）与下述 `u:crit2` 均使用 `Math.min(1, …)`
- 暴击伤害**不设上限**：`u:cdmg` 执行 `p.critMul += 0.5`，可无限叠加

> 客户端 `game.js:430` 面板已显示暴击率百分比，100% 显示为 100%，无需修改；快照字段 `cr` 不变。

### 3. 权重

`rollOffers()` 中：

```js
const highOK = p.stage >= 8;
const baseW = highOK ? Math.max(0.35, 1 - (p.stage - 8) * 0.05) : 1;
```

- 七张基础卡 `w` 由 `1` 改为 `baseW`（仅修改 `STAT_CARDS` 的七张，**武器权重 1.7 / 1.25 不变**）
- `highOK` 为真时将四张高阶卡以 `w: 1` 推入 `pool`（不进入 `wpool`，「首抽保底武器」逻辑不变）

### 4. `applyUpgrade` 补充分支（加在现有分支旁）

```js
case 'u:dmg2': p.dmg += 10; break;
case 'u:rate2': p.atkSpeed *= 1.25; break;
case 'u:crit2': p.crit = Math.min(1, p.crit + 0.25); break;
case 'u:cdmg': p.critMul += 0.5; break;
```

同时将 `u:crit`（server.mjs:285）的 `Math.min(0.75, …)` 改为 `Math.min(1, …)`。

### 验收（B2）

仅在测试服副本中增加一条临时调试分支（`_audit_server.mjs`，由 `CARD_DEBUG` 环境变量控制），验证后删除，不保留于交付物：

1. 将某玩家 `p.stage` 直接设为 10，连续调用 `rollOffers()` 30 次，打印每次的三个 id：确认 `u:dmg2` / `u:rate2` / `u:crit2` / `u:cdmg` 四张均出现过，且基础卡仍会出现
2. 以同一方法设 `p.stage = 5`，调用 30 次：四张高阶卡**一次均不得出现**
3. 设 `p.stage = 20`，调用 30 次：基础卡出现比例应明显低于高阶卡，附统计（各 id 出现次数）
4. 暴击两条线单独验证：连续授予 5 次 `u:crit2`，确认 `p.crit` 停在 1.000 不再增长；连续授予 3 次 `u:cdmg`，确认 `p.critMul` 由 2 增至 3.5，**无上限**；再以 `rollDmg()` 攻击 200 次，确认暴击伤害按 `p.critMul` 倍计算（打印 min/mean/max，与 `p.dmg × mul × critMul` 对照）

---

## 交付

- `tools\WORKBUDDY-报告-5.md`：B1、B2 各一节，附实测数据
- 版本 `v0.6.5` → `v0.6.6`：`public\index.html` 的 `#ver`、`public\game.js` 的 `const VER`
- 三份服务端（`server.mjs` + `_audit_server.mjs` + `_fast_server.mjs`）SHA256 对齐，报告中列出三个哈希
- 不重启 8731，真机验收交由负责人 / 另一智能体处理

## 禁改清单

基础卡与武器的现有数值、20Hz 快照结构与字段名、`TICK_MS`、`cpolar.yml`；不引入新依赖、不设置开机自启；**不得加入记录榜、不得写入 localStorage、不得修改手机摇杆参数、不得增加通关 / 重开流程**。
