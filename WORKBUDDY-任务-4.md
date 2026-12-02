# WORKBUDDY 任务单 4 · 第一期：后期压力 + 精英怪 + 单局收尾

> 工程目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。当前版本 v0.6.5（记录榜已按要求删除，**不得重新加入**）。
> 线上 8731 正在运行，**改动期间不得触动该进程**，全部改动须在 8799 / 8800 测试服验证；验证完成后不得自行重启 8731，交由另一智能体处理。
> 已确认：死亡规则照旧（倒地 3.5 秒原地复活）、收尾设于第 20 关 Boss、第一期仅实施以下四项。

## 第 0 节 · 无人值守规则（沿用前两次）

- 不弹窗、不提权、不修改系统设置、不设置开机自启。
- 每项一节追加至 `tools\WORKBUDDY-报告-4.md`：修改行号、验证方式、实测数据。
- 采用最小可回滚改动；修改完成后先执行 `node --check server.mjs` 与 `node --check public\game.js`。
- **客户端中文仅可使用编辑工具修改**（不得使用 PowerShell 5.1 的 Get-Content / Set-Content，上一轮曾导致中文乱码）。
- 单项受阻 25 分钟即跳过，并在报告中注明原因。

## 测试服

```powershell
$env:PORT='8799'; node tools\_audit_server.mjs          # 原样副本
$env:PORT='8800'; $env:BOSS_EVERY='2'; $env:BOSS_HP_MUL='0.2'; node tools\_fast_server.mjs   # 加速服
```

两份副本须先同步为当前 `server.mjs` 再开始修改，修改完成后保持同步（另一智能体将复查哈希）。

---

## B1 · 难度曲线（server.mjs）

**怪血**（`spawnMonster()`，server.mjs 约 310-335 行）：当前 `hp: kind==='spitter' ? 34+st*9 : kind==='brute' ? 60+st*18 : 24+st*8`。

改为按关卡复利计算：

```js
const base = kind === 'spitter' ? 34 : kind === 'brute' ? 60 : 24;
const hp = Math.max(base, Math.round(base * Math.pow(1.14, st - 1)));
```

**怪伤**（`hurtPlayer(p, dmg)` 的调用点，约 451、849、boss 冲锋 / 弹幕、酸液弹 7 点）——伤害统一由单一函数计算，不得分散书写：

```js
const stageDmg = (base, st, mul = 1) => Math.round((base + st * base * 0.07) * mul);
```

- 近战接触：`hurtPlayer(best, 5)` → `stageDmg(5, best.stage)`
- 蛮兵接触：`hurtPlayer(best, 10)` → `stageDmg(10, best.stage)`
- 酸液弹：`dmg: 7` → 生成时按 `stageDmg(7, st)` 计算并存入
- Boss 冲锋 18 → `stageDmg(18, best.stage)`；Boss 弹幕伤害同样按此处理

**关卡额度**（server.mjs:114）：`Math.min(34, 10 + (stage - 1) * 2)` → `Math.min(45, 10 + (stage - 1) * 2)`。

**移速**：精英与普通怪的 `spd` 额外乘以 `Math.min(1.3, 1 + (st - 1) * 0.01)`，不得修改基础区间。

**验收**：加速服两机器人运行至第 20 关，记录 1 / 6 / 10 / 15 / 20 关的「怪血、单次受击掉血量、tick p50/p99、广播字节数」，写入报告；第 1~5 关数值须与修改前完全一致（前期手感不变）。

## B2 · 卡池稀释（server.mjs，`rollOffers()` 约 235 行）

- 保留现有七张基础卡与六把武器，**不修改其数值**。
- 新增三张「高阶卡」，仅在 `p.stage >= 8` 时进入卡池，权重 1：

| id | 名称 | 效果 |
|---|---|---|
| `u:dmg2` | 铁拳 | 攻击 +10 |
| `u:rate2` | 疾风 | 攻速 +25% |
| `u:crit2` | 弱点 | 暴击率 +25% |

- 关卡越高，基础卡权重越低：`w = 1 * Math.max(0.35, 1 - (p.stage - 8) * 0.05)`（`stage < 8` 时为 1）。
- 升级时在 `applyUpgrade` 中补充这三个 id 的处理（加在现有 `u:dmg` 等分支旁）。

**验收**：在 8799 上通过脚本将玩家 stage 设为 10（或运行加速服），连续 30 次 `rollOffers` 并打印出现的卡 id，确认三张高阶卡会出现且基础卡仍会出现；再确认 stage 5 时三张高阶卡均不出现。

## B4 · 第 20 关 Boss 收尾（server + client）

**服务端**（server.mjs）：

1. `const WIN_STAGE = 20;`
2. 记录本局开始时间：第一个玩家 join 进入新世界时 `runStartAt = Date.now()`（置于 `makePlayer` 后或 `resetWorld` 之后均可，不得与客户端同名变量混淆）。
3. `killMonster()` 的 boss 分支：若 `m.stage === WIN_STAGE`，不再执行常规的「加经验 / 清进度」，改为：
   - 为每个仍连接的玩家单独下发 `{ t:'win', time: 秒, kills: 总击杀, lv: p.level }`；
   - 记录 `won = true`，暂停刷怪与 Boss 出场（`tick()` 中 `if (won) return;` 置于暂停判断之后）；
   - 1.5 秒后自动执行 `resetWorld()` 并使所有玩家返回第 1 关（等级、武器、经验清空，名字与 token 保留），同时向所有客户端发送 `{ t:'restart' }`。
4. 「再来一局」：客户端点击按钮 → 发送 `{ t:'restart' }`；服务端收到后立即执行上述重置（不等待 1.5 秒）。若服务端已完成自动重置，则忽略该消息。

**客户端**（`public\game.js` + `index.html` + `style.css`）：

- 新增 DOM `#winbox`（overlay，默认 hidden）：标题「通关！」、三行数据（本局用时 / 总击杀 / 最终等级）、按钮 `#winBtn`「再来一局」。
- 收到 `{t:'win'}` 后显示面板、暂停输入、隐藏升级卡；收到 `{t:'restart'}` 后隐藏面板、清空本地 P 表、显示「新一轮，走起」toast。
- 样式沿用 `#levelup .lvbox`（宽度、圆角、配色），不得引入新字体。
- **不得加入记录榜、不得写入 localStorage**。

**验收**：加速服（`BOSS_EVERY=2`）两机器人运行至「第 20 关 Boss」——可将 `WIN_STAGE` 临时改为 4 测试一次，确认：Boss 死亡 → 两个客户端均收到 win → 1.5 秒后返回第 1 关、`/healthz` 中 players 不变 → 点击「再来一局」可立即重开；全程无未捕获异常。

## A2 · 精英怪（server + client）

- 自第 6 关起，每关按 `Math.min(2, Math.floor((st - 6) / 4) + 1)` 只精英（第 6~9 关 1 只，10 关起 2 只）。
- 精英属性：血量 ×2.5、体积 ×1.25、移速 ×0.85、携带一种光环（随机）：
  - `speed`：周围 300 范围普通怪移速 +25%
  - `shield`：自身每 4 秒获得一次相当于 25% 最大生命的护盾（吸收伤害，`flash` 提示）
  - `split`：死亡时分裂出 2 只 60% 血量的怪物
- 精英死亡：为击杀者提供一次额外三选一（`p.pending++`；若当前不在选卡状态则 `p.up = true; p.offers = rollOffers(p); p.rerolls = REROLL_MAX;`），并掉落 6 颗经验球。
- 快照：怪物条目增加 `el: 1` 与 `au: 'speed'|'shield'|'split'`（仅增加字段，不修改现有字段），客户端绘制光环（半透明圈 + 颜色：速度黄、护盾蓝、分裂紫）。
- 精英不占用 Boss 的「必须击杀」计数；关底兜底逻辑（`waveLeft <= 0 && monsters.length === 0`）照旧。

**验收**：加速服两机器人运行至第 6 关，确认场上出现带光环的精英、击杀后触发三选一、分裂精英死亡后额外生成 2 只怪物；截图 / 日志写入报告。

---

## 交付

- `tools\WORKBUDDY-报告-4.md`：每项一节，附实测数据（血量、伤害、tick、广播大小、精英数量）。
- 版本号升至 `v0.7.0`（`public\index.html` 的 `#ver`、`public\game.js` 的 `const VER`）。
- 修改完成后将三份服务端（`server.mjs` + 两份测试副本）哈希对齐，报告中列出三个哈希。
- 不重启 8731；真机验收交由负责人 / 另一智能体处理。

## 禁改清单（同前，另加）

战斗卡池的基础数值、20Hz 快照结构与现有字段名、`TICK_MS`、cpolar.yml；不引入新依赖、不设置开机自启；**不得加入记录榜、不得写入 localStorage、不得修改手机摇杆参数**。
