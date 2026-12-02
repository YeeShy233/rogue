# WORKBUDDY 复用地图（rogue）

读法：本文件为「不再整仓重读」的索引。先看 §1 骨架，按任务需要的章节跳转行号，最后照 §5 执行测试。
状态基线：v0.13.5（`server.mjs` 约 3890 行、`public\game.js` 约 3600 行）；行号在改动后会漂移，漂移后以函数名 grep 定位。

## 1 骨架

- `server.mjs`：唯一服务端文件（Node + ws）。顺序大致为常量表 → 玩家/账号/装备 → 卡池与选卡 → 战斗 tick → 快照 → 流程 → WS 分发
- `public\game.js` / `public\index.html` / `public\style.css`：客户端三件套，无构建步骤，由服务端直接静态发送
- `tools\`：测试与运维脚本；`data\`：账号存档（根 `data\` 为真实存档，不得改动）
- `HANDOFF.md`：版本、上线清单、待验证项

## 2 服务端索引（v0.13.5 行号）

常量表：`MAPS:118`、`INS_DELAY:164`、`STAT_CARDS:693`、`HIGH_CARDS:703`、`STAT_CARDS2:712`、`WEAPON_SLOTS:739`、`WEAPONS:741`、`WEAPONS2:757`、`SKILL_SLOTS:767`、`SKILLS:768`、`SKILLS2:778`、`EVOLVE:1615`（12 条）、`EVOLVE_B:1632`、`CARD_DEFS:3214`、`offerSent:3232`、`runStartAt:3471`

装备/账号：`recalcGear:267`、`gearItem:337`、`sendGearInv:353`、`gearWear:369`、`gearOff:386`、`gearSell:395`、`gearTrash:406`、`gearInsure:414`、`rollGearDrops:447`、`claimInsurance:469`、`loadAccounts:530`、`saveAccounts:552`、`metaOf:560`、`applyMeta:563`、`getUser:580`、`addSession:592`

选卡：`ownedWeapons:798`、`drawOne:805`、`masteryUnlocked:815`、`teamSkillBonus:824`、`statPoolOf:836`、`fillOffers:862`、`rollWeaponOffers:880`、`rollSkillOffers:910`、`rollPassiveOffers:938`、`rollOffers:946`、`decorateOffers:953`、`offersIds:991`、`applyUpgrade:996`
战斗：`monsterTarget:1090`、`ensureWave:1099`、`spawnMonster:1108`、`rollElites:1158`、`spawnElite:1173`、`spawnBoss:1266`、`nearestTarget:1306`、`bossTick:1316`、`hurtPlayer:1410`、`rollDmg:1470`、`killMonster:1488`、`damageMonster:1541`、`nearestMonster:1566`、`tickProjectiles:1641`、`fireWeapons:1857`、`castSkill:2354`、`tickSkills:2574`、`tickMinions:2650`、`tickPuddles:2806`、`tickPoisons:2825`、`tick:2840`

快照/流程：`sendDefs:3227`、`snapshot:3234`、`broadcast:3312`、`resetWorld:3330`、`hubMsg:3363`、`broadcastHub:3369`、`sendMeta:3374`、`settleRun:3408`、`backToHub:3460`、`startGame:3473`、`maybeStart:3503`、`handleAuth:3529`

WS 分发：`wss.on('connection')` 在 3513，`ws.on('message')` 在 3523。消息类型与行号：
`auth:3533`、`join:3535`、`ping:3649`、`input:3657`、`upgrade:3662`、`reroll:3672`、`pause:3683`、`quit:3701`、`gearpick:3713`、`gearskip:3733`、`geardrop:3736`、`next:3748`、`mode:3750`、`map:3759`、`ready:3772`、`restart:3777`、`meta:buy:3782`、`gear:inv` 起 3797～`gear:insure:3835`

客户端锚点：`VER:109`、`onWelcome:285`、`applyState:391`、`updateHUD:671`、`offersKey:847`、`hasOffers:853`、`renderCardRow:901`、`renderGearPanels:926`、`openPanel:933`、`cardTipHtml:1154`、`bindTip:1175`、`initHudItemTips:1206`、`frame:3289`、`onRunover:3437`；消息分发在 224 起的 `ws.onmessage` 链中

## 3 选卡链路（改动卡池 / 卡面时仅需关注此链路）

`statPoolOf` → `fillOffers`（`rollWeaponOffers` / `rollSkillOffers`）＋ `rollPassiveOffers` → `rollOffers` 得 `{w,s,p}` → `decorateOffers` 补 `ty/qr/cur/lv/max/nx/st` → `p.offerVer++` → `snapshot()` 平时只发 `ofv`，版本变化时才发 `ofw/ofs/ofp` → 客户端 `applyState` 存 `offers` → `openPanel` 三栏 `renderCardRow` → 点卡发 `upgrade` → `applyUpgrade`

两个必须记住的要点：
- 被动卡是 `STAT_CARDS` / `STAT_CARDS2` 中的**共享对象**，写入字段前须先拷贝一份（`decorateOffers` 即如此处理），否则层数 / 文案会串到所有房间
- 武器/技能卡是 `rollWeaponOffers` 中现造的新对象，可直接修改

## 4 快照字段（`snapshot()` 的 p 对象）

`i` id、`n` 名、`x/y`、`h` 血、`mh` 上限、`e` 经验、`ne` 升级需求、`lv`、`a` 活着、`up` 待选卡、`k` 击杀、`f` 受击闪、`d` 攻击、`s` 移速、`rg` 射程、`cr` 暴击率、`cm` 暴伤、`at` 攻速、`ct` 清点倒计时、`dm` 减伤系数、`cd` 冷却系数、`lc` 吸血、`st` 关、`sk/skn` 关内击杀、`im` 间歇、`pd/pdt` 选卡进度、`wp` 武器、`kl` 技能、`kc` 技能冷却（1 位小数）、`rr` 重掷、`pz` 暂停、`bs` boss 关、`hd` 房主、`rdy`、`se` 关内经验、`bk`、`ig`、`ev` 进化、`el` 精英升级、`dn` 倒地、`rp` 复活进度、`by` 复活者、`gr` 装备槽、`gs` 套装件数、`gd` 掉落（仅本人）、`gt`、`ofv/ofw/ofs/ofp`（仅本人、按版本）

顶层另有 `ph` 阶段 / `md` 模式 / `mp` 图 / `p` 玩家 / `m` 怪 / `o` 经验球 / `mbs` 怪弹 / `pr` 投射物（`k` 0 盾 1 弹 2 飞刀 3 冰 4 爆 5 血 6 刃 7 弩 8 圣光）/ `ef` 特效 / `hz` 危险区 / `pd` 持续地面圈（`k` kind、`x/y`、`r` 半径、`l` 剩余秒，宿主 1200 内）

## 5 测试脚手架

离线（vm 抓源码，不开服务）：`node tools\_tXX.mjs`，exit 0 且无 FAIL 即通过。
常用：`_t12_pool`（池结构 / 槽满 / 互斥）、`_t12_evo`（B 进化 6 条）、`_t12_dmg`（DPS 对照）、`_t12_skill`（新技能各放一次）、`_t12_cards`（31 张卡 dump）、`_t9_evolve`、`_t9_cards`、`_t8_unit`、`_t8_reroll`、`_t13_hordemap`、`_t15_stacks`、`_t10_evolve`（任务 10 六条进化线 99 条断言）

已知问题：`grabFunc` 按花括号计数，函数中出现默认参数 `opts = {}` 时会在 `{}` 处被截断 → 默认值须写成 `opts = opts || {}`；测试引用新函数时须补 `${grabFunc('xxx')}`，否则报 ReferenceError。

真机（8799 副本，数据在 `tools\data`，可随意构造）：
```
$env:PORT='8799'; $env:DATA_DIR='tools\data'; node tools\_audit_server.mjs
```
相关：`_t12_live`（45s 自动推进）、`_t14_offers`（三组 9 张 / 选牌生效 / `cm` / `pd` 数组）、`_t15_live_info`（defs 图鉴）、`_t16_pd`（地面圈探针，90s 内等 puddle）、`_t8_smoke`、`_t11_live`
助手 `tools\_t8_helpers.mjs`：`makeBot / auth / join / me / waitFor / wait / autoPlay`；`me(bot)` 已将按版本发送的卡面合并回本地，新增消息类型时须在 helper 中对接（例如 `defs` → `st.defs`）

副本一致性：
- `node tools\_mk_audit.mjs` 重新生成 `_audit_server.mjs` 等副本
- `node tools\_mk_fast.mjs` 重新生成 `_fast_server.mjs`（与主文件故意仅差 `stageNeedFor` 一行，设计如此）
- `node tools\_chk_hash.mjs` 打印 `audit same: true` 与 `fastDiff: 2`

回归必跑（改动服务端后）：`_t12_pool/evo/cards/dmg/skill/seed`、`_t9_evolve/cards`、`_t8_unit/reroll`、`_t13_hordemap`、`_t15_stacks`、`_t10_evolve`；改动选卡或快照后另加 `_t12_live`、`_t14_offers`、`_t15_live_info`

## 6 运维

- 起服务 + 隧道：以后台作业运行 `powershell -NoProfile -ExecutionPolicy Bypass -File tools\watchdog.ps1 -Action watch -Region cn`（workdir 为本目录）；作业停止后，8731 与隧道一并停止
- 外网地址每次都会变化：读取 `tools\public-url.txt`；探活执行 `node tools\_urlcheck.mjs`（打印 status / bytes / ms）
- 重启：`netstat -ano | Select-String ':8731\s+.*LISTENING'` 取 PID → `Stop-Process`，看门狗 5 秒内拉起
- 禁碰：根 `data\accounts.json`（真实账号）、`tools\public-url.txt`（由看门狗写入）

## 7 既有约束

- 含中文的源码仅使用 `edit` / `write` 修改；不得使用 PowerShell 读改写（`Get-Content` 默认按 ANSI 解码，会将 UTF-8 中文写坏，`_t15_stacks.mjs` 已出现该问题）
- 修改完成后两侧均执行 `node --check`：`node --check server.mjs`、`node --check public\game.js`
- 客户端 HUD 每帧重建 `innerHTML`：绑定事件须使用事件委托（`initHudItemTips`）或增加缓存 key，不得每帧 `bindTip`
- `#hud` 为 `pointer-events: none`；如需某块支持悬停 / 点击，须在 CSS 中单独放行该块
- 仅发送一次的内容不得放入快照（图鉴走 `defs` 消息，卡面走 `ofv` 版本号）

## 8 现成可复用部分

- `fillOffers(pool, first, freshPool, opts)`：抽卡收尾（补满 3 张、每关首次强制新卡、`opts.skipEvo` 不顶进化卡）
- `nearestTarget(m)`：查找最近的存活玩家，返回 `[player, 距离平方]`
- `decorateOffers` + `offerVer` / `offerSent`：卡面按版本仅发送一次的模式
- `sendDefs(ws)` + `CARD_DEFS`：静态图鉴下发模式，新表可照此实现
- `rollDmg(p, base)`：计入暴击 / 暴伤的伤害
- `makeBot / auth / join / me / waitFor`：所有真机测试的基础
- `getUser` / `saveAccounts` / `applyMeta`：账号与永久成长
