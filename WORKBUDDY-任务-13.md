# 任务 13：挑战词条（局内难度修饰）

> 开工前须先读 `WORKBUDDY-复用地图.md`（骨架、行号、测试基础、既有约束均在其中），不得整仓重读。
> 目标版本 **v0.15.0**。完成后编写 `tools\WORKBUDDY-报告-13.md`。

## 第 0 节 开工前必读

1. **先读 `WORKBUDDY-复用地图.md`**（同目录）。行号索引、选卡链路、快照字段、测试执行方式、既有问题均在其中，不得整仓重读。
2. **不得改动正在运行的服务**：8731 端口的进程、`tools\cpolar\`、`tools\public-url.txt` 均不得改动、停止或重启。
3. **不得提权、不得弹窗**；需要管理员权限的步骤应跳过，并在报告中写明「需要提权，跳过」。
4. **每完成一项即向 `tools\WORKBUDDY-报告-13.md` 追加一节**，不得留到最后统一补写。
5. **修改含中文的源码仅使用 edit / write**，绝对不得使用 `Get-Content | Set-Content` 回写（PowerShell 5.1 为 GB2312，会将 UTF-8 写坏，此前已出现两次）。
6. **每修改一次 `server.mjs`，须立即执行 `node tools\_mk_audit.mjs` 与 `node tools\_mk_fast.mjs`** 重新生成副本，并在报告中附上 `node tools\_chk_hash.mjs` 的输出（应为 `audit same: true` 与 `fastDiff: 2`）。
7. **启动服务仅使用后台作业**：`$env:PORT='8799'; $env:DATA_DIR='tools\data'; node tools\_audit_server.mjs` 运行于后台 job；测试结束后关闭。
8. **修改前先备份**：`Copy-Item server.mjs tools\_bak\task13\server.mjs.<时间戳>`，`public\game.js` 同样处理。
9. **单阶段 25 分钟无进展即跳过**，并在报告中写明阻塞位置。

## 1. 任务内容

主线 / 一命 / 狂潮开局前，房主可从 **8 个挑战词条**中勾选 **0~3 个**（勾选数量越多，结算分越高）。
词条仅影响本局，不写入账号存档（「最高分」除外）。

8 个词条（数值可微调，但口径以此为准）：

| id | 名字 | 效果 |
|---|---|---|
| `swarm` | 群体 | 每关怪数量 +40% |
| `frenzy` | 狂暴 | 怪攻速 +25% |
| `tank` | 铁皮 | 怪生命 +35% |
| `greed` | 贪婪 | 掉落件数 +1，怪生命 +25% |
| `burnout` | 燃尽 | 玩家技能冷却 +30% |
| `fragile` | 脆皮 | 玩家最大生命 −25% |
| `rush` | 速通 | 每关限时 75 秒，超时不结束（仅扣分），不额外生成怪 |
| `elite` | 精英狂潮 | 精英出现概率 ×2 |

## 2. 可复用部分（不得重写）

- `MODES`（`server.mjs:523`）：模式表 `{ name, mul, cap }`，词条倍率可在同一套结构中叠加，**不得改动 `mul` 的语义**
- `startGame()`（`server.mjs:3488`）：开局入口，词条在此写入 `p.challenge = [...]` 或全局 `curChallenges`
- `stageNeedFor` / 怪数量：怪物生成位于 `tick()`（`server.mjs:2840`），按 `stageNeedFor` 计算需求，数量倍率直接在此处相乘
- 精英生成 `spawnElite(aura)`（`server.mjs:1173`）：概率在调用点，`elite` 词条乘 2 即可
- 玩家的技能冷却：`castSkill`（`server.mjs:2354`）与 `p.cdMul`（已有字段，装备「冷却」亦使用该字段）；`fragile` 走已有的 `p.hpMul`/`maxHp` 计算点
- 快照 `snapshot()`（`server.mjs:3234`）：词条为全局字段，**新增 `ch: curChallenges`（字符串数组）**，与 `md` 一致仅在变化时发送（复用 `hzSent` 的「变化才发」写法）
- 客户端 hub 界面：模式选择已存在（`public\game.js:3328` 一带发送 `mode`），词条勾选框置于模式按钮下方，复用 `.btn`/`.mode` 样式
- 测试基础：`tools\_t8_helpers.mjs`（`makeBot/auth/join/me`）、`tools\_mk_audit.mjs`、`_mk_fast.mjs`、`_chk_hash.mjs`

## 3. 协议

- 客户端 → 服务端：`{ t: 'ch', list: ['swarm','tank'] }`（仅房主可发送，非房主只读；`mode === 'horde'` 时亦允许，但 `rush` 与狂潮互斥，后端拒绝并回落）
- 服务端 → 客户端：`state` 中携带 `ch`（变化时才发送）；`hub` 消息中携带 `best: { standard: 123, onelife: 456 }` 的最高分
- 结算 `runover` 新增 `score` 与 `mods`（本局词条 id 列表）

## 4. 计分口径

`score = 关卡数 × 100 × (1 + 0.25 × 词条数) + 击杀 × 2`，超时（`rush`）按超出秒数扣 `min(关卡×50, 超出秒×5)`，最低 0。
最高分按 `mode` 分别存储于账号 `u.best[mode]`，**不影响现有字段**。

## 5. 测试（须新编写）

- `tools\_t13_challenges.mjs`（离线 vm）：词条叠加后的怪物数量 / 血量倍率、`rush` 与狂潮互斥、`score` 计算、最高分取 max、不选词条时倍率全为 1
- `tools\_t13_live.mjs`（8799 真机）：房主发送 `ch` → 快照 `ch` 一致、非房主发送被忽略、开局后怪数量确实增加、结算携带 `score`
- 回归必跑：`_t12_pool/evo/cards/dmg/skill/seed`、`_t9_evolve/cards/hazard`、`_t8_unit/smoke/reroll`、`_t13_hordemap`、`_t10_evolve`、`_t14_offers`、`_t15_stacks/_t15_live_info`；不选词条时逐项与 v0.14.2 行为一致

## 6. 验收

1. `node --check` 两个文件无输出；`_mk_audit`/`_mk_fast`/`_chk_hash` → `audit same: true`、`fastDiff: 2`
2. 新增测试全 PASS，回归 0 FAIL
3. 8799 上真机确认：勾选 2 个词条开局后怪明显增加、结算面板多一行「挑战分」
4. 报告写明：改动的行号、词条数值最终值、仅做代码审查而未做真机验证的部分

## 7. 禁改项

- 不得改动 `8731` 进程，副本服务自行在 8799/8800 端口启动（后台 job）
- 不得删除 `data\accounts.json`；仅新增 `u.best` 字段
- 老表 `WEAPONS/SKILLS/STAT_CARDS` 的数值一行均不得改动
