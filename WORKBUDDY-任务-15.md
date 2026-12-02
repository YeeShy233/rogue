# 任务 15：装备加深（词条 / 洗练 / 合成 / 强化）

> 开工前先读 `WORKBUDDY-复用地图.md`。目标版本 **v0.16.0**。报告写 `tools\WORKBUDDY-报告-15.md`。

## 第 0 节 开工前必读

- 先读同目录 `WORKBUDDY-复用地图.md`（行号索引、测试地基、踩过的坑），别整仓重读。
- 不碰 8731 正在跑的进程、`tools\cpolar\`、`tools\public-url.txt`；不提权、不弹窗。
- 每完成一项就往 `tools\WORKBUDDY-报告-15.md` 追加一节，别攒到最后。
- 改含中文的源码只用 edit / write，别用 `Get-Content | Set-Content`（会把 UTF-8 写坏）。
- 每改一次 `server.mjs` 立刻跑 `node tools\_mk_audit.mjs`、`node tools\_mk_fast.mjs`，报告贴 `node tools\_chk_hash.mjs`（`audit same: true` / `fastDiff: 2`）。
- 起服务只用后台作业，测完关掉；改前先备份到 `tools\_bak\task15\`。
- 单阶段 25 分钟没进展就跳过，报告里写清卡在哪。

## 1. 现状（别重写，照这个接）

- 装备实例只有 `{ uid, gid, q }`（`server.mjs:331-334` `newGearUid`；`:383` `u.worn[slot] = { uid, gid, q }`）
- 属性计算在 `recalcGear`（`server.mjs:250-300` 一带）：`for (const slot of GEAR_SLOTS)` 把 `GEAR[gid].mods` × `QUAL_MUL[q]` 累到 `gm`，套装档位再叠；`emptyGm()` 给默认字段
- 展示：`gearItem(g)`（`server.mjs:337`）→ `{uid,gid,q,name,desc,slot,set,...}`；面板推送 `sendGearInv`（`:353`）带 `cores: u.cores`、`cap: BAG_CAP`
- 货币：晶核 `u.cores`；卖装备 `u.cores += QUAL_PRICE[g.q]`（`:402`）；`QUAL_PRICE`/`QUAL_MUL`/`QUAL_CN` 在 `server.mjs:166-170`
- 装备库操作：穿 `gearOn`、脱 `gearOff`（`:386`）、卖（`:396` 一带），消息分发在 `server.mjs:3919` 附近（`t: 'equip'` / `'gear:off'` / `'gear:sell'`）
- 客户端装备面板：`public\game.js` 的 `renderGearPanels`（v0.13.4 合并出来的）、`gear:inv` 处理、`.card`/`.gear` 样式；`#bag` 面板
- 测试地基：`tools\_t8_helpers.mjs`、`tools\_mk_audit.mjs`、`_mk_fast.mjs`、`_chk_hash.mjs`

## 2. 要做什么（四件事，按顺序做，每件自测过再下一件）

### 2.1 装备词条（affix）

- 新表 `AFFIX_POOL`（放在 `GEAR` 表后面）：`{ k, name, min, max, fixed }`，k 用现有 `MOD_NAME` 的键（dmg/atk/spd/cd/crit/cdmg/range/hp/exp/core）＋新增 `leech`（击杀回血）
- 生成时按品质给条数：白 0、绿 1、蓝 1、紫 2、金 2、红 2；存 `g.a = [{ k, v }]`，v 按品质乘 `QUAL_MUL[q]`
- `recalcGear` 的累加循环里把 `g.a` 一起加进 `gm`（固定值 range/hp 走 `Math.round`，其余 `round3`）
- `gearItem` 输出 `affix: [{k,v,cn}]`，`desc` 后面接「词条：暴击 +4.5% · 击杀回血 1%」这种一行
- 掉落 `rollGearDrops`（`server.mjs:447`）生成实例时 roll 词条；**老存档里的装备没有 `g.a`，一律当空数组，别崩**

### 2.2 洗练

- 协议 `{ t: 'gear:reroll', uid }`：重 roll 该件全部词条，费用 `Math.round(QUAL_PRICE[q] * (0.5 + 0.5 * (g.rr || 0)))`，`g.rr` 计数（上限 9 次，到顶再洗价格封顶）
- 校验：在背包里、晶核够、不是白装（白装没词条，直接拒绝）
- 失败走现成的 `{ t: 'meta:err', msg }`；成功只回一份最新 `gear:inv`（客户端 `public\game.js:246` 收到就重绘），**没有 toast 通道，别新造**

### 2.3 合成

- 协议 `{ t: 'gear:fuse', uids: [...] }`：3 件 **同品质、同部位** 的装备 → 1 件随机同部位、品质升一级的新装备（红不可合）
- 新装备 `src: 'fuse'`，词条重新 roll；消耗的三件从背包移除；产出直接进背包
- 校验：数量正好 3、都在背包、部位相同、品质相同、品质 < red、背包没满

### 2.4 强化

- 每件装备 `g.lv`（0~5），属性倍率 `1 + 0.05 * g.lv`（在 `recalcGear` 里乘到 `mods` 与词条上）
- 协议 `{ t: 'gear:up', uid }`：费用 `10 * (g.lv + 1)` 晶核，`g.lv` 到 5 拒绝
- `gearItem` 输出 `lv` 与名字后缀「+N」

## 3. 客户端

- 背包卡片加三个按钮：「洗练」「强化」「合成」（合成需要勾选 3 件，或在详情面板里"选择合成材料"）
- 卡片右上角显示 `+N`；词条那行用暗色小字
- 全部复用现有 `.card`/`.btn` 样式与 `renderGearPanels` 的刷新链路；**别新开面板**

## 4. 测试（必须新写）

- `tools\_t15_gear.mjs`（离线 vm，抓 `recalcGear`/`gearItem`/`AFFIX_POOL`）：
  - 词条条数按品质对得上；`g.a` 为 undefined 时属性与 v0.14.2 完全一致（老存档兼容）
  - 洗练价格公式递增、9 次封顶；白装拒绝
  - 合成：3 件同部位同品质成功、不同部位/品质失败、红装拒绝、背包满拒绝
  - 强化：0→5 属性 ×1.25、晶核不够拒绝、+5 再点拒绝
- `tools\_t15_gear_live.mjs`（8799 真机）：穿脱不受影响、洗练后 `gear:inv` 里词条变了且晶核扣了、合成后三件没了产出一件、强化后属性跟着涨
- 回归必跑：`_t12_*`、`_t9_evolve/cards/hazard`、`_t8_unit/smoke/reroll`、`_t13_hordemap`、`_t10_evolve`、`_t14_offers`、`_t15_stacks/_t15_live_info`

## 5. 验收

1. `node --check` 干净；`_mk_audit`/`_mk_fast`/`_chk_hash` → same true / fastDiff 2
2. 老账号（`data\accounts.json` 里的现实数据）能正常登录、穿装备、开一局，属性与改动前一致（没有词条/强化时）
3. 8799 上把四件事都点一遍，录像/截图不必，报告里写清每一步的数值
4. 报告写清改动行号和"只做代码审查"的部分

## 6. 别动

- 8731 进程、`data\accounts.json` 的真实存档内容、`GEAR`/`SETS` 的现有数值（只加 `AFFIX_POOL`，不改老表）
- 别改背包上限 `BAG_CAP = 60`、回保时长 `INS_DELAY`
