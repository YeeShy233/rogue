# 交接：rogue 小游戏（2026-11-17 晚）

## 一句话现状

`D:\DeepSeek Harness\WORKPLACE\1\game\rogue` 是 Node + WebSocket 的联机 roguelike，代码版本 **v0.16.0**。**服务在跑**（看门狗后台作业活着，server PID 16132，隧道 `http://5686ec6.r6.cpolar.cn`，2026-12-02 14:30 重起）：这个后台作业一关，8731 和隧道一起停，新会话要自己用 `run_in_background` 起 `tools\watchdog.ps1 -Action watch`，外网地址每次重分配，看 `tools\public-url.txt`；本机 `http://127.0.0.1:8731`。

任务 9（精英怪 / 武器进化 / Boss 分档 / 场地 / 救援 / 美术）、任务 11（装备 + 套装 + 掉落 + 回保 + 基地装备库/人物面板）、任务 12（武器 12→18、技能 6→18、被动卡 11→31）都已交付上线（另有任务 13 挑战词条 v0.15.0、任务 14 第 5 图「余烬天穹」v0.15.1、任务 15 装备加深 v0.16.0）。**下一件事**：真机验收 v0.15.0 的挑战词条、v0.15.1 的第 5 张图与灰烬使徒、v0.16.0 的装备词条/洗练/合成/强化，外加任务 10 六条进化线与 v0.14.1 地面圈的旧账。

## 复用地图（新会话/新任务先读这份，别整仓重读）

派生任务单之前先读 `game\rogue\WORKBUDDY-复用地图.md`，那份是「别再重读一遍代码」的索引：

- 骨架与分工：`server.mjs` 单文件服务端（约 3890 行）+ `public\` 三个静态文件 + `tools\` 脚本 + `data\` 存档
- 服务端行号索引：常量表（`MAPS` `WEAPONS(2)` `SKILLS(2)` `STAT_CARDS(2)` `EVOLVE(_B)` `CARD_DEFS` 等）、装备/账号、选卡、战斗、快照、流程、WS 分发逐项标了行号，漂了用函数名 grep
- 选卡链路与快照字段表：改卡池或卡面只看那一串；往快照加字段前先看现有字段有没有现成的
- 测试脚手架：哪些是 vm 离线测、哪些是 8799 真机、真机副本怎么起、`grabFunc` 遇默认参数 `{}` 会截断的坑、`_audit` / `_fast` / `_chk_hash` 三件套怎么用、回归必跑清单
- 踩过的约束：含中文源码只用 `edit`/`write`、`#hud` 是 `pointer-events:none`、只发一次的东西别塞快照
- 现成可复用函数：`fillOffers`、`nearestTarget`、`decorateOffers` + `offerVer`、`sendDefs` + `CARD_DEFS`、`rollDmg`、`makeBot/auth/join/me`

## 进程与运维

- 8731 由看门狗 `tools\watchdog.ps1` 的 watch 模式守着：杀掉服务进程后 1~3 秒内会自动拉起新进程
- 看门狗没有常驻：它只活在启动它的那个终端/后台作业里，那个东西一关，服务和隧道一起停。**交接时它已经停了**，第一个后台作业要自己开：
  `pwsh -Command "cd 'D:\DeepSeek Harness\WORKPLACE\1\game\rogue'; powershell -NoProfile -ExecutionPolicy Bypass -File tools\watchdog.ps1 -Action watch"`（必须 `run_in_background`，前台跑一结束子进程全死）
- 改完 `server.mjs` 必须重启才生效；静态文件（`public\*`）按请求读盘，改完刷新即可
- **版本号可能骗人**：静态文件是随改随生效的，`server.mjs` 不重启就还是旧逻辑，两种状态能同时存在（v0.10.0 就出过「新界面 + 旧服务端」）。判断线上跑的是不是新代码，比对进程 `StartTime` 与 `server.mjs` 的 `LastWriteTime`，再抓一次首页 `#ver`
- 重启步骤：`Get-Process node` 找 PID（`Get-NetTCPConnection` 在沙箱里会报「拒绝访问」，别指望它）→ `Stop-Process -Id <PID> -Force` → 等 12~15 秒让看门狗拉起 → 再 `Get-Process node` 看新 PID 与 `StartTime`
- 起停走 `watchdog.ps1 -Action start|stop|status|watch`，脚本里 `Start-Process` 的子进程会随父进程一起死，所以要用后台作业（`run_in_background`）跑 watch
- `/healthz` 返回 200 即服务正常
- **隧道地区**：`watchdog.ps1` 的 `-Region` 参数默认 `cn`，启动 cpolar 时带 `-region=$Region`（`watchdog.ps1:19` 参数、`:136`、`:142` 两处）。带 cn 落到 `cpolard.r6.cpolar.cn`（`47.117.72.101`，上海阿里云，本机实测 72~79ms）；不带就回落到香港 `cpolard.r11.cpolar.top`（`47.83.23.107`，118~122ms）。免费号也能用 cn，但落哪台由 cpolar 分，选不了城市
- 外网地址在 `tools\public-url.txt`，免费号每重启一次就换一个，别硬记；`curl` 会被沙箱搞成 000，用 `node tools\_urlcheck.mjs <url>` 验（默认探本机 8731）
- 测试副本（8799/8800）起服务时带 `DATA_DIR=tools/data`，别让它把测试账号写进线上 `data\accounts.json`；`_t9_seed.mjs` 会往这个目录播测试号

## 当前代码状态

- `public\game.js:109` `const VER = 'v0.16.0';`，`public\index.html:28` `<div id="ver">v0.16.0</div>` 同步
- `server.mjs` 与 `tools\_audit_server.mjs`（8799）、`tools\_fast_server.mjs`（8800，`stageNeedFor=3`）是同一份的副本，改完用 `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成；三份哈希对不上时先重生成再查
- 任务 8 的测试脚本：`tools\_t8_smoke.mjs`、`_t8_skills.mjs`、`_t8_healfreeze.mjs`、`_t8_unit.mjs`、`_t8_weapons.mjs`
- 任务 9 的测试脚本：`tools\_t9_cards.mjs`（41 张卡面 dump）、`_t9_evolve.mjs`、`_t9_elite.mjs`、`_t9_elite_mech.mjs`、`_t9_boss.mjs`、`_t9_boss_logic.mjs`、`_t9_hazard.mjs`、`_t9_revive.mjs`、`_t9_revive_logic.mjs`、`_t9_art.mjs`（path 数统计）、`_t9_seed.mjs`
- 任务 12 的测试脚本：`tools\_t12_pool.mjs`（三组结构/槽满/互斥）、`_t12_cards.mjs`（31 张卡 dump）、`_t12_dmg.mjs`、`_t12_evo.mjs`、`_t12_skill.mjs`、`_t12_live.mjs`（8799 真机 60s）、`_t14_offers.mjs`（三组 9 张不重复 + `cm` / `pd` 字段 + 选牌生效；要跑到第 3 关以后）；狂潮选图回归 `_t13_hordemap.mjs`；v0.13.5 新增 `_t15_stacks.mjs`（层数/副本隔离/代价行）、`_t15_live_info.mjs`（defs 图鉴 18+18）；任务 10 新增 `_t10_evolve.mjs`（六条进化线 99 条断言）、`_t10_live.mjs`（8801 加速副本）；v0.14.1 探针 `_t16_pd.mjs`（地面圈）
- 任务 13 的测试脚本：`tools\_t13_challenges.mjs`（vm：词条表/倍率/计分/互斥/best）、`_t13_live.mjs`（8799 真机：勾词条开局与结算分）
- 任务 14 的测试脚本：`tools\_t14_seed.mjs`（往 `tools\data` 播 t14boss 测试号，maps=5）、`_t14_live.mjs`（41 关之后）
- 任务 15 的测试脚本：`tools\_t15_gear.mjs`（词条/洗练/合成/强化 + 老存档兼容）、`_t15_gear_live.mjs`（8799 真机）；注意 `t15gear` 测试号会被 `saveAccounts` 持久化，重跑前要 `_t15_seed.mjs` 重播
- 改前备份：`tools\_bak\task9\*.orig`（任务 9 开工前）、`tools\_bak\elitefix\*.20261117-132916`（精英奖励改动前）、`tools\_bak\watchdog.ps1.20261117-111518`
- 整包备份：`game\backups\` 下按版本存 zip（排除 node_modules / tools\cpolar / tools\_sel / logs）
- 隔离测试服：`tools\_sel\`（server + public + node_modules 的副本），`PORT=8799 node server.mjs` 里跑，**必须用后台 job 跑**
- 回归机器人：`tools\_sel\bot.mjs`（玩法）、`bot2.mjs`（安全），改完跑一遍

## 本轮已上线的内容

1. 安全与健壮性（v0.7.3）：`meta:buy` 用 `hasOwnProperty` 查表、账号表 `Object.create(null)` 且全走 `getUser()`、join 时服务端发 UUID token 且只还给同账号、角色名强制用账号名、`scrypt` 改异步 + 全局 10 秒 40 次限流、消息处理套 try、幽灵房间自动 `backToHub()`
2. 难度（v0.7.4）：怪血复利 1.14 → **1.10**；基地阶段广播降到 4Hz（`hubFrame % 5`）
3. 主线（v0.8.0）：四张图各 10 关（锈铁城郊 1–10、冻雾矿坑 11–20、熔血裂谷 21–30、虚空王座 31–40），`standard` 改名「主线」封顶 40、`horde` 无限、`onelife` 跟主线封顶；基地可挑图；每图配色 + 专属怪 rime/bomber/phase
4. 客户端（v0.8.1~0.8.4）：音量滑块进设置面板（`rogue.vol`）、暂停面板「退出本局（算阵亡）」、三个按钮（暂停/设置/分享）移到右下竖排
5. 任务 8（v0.9.0）：武器 6→12、技能系统（6 槽 3 级自动施放）、选牌界面重写（4 武器槽 + 3+3 张牌 + 6 技能槽 + 共享刷新）、暴击溢出折伤害，详见 `tools\WORKBUDDY-报告-8.md`
6. 隧道改国内节点 + 「退出本局」点击穿透修复（`public\style.css` 里 `#pausebox #quitbtn { pointer-events: auto; }`）
7. 任务 9（v0.10.0，`tools\WORKBUDDY-报告-9.md`）：
   - 精英怪（st≥6 非 Boss 关，概率 `min(0.5, 0.14+(st-6)*0.04)`，光环 haste / ward / split，击杀奖励**攒到清关一起发**）
   - 武器进化：6 把老武器 Lv5 后出 `e:<wid>` 进化卡，数值在 `EVOLVE` 表，`WEAPON` 原值未动
   - 卡面文案全量重写（数字全由 `lvDmg` / `lvCd` / `SKILLS` / `EVOLVE` 生成）
   - Boss 分档：第 3 个起双波弹幕 + 召唤 8.5s + 狂暴线 60%，第 5 个起加落地冲击波（`k:'slam'`）
   - 场地变化：`rubble` / `ice` / `lava` / `rift` 四种区域，`genHazards(st)` 用 st 做种子确定性生成，快照 `hz`
   - 拉人复活（70 距 / 2.5s / 复活 50% 血 + 3s 无敌）+ 倒地代价（清关复活回血按 `downs` 递减 50/35/20/10%）
   - 主角与怪物美术重做（只改绘制层，每角色 ≤14 path）
8. v0.10.1：精英击杀不再中途弹选牌面板（之前会把「第 N 关 清点」误弹出来、看着像已结算），改成 `p.eliteUps++` 攒着，`clearStage` 里 `grantPending(p, Infinity, p.eliteUps)` 一起兑现；清点副标题多一行「其中精英 ×N」
9. 任务 11（v0.12.0，`tools\WORKBUDDY-报告-11.md`）：装备六部位（头/胸甲/鞋子/项链/手套/圣遗物）+ 六套（lava/frost/wild/void/bone/royal，各 2/4/6 件三档）+ 36 件装备；品质白绿蓝紫金红六档（`QUAL_MUL` 1→2.6、`QUAL_PRICE` 5→500）；清点面板右侧 `#dropright` 掉落栏（可往返换装，换下的不销毁）；基地 `#btnBag` 装备库 + `#btnChar` 人物面板（穿/卸/卖/勾回保）；赢了带出、输了作废，塔科夫式回保 30 分钟（`claims`，数量不限，局内换下的投保件进 `p.loose`）
10. v0.12.1：换装后局部重绘（`gearSigOf` / `refreshGearUI`）+ 掉落卡按下反馈 + 换上槽位 `gpop` 弹一下
11. v0.12.2：局内清点六格装备可「✕ 丢弃」（进掉落栏，投保件进 `p.loose`）；基地人物面板可「✕ 丢弃」（直接销毁，二次确认，不给晶核）；修悬浮窗在面板关闭后赖在屏幕上
12. v0.12.3：选完卡那一屏（panelKey='next'）换装不刷新——把装备指纹刷新提到 `syncLevelUI` 最前，`showNext` 也主动渲染装备排/掉落栏
13. v0.12.4：三种模式都能选图（`startGame` 的 `startStage` 改成统一读 `MAPS[mapIdx-1].start`，狂潮/一命也生效；基地选图行不再只对主线显示）
14. 任务 12（20:27 交付，**交付时没改版本号**，后续从 v0.13.1 起接着记；`server.mjs` 新增 `WEAPONS2` / `SKILLS2` / `STAT_CARDS2` / `EVOLVE_B`）：武器 12→18（blade/crossbow/hammer/fang/beam/spike）、技能 6→18、被动卡 11→31、A/B 两套进化（`e:<wid>` 与 `e:<wid>:b`，同一把武器只能进化其一）
15. v0.13.1：狂潮不再选图（`server.mjs:3339` `startStage` 对 horde 固定 1；`server.mjs:3711` 拦截 map 消息并提示；`public\game.js:3328` `showMaps` 排除 horde）
16. v0.13.2：圣光射线锁最远怪后，射线方向跟着那只怪走（`pr.tid` 记目标，`tickProjectiles` 里按目标重算 `pr.ang`，目标死了停在最后角度）
17. v0.13.3：三组选牌（武器 3 / 技能 3 / 被动 3 共 9 张，仍只挑一张）——`rollOffers` 返回 `{w,s,p}`，新 `rollPassiveOffers`；**武器组/技能组不再混被动**（`rollWeaponOffers` / `rollSkillOffers` 里的 `statPool` 分支已删）；快照加 `ofp`；`public\index.html` 新增 `#cardrow-p`，`.midcol` 加 `max-height:74vh` 可滚；左上属性栏补「💢 暴伤 ×N」（快照新字段 `cm`）
18. v0.13.4：整理与补齐（行为不变为主）——三处「找最近的活玩家」合并为 `nearestTarget()`；两个选卡函数的收尾合并为 `fillOffers(pool, first, freshPool, opts)`（`opts.skipEvo` 保进化卡不被顶掉）；客户端 `openPanel`/`showNext` 的装备区刷新合并为 `renderGearPanels()`；删掉没用的 `SLOT_NAMES`；属性栏加「🛡 减伤 / ⏱ 冷却 / 🩸 击杀回血」（快照新字段 `dm` / `cd` / `lc`，没生效时不显示），装备面板「技能冷却」改叫「冷却」；快照卡面只发变化——`rollOffers` 里 `p.offerVer++`，`snapshot()` 只在版本变了的那一帧整块发 `ofw/ofs/ofp`，且只发给本人，其余帧只带 `ofv`
19. v0.13.5：三项可见性补齐——① 被动卡记层数：`applyUpgrade` 里 `p.cards[id] = (p.cards[id] || 0) + 1`，`decorateOffers` 把被动卡拷一份再挂 `st`（已有层数）并在 desc 后追「（已叠 N 层）」，卡面右上角「叠 N」角标，悬浮窗写「选这张就是第 N+1 层」；② 局内 HUD 的武器/技能行改成 `.hw` span，悬停/长按看「当前 Lv / 上限 / 本级效果 / 下一级」——图鉴由 welcome 后新消息 `defs`（`CARD_DEFS`：18 武器 + 18 技能，`n/m/d`）下发一次，`#weapons, #skills` 放行 `pointer-events`；③ 结算面板加「本局用时」：`runStartAt` 在 `startGame()` 置位，`runover` 新字段 `secs`，`#roTime` 显示「X 分 Y 秒」
20. v0.14.0：任务 10 交付（workbuddy，报告 `tools\WORKBUDDY-报告-10.md`）——`WEAPON` 补 ice/boom/orbit/mine/blood/turret 的进化数值，`EVOLVE` 从 6 条扩到 12 条，六条 A 分支进化（裂霜棱镜/三叉回旋/四重星环/连锁爆破/噬血之刃/双生炮台）；客户端补 `iceshatter` / 4 刃 / `minefire` 火圈 / `bloodheal` / 双炮台。v0.14.1：地面圈终于进快照——`snapshot()` 新增 `pd`（存活 puddle 的 `k/x/y/r/l`，宿主 1200 内），客户端 `pudArr` + `drawGroundFx` 按 kind 画绽放/余震/灰烬领域三种（毒池、地雷火仍走 effects，不重复画）；新增探针 `tools\_t16_pd.mjs`
21. v0.14.2：快照瘦身第二批——`hz`（场地危险区）按连接只在内容变化时下发（`snapshot()` 里 `hzSent` 比 `JSON.stringify(hz)`，`ws.on('close')`/`resetWorld()` 负责清），客户端 `if (s.hz) hzArr = s.hz;` 沿用旧值；怪物条目省掉空 `nm` 与为 0 的 `f`，`au/ar/tr` 只挂精英/Boss。8799 实测平均 1275B→1013B/帧（-21%），`_t8_helpers` 缓存 `hz`、`_t9_hazard` 改读缓存
22. v0.15.0：任务 13 挑战词条（报告 `tools\WORKBUDDY-报告-13.md`）——`CHALLENGES` 表 8 个词条（swarm/frenzy/tank/greed/burnout/fragile/rush/elite），开局勾 0~3 个，`{t:'ch',list}` 只有房主能改；快照 `ch` 按变化发、hub 带每个模式的 `best`；结算 `runover` 多 `score`/`mods`，计分 `关卡×100×(1+0.25×词条数)+击杀×2`；不勾时所有倍率严格为 1
23. v0.15.1：任务 14 第 5 张图「余烬天穹」41~50（报告 `tools\WORKBUDDY-报告-14.md`）——`MAPS` 加 id5、`mapIdxOf` 上限 5、`MODES.cap` 40→50、客户端配色表补一条；新 Boss「灰烬使徒」（灰烬火雨 + 半血召唤 2 个 12s 分身）；新怪 emberling/sentinel；落灰区 `ash`（`genHazards` 的 `mp===5`）；新增 `tools\_t14_seed.mjs` 播测试号 t14boss
24. v0.16.0：任务 15 装备加深（报告 `tools\WORKBUDDY-报告-15.md`）——词条 `g.a`（`AFFIX_POOL`，按品质 0/1/1/2/2/2 条）、洗练 `gear:reroll`（价格随次数递增、上限 9）、合成 `gear:fuse`（3 件同品质同部位升一档）、强化 `gear:up`（+0~+5，每级 ×1.05，10×(lv+1) 晶核）；老存档无 `g.a` 当空数组；失败走 `meta:err`、成功只回 `gear:inv`

## 待验证（需要真机点，不是代码问题）

- 精英怪：第 6 关起能不能刷出来、三种光环有没有效果、击杀后到清点才多一次选牌
- 进化卡：某把武器升到 Lv5 后卡池里有没有 `e:` 卡，进化后手感变化（workbuddy 只给了理论倍率，shield 估 1.45~1.8 倍）
- Boss 第 3/5 个的双波与冲击波（WorkBuddy 的 bot 活不到那儿，只 vm 测过）
- 第 21 / 31 关的岩浆池与虚空裂隙（同上，没真机跑到）
- 拉人复活：队友倒地后靠近 2.5 秒能否拉起、被打断是否归零、一命模式确实不给复活
- 结算面板「倒地 N 次」
- v0.13.4 的属性栏三项：拿到「坚壁/聚能/嗜血」以后看左上有没有 🛡 减伤 / ⏱ 冷却 / 🩸 击杀回血，数字对不对
- v0.13.4 卡面按版本发：刷新页面后第一次升级照常弹三组卡，连点几下不出空白或旧卡
- v0.13.5 叠层：同一张被动卡连拿两次，第二次卡面右上角应显示「叠 2」、desc 带「已叠 1 层」；悬浮窗里层数对得上
- v0.13.5 HUD 说明：局内左上武器/技能行悬停（手机长按 350ms）能弹出图鉴，Lv 与上限跟实际一致
- v0.13.5 用时：打完一局结算面板「本局用时」是 X 分 Y 秒，重开一局后重新从 0 算
- 美术：主角六种发型/配饰、八类怪物剪影，**这次全是新画的，必须人眼看**
- 手机窄屏 <720px 三列重排、新加的 `.slot.evo` / `.card.evo` 金边星标有没有撑破布局
- 装备那一批：掉落卡点下去有没有「按一下 + 槽位弹一下」；清点六格的 ✕ 丢进掉落栏后还能不能捡回；投保件丢了是不是进回保池
- 基地：装备库/人物两个面板切换、穿/卸/卖、勾回保后进局、输了 30 分钟后回保到账、库满时留在 claims
- 选完卡那一屏还能换装（v0.12.3 修的，就是「装不上」那个 bug）
- 悬浮窗：面板关掉、切下一关时提示要立刻消失（v0.12.2 修的）
- 一命/狂潮选图后确实从对应图的起始关开打（虚空王座 = 31 关起）
- 三组选牌：第 3 关以后清点面板三栏九张的排布、`.midcol` 74vh 滚动条、窄屏下三栏是否挤成一团（`_t14_offers` 只验数据，外观要人眼看）
- 左上属性栏「💢 暴伤」：换装备（霜握/虚空手甲/王庭手套 +0.25 倍）、拿 u:cdmg 卡后数字是否跟着跳
- 圣光射线：锁定的怪活着时射线是否贴着它转、怪死了是否停住；新六把武器的手感与数值
- 老待验证项：退出本局按钮、技能自动施放节奏、一命模式 40 关「通关!」
- v0.14.0 六条进化线的真机手感与外观：冰锥箭进化后的爆环半径、回旋镖三叉是不是三枚分开飞、环刃变 4 刃后每刃是否各算命中、地雷连锁爆破的火圈、血刃进化吸血飘字、双炮台朝向与两座是否糊在一起（`_t10_evolve` 只验数据）
- v0.14.1 地面圈：拿到毒牙刃、`t:bloom`、`t:aftershock`、火焰喷吐 B 分支进化后，地面该有绿/橙/暗紫的圈，最后 0.4 秒淡出，不叠双圈（8799 探针 90 秒没等到 puddle，只在数据层验过 `pd` 数组存在）
- v0.15.0 挑战词条：开局面板勾 swarm/frenzy/tank 等，开局怪数、怪血、精英概率是否跟着变；结算那行挑战分与最高分是否对得上；不勾时手感跟以前一样
- v0.15.1 第 5 张图：40 关之后能不能进 41 关、余烬天穹的底色与落灰区、灰烬使徒的火雨落点与半血分身（12 秒消失、不分裂）、焚灵/灰烬哨兵的外观
- v0.16.0 装备：装备卡上的词条行、洗练后数值变化与扣的晶核、3 件合成后剩一件且品质升档、强化 +5 后属性与名字后缀；老装备（没有词条）穿上去属性不能变
- v0.16.0 装备面板外观：洗练/强化/合成三个按钮在窄屏下有没有挤、勾选合成的交互是否顺手（workbuddy 只做了代码审查）

## 血泪教训

- **改含中文的源码只用 edit/write 工具**，绝对不要 `Get-Content | Set-Content`：PowerShell 5.1 默认 GB2312，会把 UTF-8 文件写成乱码，`node --check` 直接 SyntaxError（已栽两次，其中一次靠 Edge 缓存才把 `game.js` 救回来）。读 UTF-8 文件也用 read 工具，`Get-Content` 会把中文读成乱码
- **覆盖层写 `pointer-events: none` 要把里面的交互元素单独放出来**，暂停面板的退出按钮就是这么失灵的
- **同一套「选牌面板」别拿给两种场景用**：精英掉落和清关升级共用一个面板，标题写死「第 N 关 清点」，战斗中途弹出来就像已经结算了。奖励入口分开记账，面板只在清关时开
- **沙箱里起不了浏览器**：Edge 会报 `mojo platform_channel` 拒绝访问，headless CDP 端口不通，所以外观/布局永远只能「代码审查通过，待真机验收」，不许在报告里写「已确认好看」
- **测试脚本不许谎报**：`node --check`、副本哈希、`Compare-Object` 差异行数、vm 断言，这些自己能复跑；报告只写「vm 覆盖」不写「真机验证」
- 删文件走回收站，别 `Remove-Item` 直接删
- 改代码期间不要碰正在跑的 8731；WorkBuddy 的任务单里也写死了这条
- 客户端 DOM 引用容易失配：改完 `public\index.html` 用 `node tools\_idcheck.mjs` 数一遍 id 是否都在
- **选牌面板的重绘 key 不能只看卡牌**：`offersKey` 只拼卡牌 id + 刷新次数，装备换了它不变，于是服务器换了装、界面不动（v0.12.1/v0.12.3 两次都栽在这）。任何「面板里能改的状态」都要有自己的指纹
- **悬浮窗要主动收**：面板整块藏掉或切屏时鼠标不会触发 mouseleave，`#tip` 会赖在战斗画面上（v0.12.2 修）
- **升版本号这类小改动也别用 PowerShell 写文件**：一次 `Get-Content`+`Replace`+`Set-Content` 就把 `game.js` 的中文全写成乱码（`node --check` 报 `Unexpected identifier '鈿'`），靠 `tools\_bak` 里的备份才救回来

## 相关文件

- 任务单：`WORKBUDDY-任务-6.md`（局外成长/账号/基地）、`-7.md`（主线模式）、`-8.md`（武器/技能/选牌）、`-9.md`（精英/进化/Boss 分档/场地/救援/美术）、`-10.md`（另外 6 把武器进化，已派并交付）、`-11.md`（装备/套装/掉落/回保）、`-12.md`（武器 12→18、技能 6→18、被动卡 11→31，含「接手须知 0.1」）、`-13.md`（挑战词条）、`-14.md`（第 5 张图「余烬天穹」）、`-15.md`（装备词条/洗练/合成/强化），派单提示词 `WORKBUDDY-提示词-13/14/15.txt`
- 执行报告：`tools\WORKBUDDY-报告-6.md`、`报告-7.md`、`报告-8.md`、`报告-9.md`、`报告-11.md`
- **复用地图：`WORKBUDDY-复用地图.md`**——写新任务单时先照它把「能复用的地方」列进任务单开头（行号索引、选卡链路、快照字段、测试跑法、踩过的坑、现成函数），别让执行方整仓重读
- 派单提示词：`tools\_prompt-12.txt`（照 f0033 模板，报告名换成 12）
- 下一阶段方案：`游戏方案-下一阶段.md`（方向 A 内容手感 / B 数值节奏 / C 联机 / D 手机；A2+A1 已在任务 9 做完，**剩 A1 的另外 6 把武器进化、C2 房间码、C3 中途加入补偿、C4 观战面板**）
- 配置文件：`data\accounts.json`（账号、晶核、升级、地图解锁 `maps`）
- 自查脚本：`tools\_idcheck.mjs`（DOM id 比对）、`tools\_uicheck.mjs`（无头 Edge 命中检测，**沙箱里跑不起来**，要在沙箱外跑）

## 给新会话的提示词

> 新会话，标题「制作小游戏5」。先只读 D:\DeepSeek Harness\WORKPLACE\1\game\rogue\HANDOFF.md 和同目录的 WORKBUDDY-复用地图.md，看完回一句「看完了，等你发话」，再简述打算动哪几个文件，等点头；上会话的看门狗不在你这儿，要先自己用 `run_in_background` 起 `tools\watchdog.ps1 -Action watch -Region cn`，起完读 `tools\public-url.txt` 拿新外网地址。
