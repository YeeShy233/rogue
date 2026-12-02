# 交接：rogue 小游戏（2026-11-17 晚）

## 现状概述

`D:\DeepSeek Harness\WORKPLACE\1\game\rogue` 是 Node + WebSocket 的联机 roguelike，代码版本 **v0.16.0**。**服务正在运行**（看门狗后台作业存活，server PID 16132，隧道 `http://5686ec6.r6.cpolar.cn`，2026-12-02 14:30 重启）：该后台作业终止后，8731 与隧道将同时停止；新会话须使用 `run_in_background` 启动 `tools\watchdog.ps1 -Action watch`。外网地址每次重新分配，参见 `tools\public-url.txt`；本机地址为 `http://127.0.0.1:8731`。

任务 9（精英怪 / 武器进化 / Boss 分档 / 场地 / 救援 / 美术）、任务 11（装备 + 套装 + 掉落 + 回保 + 基地装备库/人物面板）、任务 12（武器 12→18、技能 6→18、被动卡 11→31）均已交付上线（另有任务 13 挑战词条 v0.15.0、任务 14 第 5 图「余烬天穹」v0.15.1、任务 15 装备加深 v0.16.0）。**下一项工作**：对 v0.15.0 挑战词条、v0.15.1 第 5 张图与灰烬使徒、v0.16.0 装备词条/洗练/合成/强化进行真机验收，并处理任务 10 六条进化线与 v0.14.1 地面圈的遗留问题。

## 复用地图（新会话/新任务优先阅读，避免全仓重读）

派生任务单前应先阅读 `game\rogue\WORKBUDDY-复用地图.md`，该文档为「避免重复阅读代码」的索引：

- 骨架与分工：`server.mjs` 单文件服务端（约 3890 行）+ `public\` 三个静态文件 + `tools\` 脚本 + `data\` 存档
- 服务端行号索引：常量表（`MAPS` `WEAPONS(2)` `SKILLS(2)` `STAT_CARDS(2)` `EVOLVE(_B)` `CARD_DEFS` 等）、装备/账号、选卡、战斗、快照、流程、WS 分发逐项标注行号，行号偏移时按函数名 grep 定位
- 选卡链路与快照字段表：修改卡池或卡面仅需查看该链路；向快照新增字段前应先确认现有字段是否已具备所需信息
- 测试脚手架：标明哪些为 vm 离线测试、哪些为 8799 真机测试、真机副本的启动方式、`grabFunc` 遇默认参数 `{}` 发生截断的问题、`_audit` / `_fast` / `_chk_hash` 三项工具的用法及回归必跑清单
- 既有约束：含中文源码仅可使用 `edit`/`write` 修改；`#hud` 为 `pointer-events:none`；仅需发送一次的内容不应放入快照
- 现成可复用函数：`fillOffers`、`nearestTarget`、`decorateOffers` + `offerVer`、`sendDefs` + `CARD_DEFS`、`rollDmg`、`makeBot/auth/join/me`

## 进程与运维

- 8731 由看门狗 `tools\watchdog.ps1` 的 watch 模式守护：终止服务进程后 1~3 秒内将自动拉起新进程
- 看门狗并非常驻进程：其生命周期依附于启动它的终端或后台作业，后者关闭后服务与隧道同时停止。**交接时该进程已停止**，首个后台作业须自行启动：
  `pwsh -Command "cd 'D:\DeepSeek Harness\WORKPLACE\1\game\rogue'; powershell -NoProfile -ExecutionPolicy Bypass -File tools\watchdog.ps1 -Action watch"`（必须使用 `run_in_background`；前台运行时命令结束即导致子进程全部终止）
- 修改 `server.mjs` 后必须重启方可生效；静态文件（`public\*`）按请求读取磁盘，修改后刷新页面即可
- **版本号可能与实际不符**：静态文件修改后立即生效，而 `server.mjs` 未重启仍运行旧逻辑，两种状态可能同时存在（v0.10.0 曾出现「新界面 + 旧服务端」）。判断线上是否运行新代码时，应比对进程 `StartTime` 与 `server.mjs` 的 `LastWriteTime`，并再次抓取首页 `#ver`
- 重启步骤：`Get-Process node` 查找 PID（`Get-NetTCPConnection` 在沙箱中会报「拒绝访问」，不可依赖）→ `Stop-Process -Id <PID> -Force` → 等待 12~15 秒由看门狗拉起 → 再次 `Get-Process node` 查看新 PID 与 `StartTime`
- 启停通过 `watchdog.ps1 -Action start|stop|status|watch` 执行；脚本中 `Start-Process` 启动的子进程会随父进程终止，因此 watch 须以后台作业（`run_in_background`）运行
- `/healthz` 返回 200 表示服务正常
- **隧道地区**：`watchdog.ps1` 的 `-Region` 参数默认 `cn`，启动 cpolar 时带 `-region=$Region`（`watchdog.ps1:19` 参数、`:136`、`:142` 两处）。带 cn 时落地至 `cpolard.r6.cpolar.cn`（`47.117.72.101`，上海阿里云，本机实测 72~79ms）；不带 cn 则回落至香港 `cpolard.r11.cpolar.top`（`47.83.23.107`，118~122ms）。免费账号同样可使用 cn，但落地节点由 cpolar 分配，无法选择城市
- 外网地址记录于 `tools\public-url.txt`；免费账号每次重启均会更换地址，不应硬编码。`curl` 在沙箱中会返回 000，应使用 `node tools\_urlcheck.mjs <url>` 验证（默认探测本机 8731）
- 测试副本（8799/8800）启动服务时须带 `DATA_DIR=tools/data`，避免测试账号写入线上 `data\accounts.json`；`_t9_seed.mjs` 会向该目录写入测试账号

## 当前代码状态

- `public\game.js:109` `const VER = 'v0.16.0';`，`public\index.html:28` `<div id="ver">v0.16.0</div>` 已同步
- `server.mjs` 与 `tools\_audit_server.mjs`（8799）、`tools\_fast_server.mjs`（8800，`stageNeedFor=3`）为同一份代码的副本，修改后使用 `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成；三份哈希不一致时应先重新生成再排查
- 任务 8 的测试脚本：`tools\_t8_smoke.mjs`、`_t8_skills.mjs`、`_t8_healfreeze.mjs`、`_t8_unit.mjs`、`_t8_weapons.mjs`
- 任务 9 的测试脚本：`tools\_t9_cards.mjs`（41 张卡面 dump）、`_t9_evolve.mjs`、`_t9_elite.mjs`、`_t9_elite_mech.mjs`、`_t9_boss.mjs`、`_t9_boss_logic.mjs`、`_t9_hazard.mjs`、`_t9_revive.mjs`、`_t9_revive_logic.mjs`、`_t9_art.mjs`（path 数统计）、`_t9_seed.mjs`
- 任务 12 的测试脚本：`tools\_t12_pool.mjs`（三组结构/槽满/互斥）、`_t12_cards.mjs`（31 张卡 dump）、`_t12_dmg.mjs`、`_t12_evo.mjs`、`_t12_skill.mjs`、`_t12_live.mjs`（8799 真机 60s）、`_t14_offers.mjs`（三组共 9 张不重复 + `cm` / `pd` 字段 + 选牌生效；需运行至第 3 关以后）；狂潮选图回归 `_t13_hordemap.mjs`；v0.13.5 新增 `_t15_stacks.mjs`（层数/副本隔离/代价行）、`_t15_live_info.mjs`（defs 图鉴 18+18）；任务 10 新增 `_t10_evolve.mjs`（六条进化线 99 条断言）、`_t10_live.mjs`（8801 加速副本）；v0.14.1 探针 `_t16_pd.mjs`（地面圈）
- 任务 13 的测试脚本：`tools\_t13_challenges.mjs`（vm：词条表/倍率/计分/互斥/best）、`_t13_live.mjs`（8799 真机：勾词条开局与结算分）
- 任务 14 的测试脚本：`tools\_t14_seed.mjs`（向 `tools\data` 写入 t14boss 测试账号，maps=5）、`_t14_live.mjs`（41 关之后）
- 任务 15 的测试脚本：`tools\_t15_gear.mjs`（词条/洗练/合成/强化 + 旧存档兼容）、`_t15_gear_live.mjs`（8799 真机）；注意 `t15gear` 测试账号会被 `saveAccounts` 持久化，重跑前须通过 `_t15_seed.mjs` 重新写入
- 修改前备份：`tools\_bak\task9\*.orig`（任务 9 开工前）、`tools\_bak\elitefix\*.20261117-132916`（精英奖励改动前）、`tools\_bak\watchdog.ps1.20261117-111518`
- 整包备份：`game\backups\` 下按版本存放 zip（排除 node_modules / tools\cpolar / tools\_sel / logs）
- 隔离测试服：`tools\_sel\`（server + public + node_modules 的副本），在该目录下运行 `PORT=8799 node server.mjs`，**必须以后台 job 运行**
- 回归机器人：`tools\_sel\bot.mjs`（玩法）、`bot2.mjs`（安全），修改后运行一遍

## 本轮已上线内容

1. 安全与健壮性（v0.7.3）：`meta:buy` 使用 `hasOwnProperty` 查表；账号表采用 `Object.create(null)` 且统一经 `getUser()` 访问；join 时服务端签发 UUID token 且仅返回同账号；角色名强制使用账号名；`scrypt` 改为异步并增加全局 10 秒 40 次限流；消息处理包裹 try；幽灵房间自动调用 `backToHub()`
2. 难度（v0.7.4）：怪物生命复利系数 1.14 → **1.10**；基地阶段广播频率降至 4Hz（`hubFrame % 5`）
3. 主线（v0.8.0）：四张图各 10 关（锈铁城郊 1–10、冻雾矿坑 11–20、熔血裂谷 21–30、虚空王座 31–40），`standard` 更名为「主线」并封顶 40，`horde` 无限，`onelife` 与主线同样封顶；基地可选择地图；每图具备独立配色与专属怪 rime/bomber/phase
4. 客户端（v0.8.1~0.8.4）：音量滑块加入设置面板（`rogue.vol`）；暂停面板新增「退出本局（算阵亡）」；三个按钮（暂停/设置/分享）移至右下竖排
5. 任务 8（v0.9.0）：武器 6→12、技能系统（6 槽 3 级自动施放）、选牌界面重写（4 武器槽 + 3+3 张牌 + 6 技能槽 + 共享刷新）、暴击溢出折算伤害，详见 `tools\WORKBUDDY-报告-8.md`
6. 隧道切换至国内节点；修复「退出本局」点击穿透（`public\style.css` 中 `#pausebox #quitbtn { pointer-events: auto; }`）
7. 任务 9（v0.10.0，`tools\WORKBUDDY-报告-9.md`）：
   - 精英怪（st≥6 非 Boss 关，概率 `min(0.5, 0.14+(st-6)*0.04)`，光环 haste / ward / split，击杀奖励**累计至清关时统一发放**）
   - 武器进化：6 把原有武器 Lv5 后出现 `e:<wid>` 进化卡，数值位于 `EVOLVE` 表，`WEAPON` 原值未修改
   - 卡面文案全部重写（数值均由 `lvDmg` / `lvCd` / `SKILLS` / `EVOLVE` 生成）
   - Boss 分档：自第 3 个起增加双波弹幕、8.5s 召唤与 60% 狂暴线；自第 5 个起增加落地冲击波（`k:'slam'`）
   - 场地变化：`rubble` / `ice` / `lava` / `rift` 四种区域，`genHazards(st)` 以 st 为种子确定性生成，快照字段 `hz`
   - 救援复活（70 距 / 2.5s / 复活后 50% 生命 + 3s 无敌）与倒地代价（清关复活回血按 `downs` 递减 50/35/20/10%）
   - 主角与怪物美术重制（仅修改绘制层，每角色 ≤14 path）
8. v0.10.1：精英击杀不再于中途弹出选牌面板（此前会误弹出「第 N 关 清点」，显示效果类似已结算）；改为通过 `p.eliteUps++` 累计，在 `clearStage` 中调用 `grantPending(p, Infinity, p.eliteUps)` 统一兑现；清点副标题新增一行「其中精英 ×N」
9. 任务 11（v0.12.0，`tools\WORKBUDDY-报告-11.md`）：装备六部位（头/胸甲/鞋子/项链/手套/圣遗物）、六套套装（lava/frost/wild/void/bone/royal，各 2/4/6 件三档）与 36 件装备；品质分白绿蓝紫金红六档（`QUAL_MUL` 1→2.6、`QUAL_PRICE` 5→500）；清点面板右侧为 `#dropright` 掉落栏（支持往返换装，换下的装备不销毁）；基地提供 `#btnBag` 装备库与 `#btnChar` 人物面板（穿/卸/卖/勾回保）；胜利带出、失败作废，采用塔科夫式回保 30 分钟（`claims`，数量不限；局内换下的投保件进入 `p.loose`）
10. v0.12.1：换装后局部重绘（`gearSigOf` / `refreshGearUI`）；掉落卡增加按下反馈；换上槽位触发 `gpop` 动画
11. v0.12.2：局内清点六格装备可「✕ 丢弃」（进入掉落栏，投保件进入 `p.loose`）；基地人物面板可「✕ 丢弃」（直接销毁，二次确认，不返还晶核）；修复面板关闭后悬浮窗仍停留于屏幕的问题
12. v0.12.3：选完卡界面（panelKey='next'）换装不刷新——将装备指纹刷新提前至 `syncLevelUI` 最前，并由 `showNext` 主动渲染装备排与掉落栏
13. v0.12.4：三种模式均可选图（`startGame` 的 `startStage` 改为统一读取 `MAPS[mapIdx-1].start`，狂潮与一命模式同样生效；基地选图行不再仅对主线显示）
14. 任务 12（20:27 交付，**交付时未修改版本号**，后续自 v0.13.1 起继续记录；`server.mjs` 新增 `WEAPONS2` / `SKILLS2` / `STAT_CARDS2` / `EVOLVE_B`）：武器 12→18（blade/crossbow/hammer/fang/beam/spike）、技能 6→18、被动卡 11→31、A/B 两套进化（`e:<wid>` 与 `e:<wid>:b`，同一把武器仅可进化其一）
15. v0.13.1：狂潮模式不再选图（`server.mjs:3339` 中 `startStage` 对 horde 固定为 1；`server.mjs:3711` 拦截 map 消息并提示；`public\game.js:3328` 的 `showMaps` 排除 horde）
16. v0.13.2：圣光射线锁定最远怪后，射线方向跟随该目标（`pr.tid` 记录目标，`tickProjectiles` 中按目标重算 `pr.ang`；目标死亡后停在最终角度）
17. v0.13.3：三组选牌（武器 3 / 技能 3 / 被动 3 共 9 张，仍仅可选择一张）——`rollOffers` 返回 `{w,s,p}`，新增 `rollPassiveOffers`；**武器组与技能组不再混入被动**（`rollWeaponOffers` / `rollSkillOffers` 中的 `statPool` 分支已删除）；快照新增 `ofp`；`public\index.html` 新增 `#cardrow-p`，`.midcol` 增加 `max-height:74vh` 以支持滚动；左上属性栏补充「💢 暴伤 ×N」（快照新字段 `cm`）
18. v0.13.4：整理与补齐（以行为不变为主）——三处「查找最近的存活玩家」合并为 `nearestTarget()`；两个选卡函数的收尾逻辑合并为 `fillOffers(pool, first, freshPool, opts)`（`opts.skipEvo` 防止进化卡被顶掉）；客户端 `openPanel`/`showNext` 的装备区刷新合并为 `renderGearPanels()`；删除无用的 `SLOT_NAMES`；属性栏新增「🛡 减伤 / ⏱ 冷却 / 🩸 击杀回血」（快照新字段 `dm` / `cd` / `lc`，未生效时不显示）；装备面板「技能冷却」更名为「冷却」；快照卡面仅发送变化——`rollOffers` 中执行 `p.offerVer++`，`snapshot()` 仅在版本变化的那一帧整块发送 `ofw/ofs/ofp` 且仅发给本人，其余帧仅携带 `ofv`
19. v0.13.5：三项可见性补齐——① 被动卡记录层数：`applyUpgrade` 中执行 `p.cards[id] = (p.cards[id] || 0) + 1`；`decorateOffers` 复制被动卡后附加 `st`（已有层数），并在 desc 后追加「（已叠 N 层）」，卡面右上角显示「叠 N」角标，悬浮窗提示「选这张就是第 N+1 层」；② 局内 HUD 的武器/技能行改为 `.hw` span，悬停或长按显示「当前 Lv / 上限 / 本级效果 / 下一级」——图鉴由 welcome 后的新消息 `defs`（`CARD_DEFS`：18 武器 + 18 技能，`n/m/d`）下发一次，`#weapons, #skills` 放行 `pointer-events`；③ 结算面板新增「本局用时」：`runStartAt` 在 `startGame()` 中置位，`runover` 新增字段 `secs`，`#roTime` 显示「X 分 Y 秒」
20. v0.14.0：任务 10 交付（workbuddy，报告 `tools\WORKBUDDY-报告-10.md`）——`WEAPON` 补充 ice/boom/orbit/mine/blood/turret 的进化数值，`EVOLVE` 由 6 条扩展至 12 条，包含六条 A 分支进化（裂霜棱镜/三叉回旋/四重星环/连锁爆破/噬血之刃/双生炮台）；客户端补充 `iceshatter` / 4 刃 / `minefire` 火圈 / `bloodheal` / 双炮台。v0.14.1：地面圈纳入快照——`snapshot()` 新增 `pd`（存活 puddle 的 `k/x/y/r/l`，宿主 1200 范围内），客户端 `pudArr` 与 `drawGroundFx` 按 kind 绘制绽放/余震/灰烬领域三种效果（毒池、地雷火仍走 effects，不重复绘制）；新增探针 `tools\_t16_pd.mjs`
21. v0.14.2：快照精简第二批——`hz`（场地危险区）按连接仅在内容变化时下发（`snapshot()` 中以 `hzSent` 比较 `JSON.stringify(hz)`，由 `ws.on('close')`/`resetWorld()` 负责清理），客户端 `if (s.hz) hzArr = s.hz;` 沿用旧值；怪物条目省略空 `nm` 与值为 0 的 `f`，`au/ar/tr` 仅挂载于精英/Boss。8799 实测平均 1275B→1013B/帧（-21%）；`_t8_helpers` 缓存 `hz`，`_t9_hazard` 改为读取缓存
22. v0.15.0：任务 13 挑战词条（报告 `tools\WORKBUDDY-报告-13.md`）——`CHALLENGES` 表包含 8 个词条（swarm/frenzy/tank/greed/burnout/fragile/rush/elite），开局可勾选 0~3 个，`{t:'ch',list}` 仅房主可修改；快照 `ch` 按变化下发，hub 携带各模式的 `best`；结算 `runover` 新增 `score`/`mods`，计分公式为 `关卡×100×(1+0.25×词条数)+击杀×2`；未勾选时所有倍率严格为 1
23. v0.15.1：任务 14 第 5 张图「余烬天穹」41~50（报告 `tools\WORKBUDDY-报告-14.md`）——`MAPS` 新增 id5，`mapIdxOf` 上限为 5，`MODES.cap` 40→50，客户端配色表新增一条；新 Boss「灰烬使徒」（灰烬火雨 + 半血召唤 2 个 12s 分身）；新怪 emberling/sentinel；落灰区 `ash`（`genHazards` 的 `mp===5`）；新增 `tools\_t14_seed.mjs`，用于写入测试账号 t14boss
24. v0.16.0：任务 15 装备加深（报告 `tools\WORKBUDDY-报告-15.md`）——词条 `g.a`（`AFFIX_POOL`，按品质 0/1/1/2/2/2 条）；洗练 `gear:reroll`（价格随次数递增，上限 9）；合成 `gear:fuse`（3 件同品质同部位提升一档）；强化 `gear:up`（+0~+5，每级 ×1.05，消耗 10×(lv+1) 晶核）；旧存档无 `g.a` 时按空数组处理；失败返回 `meta:err`，成功仅返回 `gear:inv`

## 待验证项（需真机验证，非代码问题）

- 精英怪：第 6 关起是否刷新、三种光环是否生效、击杀奖励是否延迟至清点阶段增加一次选牌
- 进化卡：某把武器升至 Lv5 后卡池是否出现 `e:` 卡，进化后的操作体验变化（workbuddy 仅提供理论倍率，shield 估计为 1.45~1.8 倍）
- Boss 第 3/5 个的双波与冲击波（WorkBuddy 的 bot 无法到达该阶段，仅通过 vm 测试）
- 第 21 / 31 关的岩浆池与虚空裂隙（同上，尚未在真机运行至该阶段）
- 救援复活：队友倒地后靠近 2.5 秒是否可拉起、被打断是否归零、一命模式是否确实不提供复活
- 结算面板「倒地 N 次」
- v0.13.4 的属性栏三项：获取「坚壁/聚能/嗜血」后，检查左上角是否显示 🛡 减伤 / ⏱ 冷却 / 🩸 击杀回血，且数值正确
- v0.13.4 卡面按版本下发：刷新页面后首次升级正常弹出三组卡，连续点击不出现空白或旧卡
- v0.13.5 叠层：同一张被动卡连续获取两次，第二次卡面右上角应显示「叠 2」、desc 带「已叠 1 层」，悬浮窗层数一致
- v0.13.5 HUD 说明：局内左上武器/技能行悬停（手机长按 350ms）可弹出图鉴，Lv 与上限与实际一致
- v0.13.5 用时：完成一局后结算面板「本局用时」为 X 分 Y 秒，重新开始一局后从 0 重新计时
- 美术：主角六种发型/配饰、八类怪物剪影，**本次均为新绘制内容，必须人工目视检查**
- 手机窄屏 <720px 三列重排，以及新增的 `.slot.evo` / `.card.evo` 金边星标是否导致布局溢出
- 装备相关：点击掉落卡是否出现「按下 + 槽位弹动」反馈；清点界面六格的 ✕ 丢弃至掉落栏后是否可捡回；投保件丢弃后是否进入回保池
- 基地：装备库与人物两个面板切换、穿/卸/卖、勾选回保后进入对局、失败 30 分钟后回保到账、库满时保留于 claims
- 选完卡界面仍可换装（v0.12.3 修复的「装不上」问题）
- 悬浮窗：面板关闭、切换下一关时提示应立即消失（v0.12.2 修复）
- 一命/狂潮模式选图后，确实从对应地图的起始关开始（虚空王座 = 31 关起）
- 三组选牌：第 3 关以后清点面板三栏九张的排布、`.midcol` 74vh 滚动条、窄屏下三栏是否过于拥挤（`_t14_offers` 仅验证数据，外观需人工目视检查）
- 左上属性栏「💢 暴伤」：换装备（霜握/虚空手甲/王庭手套 +0.25 倍）、获取 u:cdmg 卡后数值是否同步变化
- 圣光射线：锁定的怪物存活时射线是否跟随其转向、怪物死亡后是否停住；新六把武器的操作体验与数值
- 既有待验证项：退出本局按钮、技能自动施放节奏、一命模式 40 关「通关!」
- v0.14.0 六条进化线的真机操作体验与外观：冰锥箭进化后的爆环半径、回旋镖三叉是否三枚分开飞行、环刃变为 4 刃后每刃是否各计命中、地雷连锁爆破的火圈、血刃进化吸血飘字、双炮台朝向与两座是否重叠（`_t10_evolve` 仅验证数据）
- v0.14.1 地面圈：获取毒牙刃、`t:bloom`、`t:aftershock`、火焰喷吐 B 分支进化后，地面应出现绿/橙/暗紫色圆圈，最后 0.4 秒淡出，且不叠加双圈（8799 探针运行 90 秒未出现 puddle，仅在数据层验证 `pd` 数组存在）
- v0.15.0 挑战词条：在开局面板勾选 swarm/frenzy/tank 等词条后，开局怪物数量、怪物生命、精英概率是否相应变化；结算中的挑战分与最高分是否一致；未勾选时体验与之前一致
- v0.15.1 第 5 张图：第 40 关之后能否进入第 41 关、余烬天穹的底色与落灰区、灰烬使徒的火雨落点与半血分身（12 秒消失且不分裂）、焚灵/灰烬哨兵的外观
- v0.16.0 装备：装备卡上的词条行、洗练后数值变化与晶核扣除、3 件合成后剩余一件且品质提升、强化 +5 后属性与名字后缀；旧装备（无词条）穿戴后属性不得变化
- v0.16.0 装备面板外观：洗练/强化/合成三个按钮在窄屏下是否拥挤、合成勾选的交互是否顺畅（workbuddy 仅完成代码审查）

## 关键教训

- **修改含中文的源码仅可使用 edit/write 工具**，禁止使用 `Get-Content | Set-Content`：PowerShell 5.1 默认编码为 GB2312，会将 UTF-8 文件写为乱码，导致 `node --check` 直接报 SyntaxError（已发生两次，其中一次依靠 Edge 缓存才恢复 `game.js`）。读取 UTF-8 文件同样应使用 read 工具，`Get-Content` 会将中文读为乱码
- **覆盖层设置 `pointer-events: none` 时须单独放行其中的交互元素**，暂停面板的退出按钮失效即由此导致
- **同一「选牌面板」不可复用于两种场景**：精英掉落与清关升级共用同一面板且标题固定为「第 N 关 清点」，战斗中弹出时易被误认为已结算。奖励入口应分别记账，面板仅在清关时打开
- **沙箱内无法启动浏览器**：Edge 会报 `mojo platform_channel` 拒绝访问，headless CDP 端口不通，因此外观/布局仅可标注为「代码审查通过，待真机验收」，报告中不得写入「已确认外观正常」等结论
- **测试脚本不得虚报结果**：`node --check`、副本哈希、`Compare-Object` 差异行数、vm 断言均可自行复跑；报告仅可写「vm 覆盖」，不得写「真机验证」
- 删除文件须走回收站，不得使用 `Remove-Item` 直接删除
- 修改代码期间不得操作正在运行的 8731；WorkBuddy 的任务单中亦已明确此条
- 客户端 DOM 引用易失配：修改 `public\index.html` 后，使用 `node tools\_idcheck.mjs` 核对所有 id 是否存在
- **选牌面板的重绘 key 不能仅依据卡牌**：`offersKey` 仅拼接卡牌 id 与刷新次数，装备更换时其值不变，导致服务端已换装而界面未更新（v0.12.1/v0.12.3 两次均出现此问题）。任何「面板内可变状态」均须具备独立指纹
- **悬浮窗须主动收起**：面板整体隐藏或切换界面时不会触发 mouseleave，`#tip` 将残留于战斗画面（v0.12.2 修复）
- **版本号等小改动同样不得使用 PowerShell 写文件**：一次 `Get-Content`+`Replace`+`Set-Content` 即将 `game.js` 的中文全部写为乱码（`node --check` 报 `Unexpected identifier '鈿'`），最终依靠 `tools\_bak` 中的备份恢复

## 相关文件

- 任务单：`WORKBUDDY-任务-6.md`（局外成长/账号/基地）、`-7.md`（主线模式）、`-8.md`（武器/技能/选牌）、`-9.md`（精英/进化/Boss 分档/场地/救援/美术）、`-10.md`（另外 6 把武器进化，已派发并交付）、`-11.md`（装备/套装/掉落/回保）、`-12.md`（武器 12→18、技能 6→18、被动卡 11→31，含「接手须知 0.1」）、`-13.md`（挑战词条）、`-14.md`（第 5 张图「余烬天穹」）、`-15.md`（装备词条/洗练/合成/强化），派单提示词 `WORKBUDDY-提示词-13/14/15.txt`
- 执行报告：`tools\WORKBUDDY-报告-6.md`、`报告-7.md`、`报告-8.md`、`报告-9.md`、`报告-11.md`
- **复用地图：`WORKBUDDY-复用地图.md`**——编写新任务单时应参照该文档，将「可复用内容」列于任务单开头（行号索引、选卡链路、快照字段、测试跑法、既有问题、现成函数），避免执行方全仓重读
- 派单提示词：`tools\_prompt-12.txt`（参照 f0033 模板，报告名改为 12）
- 下一阶段方案：`游戏方案-下一阶段.md`（方向 A 内容与手感 / B 数值与节奏 / C 联机 / D 手机；A2+A1 已在任务 9 完成，**剩余 A1 的另外 6 把武器进化、C2 房间码、C3 中途加入补偿、C4 观战面板**）
- 配置文件：`data\accounts.json`（账号、晶核、升级、地图解锁 `maps`）
- 自查脚本：`tools\_idcheck.mjs`（DOM id 比对）、`tools\_uicheck.mjs`（无头 Edge 命中检测，**无法在沙箱内运行**，须在沙箱外执行）

## 给新会话的提示词

> 新会话，标题「制作小游戏5」。首先仅阅读 D:\DeepSeek Harness\WORKPLACE\1\game\rogue\HANDOFF.md 及同目录的 WORKBUDDY-复用地图.md；阅读完毕后回复「看完了，等你发话」，再简述拟修改的文件，等待确认。上会话的看门狗不在本会话中，须先使用 `run_in_background` 启动 `tools\watchdog.ps1 -Action watch -Region cn`；启动后读取 `tools\public-url.txt` 获取新的外网地址。
