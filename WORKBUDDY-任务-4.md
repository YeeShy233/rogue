# WORKBUDDY 任务单 4 · 第一期：后期压力 + 精英怪 + 一局收尾

> 工程目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。当前版本 v0.6.5（记录榜已按叶哥哥要求删除，**别加回来**）。
> 线上 8731 正跑着，**改动期间别碰它**，全在 8799/8800 测试服验；验完别自己重启 8731，交给叶鲸鲸。
> 叶哥哥已定：死亡规则照旧（倒地 3.5 秒原地复活）、收尾定在第 20 关 Boss、第一期就做下面四样。

## 第 0 节 · 无人值守规矩（沿用前两次）

- 不弹窗、不提权、不改系统设置、不开机自启。
- 每项一节 append 到 `tools\WORKBUDDY-报告-4.md`：改了哪行、怎么验的、数字。
- 最小可回滚改动；改完先 `node --check server.mjs` 和 `node --check public\game.js`。
- **客户端中文只用编辑工具改**（别用 PowerShell 5.1 的 Get-Content/Set-Content，上一轮把中文写花过）。
- 一项卡 25 分钟就跳过，报告里写原因。

## 测试服

```powershell
$env:PORT='8799'; node tools\_audit_server.mjs          # 原样副本
$env:PORT='8800'; $env:BOSS_EVERY='2'; $env:BOSS_HP_MUL='0.2'; node tools\_fast_server.mjs   # 加速服
```

两份副本先同步成当前 `server.mjs` 再动手，改完也保持同步（叶鲸鲸会复查哈希）。

---

## B1 · 难度曲线（server.mjs）

**怪血**（`spawnMonster()`，server.mjs 约 310-335 行）：现在 `hp: kind==='spitter' ? 34+st*9 : kind==='brute' ? 60+st*18 : 24+st*8`。

改成按关卡复利：

```js
const base = kind === 'spitter' ? 34 : kind === 'brute' ? 60 : 24;
const hp = Math.max(base, Math.round(base * Math.pow(1.14, st - 1)));
```

**怪伤**（`hurtPlayer(p, dmg)` 的调用点，约 451、849、boss 冲锋/弹幕、酸液弹 7 点）——伤害统一走一个函数，别散着写：

```js
const stageDmg = (base, st, mul = 1) => Math.round((base + st * base * 0.07) * mul);
```

- 近战接触：`hurtPlayer(best, 5)` → `stageDmg(5, best.stage)`
- 蛮兵接触：`hurtPlayer(best, 10)` → `stageDmg(10, best.stage)`
- 酸液弹：`dmg: 7` → 生成时按 `stageDmg(7, st)` 算好存进去
- Boss 冲锋 18 → `stageDmg(18, best.stage)`；Boss 弹幕里的伤害同样按它处理

**关卡额度**（server.mjs:114）：`Math.min(34, 10 + (stage - 1) * 2)` → `Math.min(45, 10 + (stage - 1) * 2)`。

**移速**：精英与普通怪的 `spd` 额外乘 `Math.min(1.3, 1 + (st - 1) * 0.01)`，别动基础区间。

**验收**：加速服两机器人跑到第 20 关，记录 1/6/10/15/20 关的「怪血、挨一下掉多少血、tick p50/p99、广播字节数」，贴进报告；第 1~5 关的数值必须和改之前一模一样（前期手感不变）。

## B2 · 卡池稀释（server.mjs，`rollOffers()` 约 235 行）

- 保留现有七张基础卡和六把武器，**不改它们的数值**。
- 新增三张「高阶卡」，只在 `p.stage >= 8` 时进池，权重 1：

| id | 名称 | 效果 |
|---|---|---|
| `u:dmg2` | 铁拳 | 攻击 +10 |
| `u:rate2` | 疾风 | 攻速 +25% |
| `u:crit2` | 弱点 | 暴击率 +25% |

- 关卡越高，基础卡权重越低：`w = 1 * Math.max(0.35, 1 - (p.stage - 8) * 0.05)`（`stage < 8` 时为 1）。
- 升级时 `applyUpgrade` 里补这三个 id 的处理（加在现有 `u:dmg` 等分支旁边）。

**验收**：8799 上用脚本把玩家 stage 设到 10（或跑加速服），连续 30 次 `rollOffers` 打印出现的卡 id，确认三张高阶卡会出现、基础卡仍会出现；再确认 stage 5 时三张高阶卡一次都不出现。

## B4 · 第 20 关 Boss 收尾（server + client）

**服务端**（server.mjs）：

1. `const WIN_STAGE = 20;`
2. 记录本局开始时间：第一个玩家 join 进新世界时 `runStartAt = Date.now()`（放在 `makePlayer` 后或 `resetWorld` 之后都可以，别和客户端同名变量混）。
3. `killMonster()` 的 boss 分支：如果 `m.stage === WIN_STAGE`，不再走普通的「加经验/清进度」，而是：
   - 给每个还连着的玩家算 `{ t:'win', time: 秒, kills: 总击杀, lv: p.level }` 单独下发；
   - 记 `won = true`，暂停刷怪和 Boss 出场（`tick()` 里 `if (won) return;` 放在暂停判断后面）；
   - 1.5 秒后自动 `resetWorld()` 并让所有人回到第 1 关（等级、武器、经验清空，名字和 token 保留），同时给所有客户端发 `{ t:'restart' }`。
4. 「再来一局」：客户端点按钮 → 发 `{ t:'restart' }`；服务端收到后立刻执行上面的重置（别等 1.5 秒）。若服务端已经自动重置，这条消息就忽略。

**客户端**（`public\game.js` + `index.html` + `style.css`）：

- 新 DOM `#winbox`（overlay，默认 hidden）：标题「通关！」、三行数据（本局用时 / 总击杀 / 最终等级）、按钮 `#winBtn`「再来一局」。
- 收到 `{t:'win'}` 显示面板、暂停输入、隐藏升级卡；收到 `{t:'restart'}` 隐藏面板、清空本地 P 表、显示「新一轮，走起」toast。
- 样式照抄 `#levelup .lvbox` 那一套（宽度、圆角、配色），别新引字体。
- **不加记录榜、不写 localStorage**。

**验收**：加速服（`BOSS_EVERY=2`）两机器人跑到「第 20 关 Boss」——把 `WIN_STAGE` 临时改成 4 测一次即可，确认：Boss 死 → 两个客户端都收到 win → 1.5 秒后回到第 1 关、`/healthz` 里 players 不变 → 点「再来一局」能立刻重开；全程无未捕获异常。

## A2 · 精英怪（server + client）

- 从第 6 关起，每关按 `Math.min(2, Math.floor((st - 6) / 4) + 1)` 只精英（第 6~9 关 1 只，10 关起 2 只）。
- 精英属性：血量 ×2.5、体积 ×1.25、移速 ×0.85、带一种光环（随机）：
  - `speed`：周围 300 范围普通怪 +25% 移速
  - `shield`：自己每 4 秒获得一次 25% 最大生命的护盾（吸收伤害，`flash` 提示）
  - `split`：死亡时分裂出 2 只 60% 血的小怪
- 精英死亡：给击杀者一次额外三选一（`p.pending++`；若当前不在选卡状态则 `p.up = true; p.offers = rollOffers(p); p.rerolls = REROLL_MAX;`），并掉 6 颗经验球。
- 快照：怪物条目加 `el: 1` 和 `au: 'speed'|'shield'|'split'`（只加字段，不改现有字段），客户端画光环（半透明圈 + 颜色：速度黄、护盾蓝、分裂紫）。
- 精英不占 Boss 的「必须击杀」计数；关底兜底逻辑（`waveLeft <= 0 && monsters.length === 0`）照旧。

**验收**：加速服两机器人跑到第 6 关，确认场上出现带光环的精英、打死掉三选一、分裂精英死后多了 2 只小怪；截图/日志贴报告。

---

## 交付

- `tools\WORKBUDDY-报告-4.md`：每项一节，带实测数字（血量、伤害、tick、广播大小、精英数量）。
- 版本号升 `v0.7.0`（`public\index.html` 的 `#ver`、`public\game.js` 的 `const VER`）。
- 改完把三份服务端（`server.mjs` + 两份测试副本）哈希对齐，报告里写上三个哈希。
- 不重启 8731；真机验收交给叶哥哥/叶鲸鲸。

## 禁改清单（同前，外加）

战斗卡池的基础数值、20Hz 快照结构与现有字段名、`TICK_MS`、cpolar.yml、不引新依赖、不开机自启；**不加记录榜、不写 localStorage、不改手机摇杆参数**。
