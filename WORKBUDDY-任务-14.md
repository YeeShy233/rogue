# 任务 14：第 5 张地图「余烬天穹」（41~50 关）+ 新 Boss + 专属怪

> 开工前先读 `WORKBUDDY-复用地图.md`。目标版本 **v0.15.1**。报告写 `tools\WORKBUDDY-报告-14.md`。

## 第 0 节 开工前必读

- 先读同目录 `WORKBUDDY-复用地图.md`（行号索引、测试地基、踩过的坑），别整仓重读。
- 不碰 8731 正在跑的进程、`tools\cpolar\`、`tools\public-url.txt`；不提权、不弹窗。
- 每完成一项就往 `tools\WORKBUDDY-报告-14.md` 追加一节，别攒到最后。
- 改含中文的源码只用 edit / write，别用 `Get-Content | Set-Content`（会把 UTF-8 写坏）。
- 每改一次 `server.mjs` 立刻跑 `node tools\_mk_audit.mjs`、`node tools\_mk_fast.mjs`，报告贴 `node tools\_chk_hash.mjs`（`audit same: true` / `fastDiff: 2`）。
- 起服务只用后台作业，测完关掉；改前先备份到 `tools\_bak\task14\`。
- 单阶段 25 分钟没进展就跳过，报告里写清卡在哪。

## 1. 现状

- `MAPS`（`server.mjs:118`）只有 4 张，`mapIdxOf`（`:124`）上限硬编码 4，`MODES.cap` 是 40（`server.mjs:523-527`）
- Boss 名池 `BOSS_NAMES`（`server.mjs:1263`）5 个，`bossEvery` 10（狂潮 5），Boss 三阶逻辑在 `tickBoss` 里（`server.mjs:1300` 一带，tier≥3 有落地冲击波）
- 场地危险区 `genHazards`（`server.mjs:1229`）：1 图 rubble、2 图 ice、3 图 lava、4 图 rift 计时生成
- 客户端地图配色表在 `public\game.js:53-57`（1~4 张，`name/bg/accent`）

## 2. 要做什么

1. 第 5 张图 `{ id: 5, name: '余烬天穹', start: 41, end: 50, bg: ['#2a1a1f', '#140a10'], accent: '#ff9ad5' }`
   - `mapIdxOf` 上限 4 → 5；`MODES` 的 `cap` 40 → 50（狂潮仍 0 不封顶）
   - 客户端配色表补第 5 条
2. 新 Boss「灰烬使徒」，进 `BOSS_NAMES` 第 6 位；阶段 50 出现时 `tier` 按现规则算即可
   - 新技能：① 环形火雨（每 2.5s 朝玩家落 3 发带落点预警的火球）② 灰烬分身（血量 <50% 时召唤 2 个 30% 血量的分身，持续 12s，分身不分裂）
   - 复用现成：`fireBossWave`（`server.mjs:1298`）的弹幕思路、`spawnGruntAround`（`server.mjs:1287`）、effects 里的 `slam`/`bossborn`
   - 禁止新写一套 Boss 主循环，在 `tickBoss` 里按 `m.name` 或新增 `m.bossKind` 分支
3. 两种专属怪：
   - `emberling`（焚灵）：半径 15，移速 105，死时原地留 1 个半径 90、持续 3s 的小火圈（复用 `puddles.push({ kind:'minefire' ... })`，火圈伤害走 `tickPuddles`）
   - `sentinel`（灰烬哨兵）：半径 22，移速 55，不追人，站桩每 3s 朝最近玩家射一发慢速弹（复用怪物远程弹逻辑，`spitter` 那套）
   - 种类编码加到怪物快照的 `type` 映射（`server.mjs:3281` 一带，现为 0~7），新加 8/9，客户端 `drawMonster` 补两个外观分支即可
4. 场地危险区 `ash`（落灰区）：半径 170，站里面每秒受 `stageDmg(2, stage)` 且移速 ×0.95；每关 2 个，写进 `genHazards` 的 `mp === 5` 分支

## 3. 数值口径

- 第 5 图怪物血量/伤害按第 4 图 ×1.25；Boss 血 `700 + stage*180`（沿用公式）
- 新怪出现权重：第 41 关起 `emberling` 20%、`sentinel` 12%，其余沿用旧权重表
- 平衡偏移别超过 ±0.3（报告里写清最终值）

## 4. 测试

- `tools\_t14_map5.mjs`（离线 vm）：`mapIdxOf(41..50) === 5`、`genHazards(45)` 出 2 个 ash、Boss 名池含「灰烬使徒」、新怪编码 8/9 在快照映射里
- 真机：8799 用 `BOSS_EVERY=1`、`BOSS_HP_MUL=0.2` 加速跑 50 关，确认 50 关出「灰烬使徒」、火雨/分身真的动、`ash` 圈掉血
- 回归必跑：`_t12_*`、`_t9_evolve/cards/hazard`、`_t8_unit/smoke/reroll`、`_t13_hordemap`、`_t10_evolve`、`_t14_offers`、`_t15_*`

## 5. 验收

1. `node --check` 干净；`_mk_audit`/`_mk_fast`/`_chk_hash` → same true / fastDiff 2
2. 4 张老图配色、危险区、Boss 名池行为一行不改（只加不改）
3. 客户端第 5 图背景/强调色对，新怪看得出是两种不同的东西
4. 报告列出所有改动行号与"只做代码审查、没真机验"的部分

## 6. 别动

- 8731 进程、`data\accounts.json`、老表数值
- 别改 `BOSS_EVERY_OVERRIDE`/`BOSS_HP_MUL` 的默认值（只是给测试用的环境变量）
