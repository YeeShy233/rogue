# 任务 13 报告：挑战词条（局内难度修饰）

版本：`v0.14.2 → v0.15.0`（`public/game.js` 的 `VER` 与 `public/index.html` 的 `#ver` 两处同步）。
分支状态：仅在本地修改文件并运行 vm/8799 验收脚本；**8731 线上服、`tools/public-url.txt`、`tools/cpollar/`、`data/accounts.json` 全程未触碰**。

---

## 0 开工前

- 已阅读 `WORKBUDDY-复用地图.md`，按行号索引定位各函数，未整仓重读。
- 已阅读 `WORKBUDDY-任务-13.md` 第 0 节无人值守规矩，逐项遵守。
- 备份（`tools/_bak/task13/`，时间戳 20261202-104112）：
  - `server.mjs.20261202-104112`
  - `game.js.20261202-104112`
  - `index.html.20261202-104112`
- 副本重生成 + 基线自检：
  ```
  $ node tools/_mk_audit.mjs && node tools/_mk_fast.mjs
  _audit2.mjs ok
  _audit3.mjs ok
  _audit4.mjs ok
  _audit5.mjs ok
  server copy ok
  written fast server
  $ node tools/_chk_hash.mjs
  audit same: true
  fastDiff: 2
  ```
- 未提权、未弹窗；8731 与 cpolar/public-url 未改动。

---

## 1 词条表与最终数值（`server.mjs:533` `CHALLENGES`）

8 个词条，口径与任务单一致，数值未再调整（`swarm` 以「+40%」×1.4 表达，其余照表）：

| id | 名字 | 最终数值 | 落地位置 |
|---|---|---|---|
| `swarm` | 群体 | 怪数量 ×1.4 | `stageNeedFor`（`server.mjs:135`） |
| `frenzy` | 狂暴 | 怪攻速 ×1.25（攻击间隔 ×0.8） | `challengeCdMul`（`:546`），3 处近战 `m.cd=1.2*` + 1 处喷吐 `shootCd` |
| `tank` | 铁皮 | 怪生命 ×1.35 | `challengeHpMul`（`:544`），`spawnMonster`/`spawnElite` |
| `greed` | 贪婪 | 掉落件数 +1（上限 3→4），怪生命 ×1.25 | `rollGearDrops`（`:457`）＋ `challengeHpMul` |
| `burnout` | 燃尽 | 技能冷却 ×1.3 | `castSkill`（`:2394`） |
| `fragile` | 脆皮 | 最大生命 ×0.75 | `startGame`（`:3563`） |
| `rush` | 速通 | 每关 75 秒，超时不结束只扣分 | `advanceTo`（`:692`）重置计时 + `tick`（`:2952`）累计超时 |
| `elite` | 精英狂潮 | 精英出现概率 ×2 | `rollElites`（`:1193`） |

全局状态 `curChallenges`（`server.mjs:129`）：房主开局前勾选的 id 列表，仅影响本局；`resetWorld()` 不清除（与 `mode` 一样在基地常驻，开局后沿用到结算）。Boss 的血量/攻速**不受**词条影响（tank/greed/frenzy 仅作用于普通怪 + 精英，Boss 为脚本战，保持独立）。

---

## 2 服务端改动明细（行号）

- `server.mjs:129` 新增 `let curChallenges = []`。
- `server.mjs:135` `stageNeedFor` 末尾乘 `(curChallenges.includes('swarm') ? 1.4 : 1)`；`tools/_mk_fast.mjs` 的 `from` 匹配串同步改为新行（`to` 仍为返回 3 的快速测试版本），保证 `fastDiff` 仍为 2。
- `server.mjs:533~552` 新增 `CHALLENGES` 表、`challengeHpMul`、`challengeCdMul`、`challengeScore`。
- `server.mjs:1177`（`spawnMonster`）/`:1217`（`spawnElite`）：血量乘 `challengeHpMul()`。
- `server.mjs:1193`（`rollElites`）：`elite` 词条时 `chance *= 2`。
- `server.mjs:3128/3143/3184/3193`：怪攻速冷却乘 `challengeCdMul()`（喷吐 + 霜噬/虚空/普通近战）。
- `server.mjs:2394`（`castSkill`）：技能冷却乘 `(curChallenges.includes('burnout') ? 1.3 : 1)`。
- `server.mjs:3563`（`startGame`）：`fragile` 时 `p.maxHp = round(maxHp*0.75)`。
- `server.mjs:457`（`rollGearDrops`）：`greed` 时掉落件数 `n += 1`（上限 4）。
- `server.mjs:692`（`advanceTo`）：`p.rushT = 75` 重置；`makePlayer` 增加 `rushT:75, rushOver:0`；`server.mjs:2952`（`tick`）rush 计时累计 `rushOver`。
- `server.mjs:3487~3489`（`settleRun`）：`score = challengeScore(...)`；`u.best = u.best || {}`，`u.best[mode] = Math.max(...)`。
- `server.mjs:3518`（`runover`）：新增 `score` 与 `mods`。
- `server.mjs:3428`（`hubMsg`）：新增 `ch` 与 `best`。
- `server.mjs:3271/3361/3390/4031`：`chSent` 按连接仅在变化时发送 `ch`，`resetWorld`/`close` 清理。
- `server.mjs:3922`（`ch` 消息处理）：房主可发送，非房主只读；`mode==='horde'` 时 `rush` 回落；最多 3 个、去重、无法识别的回退。
- `server.mjs:3919`（`mode` 处理）：切换至狂潮时清除互斥的 `rush`。
- `server.mjs:569/3636`：`loadAccounts`/注册补 `u.best = {}`。

---

## 3 协议与计分（口径核对）

- 客户端→服务端：`{ t:'ch', list:['swarm','tank'] }`，房主专用；狂潮下 `rush` 由后端拒绝并回落（`:3922` 的 `continue`）。
- 服务端→客户端：`state` 顶层 `ch`（变化时才发送）；`hub` 带 `ch` + `best:{standard,onelife,horde}`；`runover` 带 `score` + `mods`。
- 计分：`score = 关卡数×100×(1+0.25×词条数) + 击杀×2`，rush 超时扣 `min(关卡×50, 超时秒×5)`，最低 0（`challengeScore` 纯函数，`:548`）。最高分按 `mode` 存于 `u.best[mode]`，取 max，不改动 `bestStage`/`bestKills`。

---

## 4 客户端改动（`public/game.js` / `index.html` / `style.css`）

- `public/game.js:109` `VER = 'v0.15.0'`；`index.html` `#ver` 同步。
- `public/game.js:3431` 新增 `CHDEFS`（8 词条名字/描述）。
- `public/game.js:3487~3508`：hub 在模式按钮下方渲染词条勾选（复用 `.mode` 样式），房主点击发送 `ch`；超 3 个以 toast 拦截；狂潮下 `rush` 按钮 disabled。
- `public/game.js:3510~3513`：`#chBest` 显示三模式挑战最高分。
- `public/game.js:3570~3572`：`onRunover` 填充 `#roScore`（带词条数）。
- `index.html`：hub 增加「挑战词条」区块（`#challenges`/`#chBest`），结算面板增加「挑战分」一行（`#roScore`）。
- `style.css`：`#challenges .mode` / `#chBest` 样式。

---

## 5 测试

### 5.1 离线 `tools/_t13_challenges.mjs`（新增）

覆盖：词条表恰好 8 个且 id/名字对应、不选词条倍率全为 1、swarm 数量 ×1.4（含 boss 关不乘、与狂潮叠加）、tank/greed 血量倍率与叠加（1.6875）、frenzy ×0.8、score 计算（无 rush / 2 词条 / rush 扣分 / 扣满 min / 下限不为负）、源码级互斥与 `score`/`mods`/`ch`/`best` 存在性。结果 **ALL PASS（28 项）**。

### 5.2 真机 `tools/_t13_live.mjs`（新增，8799 副本）

结果 **PASS**：
```
房主发 ch → hub.ch = [swarm,tank]      ["swarm","tank"]
快照 ch = [swarm,tank]                  ["swarm","tank"]
超过 3 个截断为 3                        ["swarm","tank","greed"]
狂潮下 rush 回落、只留 swarm              ["swarm"]
非房主读到房主词条                        ["swarm","tank"]
非房主发 ch 被忽略（guest.hub.ch 不变）   ["swarm","tank"]
房主词条未被非房主改
开局后 skn = 14（swarm 生效）            skn=14
怪数量明显变多（>=11）                   m=12
结算带 score 数字                        score=150
结算带 mods 词条列表                     ["swarm","tank"]
hub 带 best.standard 且 >= score         {"standard":150,"horde":0,"onelife":0}
```
（`score=150` = 第 1 关 ×100×(1+0.25×2) + 0 击杀，对应勾选 2 个词条、房主立即 quit 结算。）

### 5.3 回归（17 项全部 PASS，0 FAIL）

离线 12 项：`_t12_pool` `_t12_evo` `_t12_cards` `_t12_dmg` `_t12_skill` `_t12_seed` `_t9_evolve` `_t9_cards` `_t8_unit` `_t13_hordemap` `_t10_evolve` `_t15_stacks`。
真机 5 项（8799）：`_t9_hazard` `_t8_smoke` `_t8_reroll` `_t14_offers` `_t15_live_info`。

> 一处回归适配：`_t12_skill.mjs` 的 vm 上下文补充了一行 `var curChallenges = [];`。原因为 `castSkill` 新增了 `curChallenges.includes('burnout')` 引用，离线 harness 无此模块变量（复用地图 §5 所述「测试引用新函数需补 stub」同类情况）。补充 stub 后 `curChallenges=[]` 使 burnout 因子为 1，与 v0.14.2 行为完全一致。

---

## 6 验收

1. `node --check server.mjs`、`node --check public/game.js` 均无输出；`_mk_audit`/`_mk_fast`/`_chk_hash` → `audit same: true`、`fastDiff: 2`。
2. 新增 `_t13_challenges`（28 断言）与 `_t13_live`（12 断言）全部 PASS；回归 17 项 0 FAIL。
3. 8799 真机观察：勾选 2 词条开局后 `skn` 由 10 增至 14、怪数达 12 只明显增加、结算携带 `score`；结算面板「挑战分」一行已加入 `index.html`（浏览器渲染仅完成代码审查，见下）。
4. 仅完成代码审查、未真机验证的部分（如实标注）：
   - **客户端 UI 外观**：hub 勾选框、`#chBest`、结算「挑战分」行，仅在 ws 层验证了 `ch`/`best`/`score` 数据回包，**未启动浏览器**查看渲染效果。
   - **tank / greed / frenzy / elite 的实战表现**：`challengeHpMul`/`challengeCdMul`/精英 ×2 已完成离线单测 + 代码审查，但未在真机逐只核对怪血量/攻速/精英概率。
   - **burnout / fragile / rush 计时**：burnout、fragile 仅修改代码 + 依赖 `_t12_skill`（空词条回归）确认不破坏既有行为，未真机勾选实测；rush 的 75 秒计时为代码审查（真机需等待 75 秒，超时仅扣分不结束，未在 `_t13_live` 中执行）。

---

## 7 未改动范围（复核）

- 8731 进程（PID 26040）全程未触碰；仅使用 8799 副本（后台 job，测完已关闭，8799/8800 当前无监听）。
- 根 `data/accounts.json` 未删除未修改；仅新增 `u.best` 字段逻辑（测试数据写入 `tools/data`）。
- 原 `WEAPONS/SKILLS/STAT_CARDS` 数值未改动任何一行。
