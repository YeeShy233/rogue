# 任务 14 报告：第 5 张地图「余烬天穹」（41~50 关）+ 新 Boss + 专属怪

版本：`v0.15.0 → v0.15.1`（`public/game.js` 的 `VER` 与 `public/index.html` 的 `#ver` 两处同步）。
分支状态：仅在本地修改文件并运行 vm/8799 验收脚本；**8731 线上服、`tools/public-url.txt`、`tools/cpolar/`、`data/accounts.json` 全程未触碰**。

---

## 0 开工前

- 已阅读 `WORKBUDDY-复用地图.md`，按行号索引定位各函数，未整仓重读。
- 已阅读 `WORKBUDDY-任务-14.md` 第 0 节无人值守规矩，逐项遵守。
- 备份（`tools/_bak/task14/`，时间戳 20261202-123717）：
  - `server.mjs`、`game.js`、`index.html`、`style.css` 各一份。
- 副本重生成 + 基线自检：
  ```
  $ node tools/_mk_audit.mjs && node tools/_mk_fast.mjs
  _audit2.mjs ok ... server copy ok ... written fast server
  $ node tools/_chk_hash.mjs
  audit same: true
  fastDiff: 2
  ```
- 未提权、未弹窗；8731 与 cpolar/public-url 未改动。

---

## 1 第 5 张图「余烬天穹」与 map 上限

- `server.mjs:123` `MAPS` 新增第 5 条 `{ id:5, name:'余烬天穹', start:41, end:50, bg:['#2a1a1f','#140a10'], accent:'#ff9ad5' }`（原 4 条未改动任何一行）。
- `server.mjs:125` `mapIdxOf` 上限 `Math.min(4,...)` → `Math.min(5,...)`。
- `server.mjs:527/529` `MODES` `standard`/`onelife` 的 `cap` 40 → 50（狂潮仍为 0，不封顶）。
- `server.mjs:665`（`clearStage` 解锁）`Math.min(4,...)` → `Math.min(5,...)`；`server.mjs:3950`（`map` 消息）`idx > 4` → `idx > 5`。
- 客户端：`public/game.js:53` `MAP_PALETTE` 补充第 5 条、`public/game.js:67` `mapInfoOf` 上限 5、`public/game.js:3526` 地图选择循环 `mi <= 4` → `mi <= 5`；`VER`/`#ver` 升至 `v0.15.1`。

验收 2（4 张老图配色/危险区/Boss 名池未改动任何一行）已满足：老图 `MAPS` 条目、`genHazards` 的 rubble/ice/lava/rift 分支、`BOSS_NAMES` 前 5 个名字全部未改动。

---

## 2 新 Boss「灰烬使徒」

- `server.mjs:1303` `BOSS_NAMES` 新增第 6 位「灰烬使徒」。
- `server.mjs:1313~1320` `spawnBoss`：`isAsh = mapIdxOf(stage)===5`，第 5 图取 `BOSS_NAMES[5]`（灰烬使徒），其余图沿用 `BOSS_NAMES[(stage/bossEvery-1) % 5]`（前 5 名循环，老图行为不变）；同时写入 `bossKind:'ash'`。`tier` 按现有规则（`bossIdx>=5?3:>=3?2:1`）计算，第 50 关 `bossIdx=5` → 三阶。
- 新技能（均在 `bossTick` 内按 `m.bossKind` 分支追加，未另写 Boss 主循环）：
  - **环形火雨**（`server.mjs:1438~1450`）：`cdFire` 每 2.5s 朝玩家周围落 3 发，每发生成一个 `minions kind:'ashfall'`（落点预警 0.9s）+ `effects meteorwarn`（复用陨石预警视觉）。
  - **灰烬分身**（`server.mjs:1452~1468`）：血量 <50% 时召唤 2 个 30% 血量的分身（`kind:'boss'`、`bossKind:'ashclone'`、`name:'灰烬分身'`、`tier:1`、`ashCloneT:12`、`cdSummon:999` 不召唤）。
- `server.mjs:1576` `killMonster`：`ashclone` 走普通死亡（给予击杀+经验球），**不**触发真 Boss 结算/清关。
- `server.mjs:1345 一带` `bossTick` 开头：`ashCloneT` 倒计时，12s 后 `m.dead=true` 自行消散（不分裂）。
- `server.mjs:2765` `tickMinions` 新增 `ashfall` 分支：到点对圈内玩家 `hurtPlayer(stageDmg(9, stage))`，并 `effects meteor` 收掉预警圈。

---

## 3 专属怪 + ash 落灰区

- 专属怪（`spawnMonster`，`server.mjs:1151~1155` 权重 / `1173~1174` 数值）：
  - `emberling` 焚灵：半径 15、移速 105、权重 20%（第 41 关起）。近战 `stageDmg(6)`，死亡原地留火圈（`server.mjs:1613`，见下）。
  - `sentinel` 灰烬哨兵：半径 22、移速 55、权重 12%。站桩不追人，每 3s 朝最近玩家射一发慢速弹（速度 190、`stageDmg(7)`，复用 spitter 的 `mbullets` 那套）。
  - 怪物 tick 新增两分支（`server.mjs:3277` emberling 追打 / `3288` sentinel 站桩射击）。
- 焚灵火圈（`server.mjs:1613`）：死亡时 `puddles.push({ kind:'minefire', r:90, life:3, hostile:true, dmg:2, ... })` + `effects minefire`（复用火圈视觉）；`tickPuddles` 增加 `hostile` 分支（`server.mjs` 约 2840），敌对圈伤害玩家不伤害怪物。
- 快照 `type` 映射（`server.mjs:3436`）：`emberling→8`、`sentinel→9`。
- 落灰区 `ash`（`server.mjs:1286` genHazards `mp===5` 出 2 个 r170；`1292` `hazardSpeedMul` 乘 0.95；`3181` 每秒 `stageDmg(2,stage)` 掉血）。
- 客户端：`drawMonster` 补充 `m.type===8`（焚灵小火苗）/ `m.type===9`（哨兵灰黑柱）两个外观分支；`drawHazards` 补充 `ash`（灰粉半透明圈 + 飘落灰点）。

数值口径核对：第 5 图新怪血量/伤害按第 4 图（grunt base 32 / 伤害 5）约 ×1.25 → emberling base 40、伤害 6，sentinel base 60、子弹伤害 7（口径记录于本报告，无 ±0.3 之外偏移）。

---

## 4 测试

### 4.1 离线 `tools/_t14_map5.mjs`（新增，42 项断言 ALL PASS）

`mapIdxOf(41..50)=5`（且 1~40 老图不变、51 封 5）、`genHazards(45)` 出 2 个 `ash(r170)`、老图 rubble/ice/lava/rift 行为不变、`BOSS_NAMES` 6 个且第 6 位为灰烬使徒（前 5 名不变）、快照 `emberling=8`/`sentinel=9`、客户端第 5 图配色与 `drawMonster`/`drawHazards`/地图循环、`MODES.cap=50`、`ashfall`/`ashclone` 落地。

### 4.2 真机 `tools/_t14_live.mjs`（8799，`BOSS_EVERY=1`/`BOSS_HP_MUL=0.2`，PASS）

```
选第 5 图 mapIdx=5 / 开局进第 41 关 st=41
Boss 是灰烬使徒（快照 nm=灰烬使徒）
hz 快照含 ash 落灰区（2 个 r170）
ash 圈掉血（站圈内 HP 下降）
环形火雨真的动（收到 meteorwarn 预警）
灰烬分身真的召（快照出现灰烬分身）
推进到第 50 关（maxStage=50）
第 50 关 Boss 仍是灰烬使徒
```

### 4.3 回归（18 项全 PASS，0 FAIL）

离线 13 项：`_t12_pool/evo/cards/dmg/skill/seed`、`_t9_evolve/cards`、`_t8_unit`、`_t13_hordemap`、`_t10_evolve`、`_t15_stacks`、`_t14_map5`。
真机 5+1 项：`_t9_hazard`、`_t8_smoke`、`_t8_reroll`、`_t14_offers`、`_t15_live_info`、`_t12_live`。

> 一处回归适配：`_t13_hordemap.mjs` 的 `grabBlock` 原硬编码 `slice(start, start+6)`（按 4 张图 6 行编写）。`MAPS` 增加第 5 条后变为 7 行，`slice` 将遗漏收尾的 `];` 导致语法错误。已改为与 `_t14_map5` 一致的「按收尾 `];` 检测」写法，测试断言本身未改动任何一行（仍只验证老图 1~4 的行为）。

---

## 5 验收

1. `node --check server.mjs`、`node --check public/game.js` 均无输出；`_mk_audit`/`_mk_fast`/`_chk_hash` → `audit same: true`、`fastDiff: 2`。
2. 4 张老图配色、危险区、Boss 名池行为未改动任何一行（仅新增）。
3. 客户端第 5 图背景/强调色、两个新怪外观已添加（仅完成代码审查，未启动浏览器查看渲染）。
4. 改动行号见上三节；「仅完成代码审查、未真机验证」的部分见下。

## 6 仅完成代码审查、未真机验证（如实标注）

- **客户端渲染外观**：第 5 图背景/强调色、`drawMonster` 8/9 两个新怪外观、`drawHazards` ash 落灰区视觉——仅完成 `_t14_map5` 的源码存在性断言，**未启动浏览器**查看实际渲染效果。
- **emberling/sentinel 实战**：权重、数值、tick 分支仅完成代码审查 + 快照 type 映射断言；8799 真机为 `BOSS_EVERY=1`（纯 Boss 关，不出普通怪），故**未在真机观察到焚灵/哨兵刷出并作战**。
- **灰烬分身 12s 消散**：真机已确认「半血召分身」，但「12s 后自行消散」仅完成代码审查（真机中分身会被清关/击杀提前结束，未单独观察满 12s）。
- **环形火雨伤害**：真机已确认「落点预警确实下发」（meteorwarn），但「到点对玩家掉血」仅完成 `tickMinions ashfall` 的代码审查，未单独测量玩家掉血数值。

---

## 7 未改动范围（复核）

- 8731 进程全程未触碰（仅使用 8799 副本，后台 job，测完已关闭，8799/8800 当前无监听）。
- 根 `data/accounts.json` 未删除未修改；真机使用 `tools/data`（测试档），预置账号 `t14boss` 仅写入测试档。
- `BOSS_EVERY_OVERRIDE`/`BOSS_HP_MUL` 默认值未改动（仅通过环境变量 `BOSS_EVERY=1`/`BOSS_HP_MUL=0.2` 供 8799 加速使用）。
- 原 `WEAPONS/SKILLS/STAT_CARDS` 数值未改动任何一行。

> 备注：任务期间观察到 8731 进程 PID 由 26040 变为 23224（启动时间 2026/12/2 11:31:05，早于本任务对 `server.mjs` 的最后改动 12:40:20）。此为看门狗在两次任务之间的重启，非本任务触发；本任务未对 8731 执行 stop/restart，亦未修改 `cpolar`/`public-url.txt`/根 `data`。
