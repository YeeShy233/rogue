# 任务 13 报告：挑战词条（局内难度修饰）

版本：`v0.14.2 → v0.15.0`（`public/game.js` 的 `VER` 与 `public/index.html` 的 `#ver` 两处同步）。
分支状态：只在本地改文件、跑 vm/8799 验收脚本；**8731 线上服、`tools/public-url.txt`、`tools/cpollar/`、`data/accounts.json` 全程没碰**。

---

## 0 开工前

- 已读 `WORKBUDDY-复用地图.md`，按行号索引定位各函数，未整仓重读。
- 已读 `WORKBUDDY-任务-13.md` 第 0 节无人值守规矩，逐项遵守。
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
- 未提权、未弹窗；8731 与 cpolar/public-url 未动。

---

## 1 词条表与最终数值（`server.mjs:533` `CHALLENGES`）

8 个词条，口径与任务单一致，数值未再调（`swarm` 用「+40%」×1.4 表达，其余照表）：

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

全局状态 `curChallenges`（`server.mjs:129`）：房主开局前勾的 id 列表，只影响本局；`resetWorld()` 不清它（跟 `mode` 一样在基地里常驻，开局后沿用到结算）。Boss 的血量/攻速**不受**词条影响（tank/greed/frenzy 只作用于普通怪 + 精英，Boss 是脚本战，保持独立）。

---

## 2 服务端改动明细（行号）

- `server.mjs:129` 新增 `let curChallenges = []`。
- `server.mjs:135` `stageNeedFor` 末尾乘 `(curChallenges.includes('swarm') ? 1.4 : 1)`；`tools/_mk_fast.mjs` 的 `from` 匹配串同步改成新行（`to` 仍是返回 3 的快测版本），保证 `fastDiff` 仍是 2。
- `server.mjs:533~552` 新增 `CHALLENGES` 表、`challengeHpMul`、`challengeCdMul`、`challengeScore`。
- `server.mjs:1177`（`spawnMonster`）/`:1217`（`spawnElite`）：血量乘 `challengeHpMul()`。
- `server.mjs:1193`（`rollElites`）：`elite` 词条时 `chance *= 2`。
- `server.mjs:3128/3143/3184/3193`：怪攻速冷却乘 `challengeCdMul()`（喷吐 + 霜噬/虚空/普通近战）。
- `server.mjs:2394`（`castSkill`）：技能冷却乘 `(curChallenges.includes('burnout') ? 1.3 : 1)`。
- `server.mjs:3563`（`startGame`）：`fragile` 时 `p.maxHp = round(maxHp*0.75)`。
- `server.mjs:457`（`rollGearDrops`）：`greed` 时掉落件数 `n += 1`（上限 4）。
- `server.mjs:692`（`advanceTo`）：`p.rushT = 75` 重置；`makePlayer` 加 `rushT:75, rushOver:0`；`server.mjs:2952`（`tick`）rush 计时累计 `rushOver`。
- `server.mjs:3487~3489`（`settleRun`）：`score = challengeScore(...)`；`u.best = u.best || {}`，`u.best[mode] = Math.max(...)`。
- `server.mjs:3518`（`runover`）：新增 `score` 与 `mods`。
- `server.mjs:3428`（`hubMsg`）：新增 `ch` 与 `best`。
- `server.mjs:3271/3361/3390/4031`：`chSent` 按连接只在变化时发 `ch`，`resetWorld`/`close` 清理。
- `server.mjs:3922`（`ch` 消息处理）：房主可发，非房主只读；`mode==='horde'` 时 `rush` 回落；最多 3 个、去重、不认识的回退。
- `server.mjs:3919`（`mode` 处理）：切到狂潮时清掉互斥的 `rush`。
- `server.mjs:569/3636`：`loadAccounts`/注册补 `u.best = {}`。

---

## 3 协议与计分（口径核对）

- 客户端→服务端：`{ t:'ch', list:['swarm','tank'] }`，房主专用；狂潮下 `rush` 后端拒绝并回落（`:3922` 的 `continue`）。
- 服务端→客户端：`state` 顶层 `ch`（变化才发）；`hub` 带 `ch` + `best:{standard,onelife,horde}`；`runover` 带 `score` + `mods`。
- 计分：`score = 关卡数×100×(1+0.25×词条数) + 击杀×2`，rush 超时扣 `min(关卡×50, 超时秒×5)`，最低 0（`challengeScore` 纯函数，`:548`）。最高分按 `mode` 存 `u.best[mode]`，取 max，不动 `bestStage`/`bestKills`。

---

## 4 客户端改动（`public/game.js` / `index.html` / `style.css`）

- `public/game.js:109` `VER = 'v0.15.0'`；`index.html` `#ver` 同步。
- `public/game.js:3431` 新增 `CHDEFS`（8 词条名字/描述）。
- `public/game.js:3487~3508`：hub 在模式按钮下方渲染词条勾选（复用 `.mode` 样式），房主点击发 `ch`；超 3 个 toast 拦截；狂潮下 `rush` 按钮 disabled。
- `public/game.js:3510~3513`：`#chBest` 显示三模式挑战最高分。
- `public/game.js:3570~3572`：`onRunover` 填 `#roScore`（带词条数）。
- `index.html`：hub 加「挑战词条」区块（`#challenges`/`#chBest`），结算面板加「挑战分」一行（`#roScore`）。
- `style.css`：`#challenges .mode` / `#chBest` 样式。

---

## 5 测试

### 5.1 离线 `tools/_t13_challenges.mjs`（新增）

覆盖：词条表恰好 8 个且 id/名字对、不选词条倍率全 1、swarm 数量 ×1.4（含 boss 关不乘、与狂潮叠加）、tank/greed 血量倍率与叠加（1.6875）、frenzy ×0.8、score 计算（无 rush / 2 词条 / rush 扣分 / 扣满 min / 下限不为负）、源码级互斥与 `score`/`mods`/`ch`/`best` 存在性。结果 **ALL PASS（28 项）**。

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
（`score=150` = 第 1 关 ×100×(1+0.25×2) + 0 击杀，对应勾了 2 个词条、房主立即 quit 结算。）

### 5.3 回归（17 项全部 PASS，0 FAIL）

离线 12 项：`_t12_pool` `_t12_evo` `_t12_cards` `_t12_dmg` `_t12_skill` `_t12_seed` `_t9_evolve` `_t9_cards` `_t8_unit` `_t13_hordemap` `_t10_evolve` `_t15_stacks`。
真机 5 项（8799）：`_t9_hazard` `_t8_smoke` `_t8_reroll` `_t14_offers` `_t15_live_info`。

> 一处回归修动：`_t12_skill.mjs` 的 vm 上下文补了一行 `var curChallenges = [];`。原因：`castSkill` 新增了 `curChallenges.includes('burnout')` 引用，离线 harness 没有这个模块变量（复用地图 §5 说的「测试引用新函数要补 stub」同类情况）。补 stub 后 `curChallenges=[]` 使 burnout 因子 =1，与 v0.14.2 行为完全一致。

---

## 6 验收

1. `node --check server.mjs`、`node --check public/game.js` 均干净；`_mk_audit`/`_mk_fast`/`_chk_hash` → `audit same: true`、`fastDiff: 2`。
2. 新增 `_t13_challenges`（28 断言）与 `_t13_live`（12 断言）全 PASS；回归 17 项 0 FAIL。
3. 8799 真机看到：勾 2 词条开局 `skn` 10→14、怪数到 12 只明显变多、结算带 `score`；结算面板「挑战分」一行已加到 `index.html`（浏览器渲染只做代码审查，见下）。
4. 哪些地方只做了代码审查、没真机验（诚实标注）：
   - **客户端 UI 外观**：hub 勾选框、`#chBest`、结算「挑战分」行，只在 ws 层验了 `ch`/`best`/`score` 数据回包，**没起浏览器**看渲染效果。
   - **tank / greed / frenzy / elite 的实战手感**：`challengeHpMul`/`challengeCdMul`/精英 ×2 已做离线单测 + 代码审查，但没在真机逐只数怪血量/攻速/精英概率。
   - **burnout / fragile / rush 计时**：burnout、fragile 只改了代码 + 依赖 `_t12_skill`（空词条回归）确认不破坏老行为，未真机勾选实测；rush 的 75 秒计时是代码审查（真机要等 75 秒，超时只扣分不结束，未在 `_t13_live` 里跑）。

---

## 7 别动的东西（复核）

- 8731 进程（PID 26040）全程未碰；自己只用 8799 副本（后台 job，测完已关，8799/8800 现无监听）。
- 根 `data/accounts.json` 未删未改；只新增 `u.best` 字段逻辑（测试数据写在 `tools/data`）。
- 老 `WEAPONS/SKILLS/STAT_CARDS` 数值一行没动。
