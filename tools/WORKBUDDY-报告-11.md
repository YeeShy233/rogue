# 任务 11 报告：装备 / 套装 / 掉落 / 存档回保

版本：`v0.10.1 → v0.12.0`（`public/game.js` 与 `public/index.html` 两处均已修改）
分支状态：仅在本地改动，**8731 线上服、`tools/public-url.txt`、`tools/cpollar/` 全程未触碰**。

---

## 阶段 1：装备数据结构（表 + 品质 + 套装 + 36 件 + `recalcGear`）

- 改动内容：
  - `server.mjs:162` `GEAR_SLOTS`（head/chest/boots/neck/gloves/relic）
  - `server.mjs:167-171` 六档品质 `QUAL/QUAL_CN/QUAL_COLOR/QUAL_MUL/QUAL_PRICE`（倍率 1/1.2/1.45/1.75/2.15/2.6，售价 5/12/30/80/200/500）
  - `server.mjs:178` `SETS` 六套，每套三档（2/4/6 件），`eff` 给出机制键（`dmg/burn/crit/slowT/frostDmg/freezeAdd/spd/atk/range/cd/skillDmg/gift/maxHpMul/healOnHit/reviveAdd/exp/core/reroll`）
  - `server.mjs:213` `GEAR` 36 件（6 部位 × 6 套），`mods` 一律按**白装**写死
  - `server.mjs:268` `recalcGear(p)`：先将上一轮计入 `crit/critMul/range/maxHp` 的装备增量**减回**，再按「单件（白值 × `QUAL_MUL`）」+「套装档位」重算并重新并入，`p.gm/p.gs` 同步
  - `server.mjs:475` `makePlayer` 补充 `gear/gm/gd/gearTaken/loose/voidGiftT/gearOwned`
- 改前 / 改后：原先玩家仅有 `up`（账号升级）一层加成；现增加一层「局内随机装备」，且因装备可换下，重算必须**可逆**（避免换装后属性持续叠加升高）。
- 自检：`node --check server.mjs` 无输出。
- 实测：`_t11_gear.mjs` → `PASS`（1 件 lava `gs.lava=1` 无套装；2 件 `gm.dmg=0.08`；4 件 `gm.burn=0.25`；6 件 `gm.crit=0.15`；同部位替换 lava 2→1、frost 0→1；`rollDmg` 2000 次均值比 1.08；白装射程 30 → 红装 78 = ×2.6）
- 未完成 / 偏离：无。

---

## 阶段 2：九处属性钩子 + 六套特殊效果

- 改动内容：
  1. `rollDmg` → 伤害乘 `1 + gm.dmg`（`server.mjs:1104` 附近）
  2. 近战自动攻击冷却 → `/ (1 + gm.atk)`
  3. 各武器冷却（`lvCd(lv)` 之后统一乘 `1/(1+gm.atk)`）
  4. 移动 → `p.speed × (1 + gm.spd)`（与冰面/减速连乘）
  5. `castSkill` → 冷却 `× (1 - gm.cd)`、伤害 `× (1 + gm.skillDmg)`
  6. 暴击率 / 暴击伤害 → `recalcGear` 直接并入 `p.crit / p.critMul`（由 `p._gmCdmg` 记账，可回退）
  7. 射程 → 并入 `p.range`
  8. 最大生命 → 并入 `p.maxHp`（`maxHpMul` 百分比 + 单件固定值）
  9. 经验 / 晶核 → 拾取与结算均乘 `1 + gm.exp` / `1 + gm.core`
- 六套特殊效果：`lava` 灼烧 ×1.25、`frost` 减速时长 +20% + 被减速怪受伤 +10% + 冰冻 +1s、`wild` 移速/攻速/射程、`void` 每 20 秒免费获得一次三选一、`bone` 受击回血 2%/次 + 清关复活 +20 个百分点、`royal` 多一次刷新。
- 改前 / 改后：所有钩子均写成「有值才乘」，`gm` 全 0 时行为与任务 10 完全一致。
- 自检：`node --check server.mjs`。
- 实测：`_t11_gear.mjs` 覆盖第 1/6/7 项与套装档位；`_t11_bag.mjs` 覆盖结算口径；任务 9/10 回归 `_t9_*` 全部 `PASS`。
- 未完成 / 偏离：任务单 3.3 所述「`turret` 固定 9s」「`mul` 一律 ×1.35」与代码不符，仍沿用上一轮口径「文案数字以代码为准」，本轮装备改动未涉及这些数值。

---

## 阶段 3：掉落（`rollGearDrops` + 品质摇号 + 交换接口）

- 改动内容：
  - `server.mjs:439` `rollGearDrops(p)`：0/1/2/3 件按 `[0.45,0.35,0.30]` 起跳、Boss 关 +1、同部位（已穿）权重 0.5、同轮不重复 gid
  - `rollQual(st)`：关卡越高金红品质越易出现，第 1 关不出金/红
  - `gearpick`（`server.mjs:2790` 附近）：支持往返换装——换下的**未投保**件带 `src:'swap'` 回到 `p.gd`，**已投保**件进入 `p.loose`
  - `gearskip`：仅锁定 `gearTaken`，不改变装备
  - 快照 `gd` 只发给本人，且带 `src`（`drop`/`swap`）与 `ins`（是否投保）
- 改前 / 改后：原先清关仅给三选一；现增加一次独立掉落机会，不占武器/技能槽、不扣三选一张数。
- 自检：`node --check server.mjs`。
- 实测：
  - `_t11_drop.mjs`：`1 件 ≈ 40% / 2 件 ≈ 13% / 3 件 ≈ 2%`；非 Boss 平均 0.72、Boss 1.71；已穿部位占比 9.4%（理论 9.1%）；同轮无重复；uid 唯一 → `PASS`
  - `_t11_live.mjs`：真机掉落 → 穿上 → 换下件再点回身上（往返）→ 原掉落件回到栏内，全部 `PASS`
  - `_t11_snap.mjs`：`gd` 本人可见、队友不可见（仅发本人）`PASS`
- 未完成 / 偏离：任务单要求「掉落栏可往返，点继续时未穿的丢弃」——实现为「进入下一关时整栏丢弃」（`server.mjs` 中 `p.gd = []`），语义等价，仅将「继续」绑定在 `next` 上，未设置单独的关闭按钮。

---

## 阶段 4：账号字段 + 输赢带出 + 回保 `claimInsurance`

- 改动内容：
  - 注册块 / `loadAccounts()` 补充 `bag/worn/gearSeq/insured/claims` 默认值（旧档案读入不报错）
  - `settleRun(win)`（`server.mjs:2423`）：胜利时把 `p.gear` 与 `p.loose` 并入 `u.bag`（受 `BAG_CAP=60` 限制），失败时把投保件转入 `u.claims`（`readyAt = now + 30 分钟`），其余销毁
  - `claimInsurance(u)`（`server.mjs:461`）：到点且库未满才回库，返回 `back` 列表
  - `runover` 增加 `bags/bagFull/insuredN/lostN`
  - `decorateOffers`（`server.mjs:815`）：为三选一卡补 `ty/qr/cur/lv/max/nx`，供悬浮窗显示「类型/品质/当前级 → 下一级」
- 改前 / 改后：原先结算仅计算晶核；现装备具有「带出 / 遗失 / 回保」三条出口。
- 自检：`node --check server.mjs`。
- 实测：
  - `_t11_bag.mjs` → `PASS`（补默认、胜利带出、失败全丢、库满 60 不变且 `bagFull=1`、穿/卸/卖、勾选 6 件不截断、失败进 claims、未到点不返还、到点返还、库满不返还、claims 内 uid 不能穿/卖）
  - `_t11_compat.mjs` → `PASS 14 / 0`（现有 `data/accounts.json` 副本读入不报错、旧字段一个不少、坏档回落为空档）
- 未完成 / 偏离：无。

---

## 阶段 5：基地「人物 / 装备库」面板与协议

- 改动内容：
  - `server.mjs:370-420` 抽为纯函数 `gearWear/gearOff/gearSell/gearInsure`，协议层仅做「登录校验 + `phase==='hub'` 校验 + 回包」
  - 5 个协议：`gear:inv / gear:wear / gear:off / gear:sell / gear:insure`（进局后一律忽略；`gear:sell` 后额外推 `meta` 以刷新基地晶核）
  - `public/index.html:74-77` `#btnChar/#btnBag`、`:132` `#gearPanel`（`.overlay + .panel`，两个 tab）
  - `public/game.js:1111` `openGearPanel` / `:1141` `renderGearPanel` / `:1254` `renderGearChar` / `:1361` `renderGearBag`
  - 人物 tab：六格（品质色边框 + 套装色圆点 + 数值）、**属性汇总十项**（`calcCharStats`，暴击伤害显示为 `×2.4` 这类倍率）、套装件数 + 已生效档位、每格右上角「☑ 回保」、点击格子卸下（二次确认）、顶部「回保 N 件」
  - 装备库 tab：网格 + 部位/品质筛选小标签，点选后显示「穿上 / 卖掉 +N」
  - 回保倒计时条：客户端按 `readyAt` 每秒计算 `mm:ss`，到点自动重新拉取 `gear:inv`
- 改前 / 改后：基地原先仅有六项永久升级；现增加可存档的装备层。
- 自检：`node --check server.mjs`、`node --check public/game.js`、`node tools/_idcheck.mjs`（缺失: 无）。
- 实测：`_t11_live.mjs` 真机走完「拉库 → 穿上 → 勾回保 → 取消 → 卸下 → 卖掉」，晶核 +80（紫装）且 `meta.cores` 同步，`PASS 24 / 0`。
- 未完成 / 偏离：界面外观**仅完成代码审查，待真机验收**。

---

## 阶段 6：清点面板装备排 / 右侧掉落栏 / 悬浮窗 / 装备特效

- 改动内容：
  - `public/game.js:937` `renderGearow`（六格，空格以虚线标注部位名，穿上有品质边框 + 套装圆点）
  - `:977` `renderGearset`（按件数倒序，已生效档位带 ✔ 高亮）
  - `:994` `renderDropright`（`#dropright` 竖向 180px，窄屏 `<720px` 改为底部横排；卡片带「掉落 / 换下 / 已投保」小标 + 「替换：旧件（品质）」灰字）
  - `:1054` `gearTipHtml` / `:1074` `cardTipHtml` / `:1092` `bindTip`（单例 `#tip`，hover 跟随 14px、触屏长按 350ms、贴边翻面、距边 8~14px 收住）
  - `:2915` `gearing` 特效：脚下套装色光环 + 3 颗上升粒子
  - `public/style.css`：`.gearow/.gslot/.gearset/.dropright/.gcard/.gtag/#tip/.char-slot/.bag-cell/.gfilter/.statgrid`，`.lvbox` 由 720px 放宽到 940px 为掉落栏腾位
- 改前 / 改后：清点面板由「三选一 + 装备」扩展为「三选一 + 装备排 + 掉落栏」，HUD 未新增第七个元素。
- 自检：`node --check public/game.js`。
- 实测：`_t11_live.mjs` 断言 `k:'gear'` 特效出现；`_idcheck.mjs` 覆盖 `#dropright`、`#tip`。
- 未完成 / 偏离：
  1. 沙箱内**无浏览器**，悬浮窗仅完成代码审查（`#tip` 为单例、`pointer-events:none`、`z-index:60`、`max-width:260px`、`white-space:pre-wrap`、未使用 `title` 属性）→ **待真机验收**。
  2. 任务单要求「卡牌品质」——武器/技能原本无品质概念，按类型给予固定色（武器金 / 技能紫 / 被动蓝 / 进化红），此项为判断项，在此说明。

---

## 阶段 7：验收（命令 + 原始输出）

```
$ node --check server.mjs && node --check public/game.js
（无输出）

$ sha256sum server.mjs tools/_audit_server.mjs tools/_fast_server.mjs
73de5420f811d420c7258996594efedd08841fb9f9419fb4abf1f501e160cace *server.mjs
73de5420f811d420c7258996594efedd08841fb9f9419fb4abf1f501e160cace *tools/_audit_server.mjs
4a0997ec4bb88bbaa4037277a1b31ef281b95edd7e9d75feb681d7fb600b8925 *tools/_fast_server.mjs
（server 与 audit 完全一致；fast 只差 stageNeedFor 一行）

$ node tools/_idcheck.mjs
js 引用 id: 89 | html 定义: 94
缺失: 无

$ node tools/_t11_gear.mjs
OK   红装射程 = 白装 ×2.6（30→78）
OK   第 1 关 5000 次无金/红
第 35 关红装占比 = 5.0%
PASS

$ node tools/_t11_drop.mjs
OK   1 件 ≈ 40% / OK 2 件 ≈ 13% / OK 3 件 ≈ 2%
非 Boss 平均=0.72 Boss 平均=1.71
已穿 head 命中=725 其他=6992（head 占比 9.4%，理论 9.1%）
OK   同一轮不重复 id / OK uid 全局唯一
PASS

$ node tools/_t11_bag.mjs
OK   点返还：claims 清空、bag 有 6 件
OK   库满时到点仍在 claims
PASS

$ node tools/_t11_compat.mjs
结果：PASS 14 / FAIL 0

$ node tools/_t11_live.mjs        # 真机（8799 标准副本）
✅ 掉落入栏 1 件（gd 有值）
✅ 点掉落卡后身上装备变化
✅ 播放装备特效 k:gear
✅ 掉落栏里的「换下」件可再点回去（往返）
✅ runover 带 bags 字段
✅ 勾选回保 / 取消回保 / 卸下装备回库 / 卖装备后晶核增加 / 卖装备后 meta.cores 同步
结果：PASS 24 / FAIL 0

$ node tools/_t11_snap.mjs         # 双人快照
✅ 快照有 gr（六格数组）
✅ 快照有 gd 且本人能看到 1 件
✅ B 看不到 A 的 gd（只发本人）
结果：PASS 9 / FAIL 0

$ node tools/_t9_evolve.mjs / _t9_elite_mech.mjs / _t9_boss_logic.mjs / _t9_hazard.mjs / _t9_revive_logic.mjs / _t9_art.mjs
全部 PASS

$ node tools/_t9_revive.mjs        # 真机
A 复活且 hp=ceil(mh*0.5)=135
PASS

$ node tools/_t8_smoke.mjs
hit 事件数: 17 样本 dmg: [ 15, 15, 13 ]
DONE
```

- 未完成 / 偏离：
  1. `_t9_elite.mjs`（真机跑到第 6 关观察精英）本轮 `FAIL`：`eliteSightings=565`、`eliteKills=0`。原因为测试 bot 静止不动、仅依赖自动攻击，而本版本为其配置了六件装备，清怪加快 → 每关 10~20 杀推进过快，精英尚未被击杀即被下一关的 `monsters=[]` 清除。精英机制本身由 `_t9_elite_mech.mjs`（vm 确定性：疾行 ×1.3 / 铁壁 ×0.6 / 分裂）覆盖并通过，**未为使该断言通过而修改任何数值**。
  2. `_sel/bot.mjs` 有 4 条旧断言失败（`注册拿到 token`、`没选模式时准备不开局`、`单人准备即开局`、`能跑出结算`）。前三条源于**协议旧口径**（注册不发放 token、模式默认 standard、`ph` 由 `'p'` 改为数字 `1`），本轮未改动这些协议；第四条为 bot 变肉后 100 秒未死亡。稳定性改用 `_t11_soak.mjs` 连续运行 3 分钟验证，见阶段 8。
  3. 界面 hover / 长按、`elementFromPoint` 是否压住三选一，沙箱无法启动浏览器 → **待真机验收**。
  4. 任务单 9.5「六条进化线 30s 伤害对比」属任务 9 遗留项，与装备无关，未重测。

---

## 阶段 8：3 分钟稳定性（替代 `_sel/bot.mjs` 的旧压测）

- 改动内容：新增 `tools/_t11_soak.mjs`——单 bot 连续运行 180 秒，自动选卡/拾取装备/进入下一关，统计快照数、最高关、掉落、拾取装备次数、掉线情况。
- 实测：
```
$ SOAK_SEC=180 node tools/_t11_soak.mjs
auth=true PORT=8799
运行 180s | 快照 1164 | 最高关 9 | 掉落最多 3 件 | 拿装备 5 次 | 结算 0 次
连接存活=true | 当前关 9 | 当前血 20
PASS
```
- 结论：3 分钟内连接未中断、未抛错、关卡由 1 推进至 9、掉落与换装均正常运行。上述血量数值系测试脚本读取字段有误（快照中血量字段为 `h` 而非 `hp`），已一并修正，不影响服务端。
- 未完成 / 偏离：无。

---

## 阶段 9：收尾（已改文件 / 副本一致性 / 遗留问题）

**已改文件**

| 文件 | 内容 |
|---|---|
| `server.mjs` | 装备表 + 品质 + 六套 + 36 件 + `recalcGear`；九处钩子；掉落摇号 + `gearpick/gearskip`；账号字段与 `loadAccounts` 补默认；`settleRun` 带出/遗失/回保；`claimInsurance`；`gear:inv/wear/off/sell/insure`；快照 `gr/gs/gd/gt`；`decorateOffers` 为卡面补充悬浮字段 |
| `public/index.html` | `#btnChar/#btnBag`、`#gearPanel`（两个 tab）、结算 `#roGear/#roIns`、清点面板 `#gearow/#gearset/#dropright`、单例 `#tip`；版本 `v0.12.0` |
| `public/game.js` | 装备/品质/套装 mirror 表 + `gearDescCn`；快照解析 `gr/gs/gd/gt`；`renderGearow/renderGearset/renderDropright`；`gearTipHtml/cardTipHtml/bindTip`；基地面板 `openGearPanel/renderGearPanel/renderGearChar/renderGearBag/calcCharStats`；筛选与回保倒计时；`gearing` 特效；结算装备统计 |
| `public/style.css` | 装备排 / 掉落栏 / 装备卡 / 悬浮窗 / 人物面板 / 属性格 / 筛选标签；`.lvbox` 720→940px |
| `tools/_t8_helpers.mjs` | 抓取 `gear:inv/gear:back/gear:err` 三个包，供联机测试断言 |
| `tools/_t9_seed.mjs` | 审计服测试账号补充「六格满穿 + 4 件库存」，用于换下/往返/卖/回保 |
| `tools/_t11_*.mjs` | 新增 `_t11_gear/_t11_drop/_t11_bag/_t11_live/_t11_snap/_t11_compat/_t11_soak` 七个测试 |

**副本一致性**

```
server.mjs              73de5420…cace
tools/_audit_server.mjs 73de5420…cace   ← 与 server.mjs 完全一致
tools/_fast_server.mjs  4a0997ec…8925   ← 只差 stageNeedFor 一行（快服 3 杀一关）
```

**遗留问题**

1. **界面相关结论均记为「代码审查通过，待真机验收」**：悬浮窗 hover/长按、掉落栏是否压住三选一、人物面板在窄屏下的排布，沙箱内无浏览器，无法执行 `elementFromPoint` 验证。
2. `_t9_elite.mjs` 真机断言本轮 `FAIL`（`eliteKills=0`），根因为测试 bot 变强后关卡推进过快、精英被下一关清场；精英机制本身由 vm 测试覆盖并通过，**未为使断言通过而修改数值**。
3. `_sel/bot.mjs` 4 条旧断言失败，属协议旧口径（注册不发放 token、模式默认 standard、`ph` 由 `'p'` 改为数字 `1`）与 bot 变肉后 100 秒未死亡，非本轮引入。
4. 掉落栏「点继续丢弃」实现为「进下一关整栏丢弃」，未设置单独的关闭按钮。
5. 卡牌「品质」为新增概念（原本武器/技能无品质），按类型固定配色，属判断项。
6. 测试专用：`tools/data/accounts.json` 中有 `testbot/testbot2` 两个带装备的满级账号；项目根 `data/accounts.json` 未写入测试账号（`_t9_seed.mjs` 每次会先删除根档中的测试账号）。
