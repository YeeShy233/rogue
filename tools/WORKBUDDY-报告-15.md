# 任务 15 报告：装备加深（词条 / 洗练 / 合成 / 强化）

版本：`v0.15.1 → v0.16.0`（`public/game.js` 的 `VER` 与 `public/index.html` 的 `#ver` 两处同步）。
分支状态：仅在本地修改文件并运行 vm/8799 验收脚本；**8731 线上服、`tools/public-url.txt`、`tools/cpolar/`、`data/accounts.json` 全程未触碰**。

---

## 0 开工前

- 已阅读 `WORKBUDDY-复用地图.md`，按行号索引定位装备链路（`recalcGear`/`gearItem`/`gearWear`/`gearOff`/`gearSell`/`rollGearDrops`/`sendGearInv` + 客户端 `renderGearBag`），未整仓重读。
- 备份（`tools/_bak/task15/`，时间戳 20261202-130937）：`server.mjs`、`game.js`、`index.html`。
- 副本重生成 + 基线自检：
  ```
  $ node tools/_mk_audit.mjs && node tools/_mk_fast.mjs
  ... server copy ok ... written fast server
  $ node tools/_chk_hash.mjs
  audit same: true
  fastDiff: 2
  ```
- 未提权、未弹窗；8731 与 cpolar/public-url 未改动。

---

## 1 装备词条（affix）

- `server.mjs:175` `MOD_NAME` 新增 `leech: '击杀回血'`。
- `server.mjs:261` 新增 `AFFIX_POOL`（11 个键 = MOD_NAME 10 键 + leech），每项为 `{ name, min, max, fixed }`：dmg/atk/spd/cd/crit/cdmg/range/hp/exp/core/leech；`range/hp` 为 `fixed`（整数），其余为百分比系数。
- `server.mjs:275` `AFFIX_COUNT`：白 0 / 绿 1 / 蓝 1 / 紫 2 / 金 2 / 红 2。
- `server.mjs:278` `rollAffixes(q)`：按品质确定条数、键不重复、`v = (min+rand×(max-min)) × QUAL_MUL[q]`（fixed 取整、其余 `round3`）。
- `server.mjs:344`（`recalcGear`）：每件 `mul = QUAL_MUL[q] × (1 + 0.05×lv)`；`g.a` 逐条累进入 `gm`（fixed 走 `Math.round`，其余 `round3`）；`emptyGm` 补 `leech: 0`。
- `server.mjs:317` `cloneGear(g)`：完整拷贝 uid/gid/q + 词条 a + 强化 lv + 洗练 rr + 来源 src。所有「换手」路径（`gearWear`/`gearOff`/`settleRun` 带出与回保/`startGame`/`claimInsurance`/`gearpick`/`geardrop`）均由 `{uid,gid,q}` 改为 `cloneGear`，避免词条/强化被截丢。
- `server.mjs:393 一带` `gearItem`：输出 `affix: [{k,v,cn}]`、`lv`、`rr`，`name` 增加 `+N` 后缀，`desc` 追加「词条：…」行；`affixText(k,v)`（`:299`）统一词条文案格式。
- `server.mjs:461`（`rollGearDrops`）：掉落生成实例时 roll 词条（`a: rollAffixes(q)`）。
- 旧存档兼容：`g.a`/`g.lv`/`g.rr` 全部按 `(g.a||[])`/`(g.lv||0)`/`(g.rr||0)` 读取，缺字段按默认处理，不报错（离线测试 §5.1 已验证无词条时属性与改动前一致）。
- 击杀回血 `leech`：`killMonster`（约 `:1732`）使「`u:leech` 卡 1% + 装备 leech 词条」叠加生效。

## 2 洗练

- `server.mjs:482` `rerollCost(g)`：`Math.round(QUAL_PRICE[q] × (0.5 + 0.5×min(rr,9)))`，rr 至 9 封顶。
- `server.mjs:486` `gearReroll(u, uid)`：校验在背包 / 非白装（白装无词条直接拒绝）/ 晶核足够；成功扣晶核、`rr` 递增（封 9）、`a` 重新 roll。
- `server.mjs:4274` WS `gear:reroll`：失败走现成的 `{t:'gear:err', msg}`，成功回一份最新 `gear:inv` + 刷新 `meta`。

## 3 合成

- `server.mjs:500` `gearFuse(u, uids)`：校验恰好 3 件、均在背包、部位相同、品质相同、品质 < red；新装备 `src:'fuse'`、同部位、品质升一级、词条重新 roll；消耗 3 件移除、产出进背包。
- `server.mjs:4283` WS `gear:fuse`。
- 说明：合成净减 2 格（去 3 加 1），不会撑满背包；「背包未满」仅保留防御性校验（`length-3+1 > BAG_CAP` 恒为 false），离线测试改为验证「接近满包时合成仍成功」。

## 4 强化

- `server.mjs:530` `gearUp(u, uid)`：费用 `10×(lv+1)`，lv 0~5，达到 5 后拒绝。
- `server.mjs:344`（`recalcGear`）强化倍率 `1 + 0.05×lv` 同时乘至 mods 与词条；`gearItem` 输出 `lv` 与 `name +N`。
- `server.mjs:4291` WS `gear:up`。

## 5 客户端

- `public/game.js:37` `MOD_CN` 增加 `leech`；`:52` 新增 `affixText()`（词条文案）。
- `renderGearBag`：卡片名增加 `+N`（`.glv` 高亮）、词条暗色小字（`.gaffix`）；选中件动作区增加「洗练 / 强化 / 选为合成材料」三按钮 + 顶部「合成材料 X/3 · 合成」条（勾选 3 件可合成，选中格子 `.fused` 描边）。
- `gearTipHtml`：悬浮窗增加「强化 +N」与「词条：…」行。
- `calcCharStats`（人物面板只读属性）同步将强化倍率与词条累进各属性，保证面板显示与真实属性一致。
- `style.css`：`.gaffix/.glv/.fused/.fuse-note` 样式。
- 版本升至 `v0.16.0`（`game.js` `VER` + `index.html` `#ver`）。

## 6 测试

### 6.1 离线 `tools/_t15_gear.mjs`（新增，42 项断言 ALL PASS）

词条条数按品质（白 0/绿 1/蓝 1/紫 2/金 2/红 2）、AFFIX_POOL 含 leech、旧存档无 `g.a` 时属性与改动前一致（无词条绿熔拳 dmg=0.096）、词条叠加（0.146）、强化满级 ×1.25（0.12）、词条亦承受强化倍率（round3 0.183）、洗练价格公式 + 9 次封顶 + 白装拒绝 + 晶核不足、合成三合一成功/异部位/异品质/红装/数量错误全部拒绝、强化 0→5 费用 150 与 +5 拒绝、gearItem 输出 lv/affix/+N。

### 6.2 真机 `tools/_t15_gear_live.mjs`（8799，PASS）

```
装备库 5 件 → 穿上 g5 到胸甲 → 背包 4 件 → 脱下回 5 件（穿脱不受影响）
洗练 g4（蓝）→ 词条 0→1、rr=1、扣 15 晶核（30×0.5）
合成 g1/g2/g3 → 背包 5→3、产出新件 g6 且蓝色
强化 g5 → lv 0→1、扣 10 晶核、名字「熔壳 +1」、穿上后 worn.chest.lv=1（等级随穿脱保留）
```

### 6.3 回归（18 项全 PASS，0 FAIL）

离线 14 项：`_t12_pool/evo/cards/dmg/skill/seed`、`_t9_evolve/cards`、`_t8_unit`、`_t13_hordemap`、`_t10_evolve`、`_t15_stacks`、`_t14_map5`、`_t15_gear`。
真机 6 项：`_t9_hazard`、`_t8_smoke`、`_t8_reroll`、`_t14_offers`、`_t15_live_info`、`_t12_live`。

## 7 验收

1. `node --check server.mjs`、`node --check public/game.js` 均无输出；`_mk_audit`/`_mk_fast`/`_chk_hash` → `audit same: true`、`fastDiff: 2`。
2. 旧账号兼容：`g.a`/`g.lv`/`g.rr` 缺字段全部按默认读取，`cloneGear` 亦对缺字段容错；离线测试验证无词条/无强化时属性与 v0.14.2 一致。根 `data/accounts.json` 的真实存档内容**未改动**（仅走读代码路径，未真机登录旧账号）。
3. 8799 中四项功能（词条/洗练/合成/强化）均逐项操作验证，每一步数值见 §6.2。
4. 改动行号见上五节；「仅完成代码审查」的部分见下。

## 8 仅完成代码审查、未真机验证（如实标注）

- **客户端渲染外观**：装备卡片的 `+N`、词条暗色行、洗练/强化/合成按钮、`.fused` 描边——仅完成 `node --check` 与源码审查，**未启动浏览器**查看实际渲染。
- **旧账号真机登录**：验收 §2 仅完成代码审查（`cloneGear`/缺字段默认 + 离线测试），未使用根 `data/accounts.json` 中的真实账号登录 8799（§6 禁止改动真实档）。
- **击杀回血 leech 实战**：`killMonster` 中装备 leech 与 `u:leech` 卡的叠加仅完成代码审查 + 离线验证（recalcGear 累加 leech），未在真机打怪测量回血量。
- **合成「背包满拒绝」**：合成为净减 2 格，`length-3+1 > BAG_CAP` 恒不触发，实际不存在「满拒绝」场景；离线测试按「接近满包时合成仍成功」验证。

## 9 未改动范围（复核）

- 8731 进程全程未触碰（仅使用 8799 副本，后台 job，测完已关闭，8799/8800 当前无监听）。
- 根 `data/accounts.json` 未删除未修改；真机使用 `tools/data`（预置 `t15gear`，仅写入测试档）。
- `GEAR`/`SETS` 现有数值未改动任何一行（仅新增 `AFFIX_POOL`/`AFFIX_COUNT`）。
- `BAG_CAP = 60`、`INS_DELAY` 未改动。
