# 任务 13：挑战词条（局内难度修饰）

> 开工前先读 `WORKBUDDY-复用地图.md`（骨架、行号、测试地基、踩过的约束都在里面），别整仓重读。
> 目标版本 **v0.15.0**。做完写 `tools\WORKBUDDY-报告-13.md`。

## 第 0 节 开工前必读

1. **先读 `WORKBUDDY-复用地图.md`**（同目录）。行号索引、选卡链路、快照字段、测试跑法、踩过的坑都在里面，别整仓重读。
2. **不碰正在跑的服务**：8731 端口的进程、`tools\cpolar\`、`tools\public-url.txt` 一律不许动、不许停、不许重启。
3. **不许提权、不许弹窗**；需要管理员权限的步骤跳过并在报告里写「需要提权，跳过」。
4. **每完成一项就往 `tools\WORKBUDDY-报告-13.md` 追加一节**，别攒到最后。
5. **改含中文的源码只用 edit / write**，绝对不要 `Get-Content | Set-Content` 回写（PowerShell 5.1 是 GB2312，会把 UTF-8 写坏，已栽过两次）。
6. **每改一次 `server.mjs`，立刻跑 `node tools\_mk_audit.mjs` 和 `node tools\_mk_fast.mjs`** 重生成副本，报告里贴 `node tools\_chk_hash.mjs` 的输出（应为 `audit same: true` 与 `fastDiff: 2`）。
7. **起服务只用后台作业**：`$env:PORT='8799'; $env:DATA_DIR='tools\data'; node tools\_audit_server.mjs` 跑在后台 job 里；测完把它关掉。
8. **改之前先备份**：`Copy-Item server.mjs tools\_bak\task13\server.mjs.<时间戳>`，`public\game.js` 同理。
9. **单阶段 25 分钟没进展就跳过**，报告里写清卡在哪。

## 1. 要做什么

主线/一命/狂潮开局前，房主可以从 **8 个挑战词条**里勾 **0~3 个**（勾了越多结算分越高）。
词条只影响本局，不写账号存档（除了"最高分"）。

8 个词条（数值可以微调，但口径按这个来）：

| id | 名字 | 效果 |
|---|---|---|
| `swarm` | 群体 | 每关怪数量 +40% |
| `frenzy` | 狂暴 | 怪攻速 +25% |
| `tank` | 铁皮 | 怪生命 +35% |
| `greed` | 贪婪 | 掉落件数 +1，怪生命 +25% |
| `burnout` | 燃尽 | 玩家技能冷却 +30% |
| `fragile` | 脆皮 | 玩家最大生命 −25% |
| `rush` | 速通 | 每关限时 75 秒，超时不结束（只扣分），不额外生成怪 |
| `elite` | 精英狂潮 | 精英出现概率 ×2 |

## 2. 可复用的地方（别重写）

- `MODES`（`server.mjs:523`）：模式表 `{ name, mul, cap }`，词条倍率可以挂在同一套里叠加，**不要改 `mul` 的语义**
- `startGame()`（`server.mjs:3488`）：开局入口，词条在这里落进 `p.challenge = [...]` 或全局 `curChallenges`
- `stageNeedFor` / 怪数量：怪物生成在 `tick()`（`server.mjs:2840`）里按 `stageNeedFor` 算需求，数量倍率直接乘在这里
- 精英生成 `spawnElite(aura)`（`server.mjs:1173`）：概率在调用点，`elite` 词条乘 2 即可
- 玩家的技能冷却：`castSkill`（`server.mjs:2354`）与 `p.cdMul`（已有字段，装备"冷却"也用它）；`fragile` 走已有的 `p.hpMul`/`maxHp` 计算点
- 快照 `snapshot()`（`server.mjs:3234`）：词条是全局的，**新增 `ch: curChallenges`（字符串数组）**，跟着 `md` 一样只在变化时发即可（复用 `hzSent` 那种"变了才发"的写法）
- 客户端 hub 界面：模式选择是现成的（`public\game.js:3328` 一带 `mode` 发送），词条勾选框放在模式按钮下方，复用 `.btn`/`.mode` 样式
- 测试地基：`tools\_t8_helpers.mjs`（`makeBot/auth/join/me`）、`tools\_mk_audit.mjs`、`_mk_fast.mjs`、`_chk_hash.mjs`

## 3. 协议

- 客户端 → 服务端：`{ t: 'ch', list: ['swarm','tank'] }`（只有房主能发，非房主只读；`mode === 'horde'` 时也允许，但 `rush` 与狂潮互斥，后端拒绝并回落）
- 服务端 → 客户端：`state` 里带 `ch`（变化时才发）；`hub` 消息里带 `best: { standard: 123, onelife: 456 }` 的最高分
- 结算 `runover` 新增 `score` 与 `mods`（本局词条 id 列表）

## 4. 计分口径

`score = 关卡数 × 100 × (1 + 0.25 × 词条数) + 击杀 × 2`，超时（`rush`）按超出秒数扣 `min(关卡×50, 超出秒×5)`，最低 0。
最高分按 `mode` 分开存到账号 `u.best[mode]`，**不影响现有字段**。

## 5. 测试（必须新写）

- `tools\_t13_challenges.mjs`（离线 vm）：词条叠加后的怪物数量/血量倍率、`rush` 与狂潮互斥、`score` 计算、最高分取 max、不选词条时倍率全 1
- `tools\_t13_live.mjs`（8799 真机）：房主发 `ch` → 快照 `ch` 对上、非房主发被忽略、开局后怪数量确实变多、结算带 `score`
- 回归必跑：`_t12_pool/evo/cards/dmg/skill/seed`、`_t9_evolve/cards/hazard`、`_t8_unit/smoke/reroll`、`_t13_hordemap`、`_t10_evolve`、`_t14_offers`、`_t15_stacks/_t15_live_info`；不选词条时逐项与 v0.14.2 行为一致

## 6. 验收

1. `node --check` 两个文件干净；`_mk_audit`/`_mk_fast`/`_chk_hash` → `audit same: true`、`fastDiff: 2`
2. 新增测试全 PASS，回归 0 FAIL
3. 8799 上真机看到：勾 2 个词条开局怪明显变多、结算面板多一行"挑战分"
4. 报告写清：改了哪些行号、词条数值最终值、哪些地方只做了代码审查没真机验

## 7. 别动的东西

- `8731` 进程别碰，自己在 8799/8800 端口起副本（后台 job）
- `data\accounts.json` 别删；`u.best` 加字段就够
- 老表 `WEAPONS/SKILLS/STAT_CARDS` 的数值一行都别改
