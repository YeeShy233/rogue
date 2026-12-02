# 任务 15：装备加深（词条 / 洗练 / 合成 / 强化）

> 开工前须先读 `WORKBUDDY-复用地图.md`。目标版本 **v0.16.0**。报告写入 `tools\WORKBUDDY-报告-15.md`。

## 第 0 节 开工前必读

- 先读同目录 `WORKBUDDY-复用地图.md`（行号索引、测试基础、既有问题），不得整仓重读。
- 不得改动 8731 正在运行的进程、`tools\cpolar\`、`tools\public-url.txt`；不得提权、不得弹窗。
- 每完成一项即向 `tools\WORKBUDDY-报告-15.md` 追加一节，不得留到最后统一补写。
- 修改含中文的源码仅使用 edit / write，不得使用 `Get-Content | Set-Content`（会将 UTF-8 写坏）。
- 每修改一次 `server.mjs` 立即执行 `node tools\_mk_audit.mjs`、`node tools\_mk_fast.mjs`，报告附 `node tools\_chk_hash.mjs` 输出（`audit same: true` / `fastDiff: 2`）。
- 启动服务仅使用后台作业，测试结束后关闭；修改前先备份至 `tools\_bak\task15\`。
- 单阶段 25 分钟无进展即跳过，并在报告中写明阻塞位置。

## 1. 现状（不得重写，按此接入）

- 装备实例仅含 `{ uid, gid, q }`（`server.mjs:331-334` `newGearUid`；`:383` `u.worn[slot] = { uid, gid, q }`）
- 属性计算位于 `recalcGear`（`server.mjs:250-300` 一带）：`for (const slot of GEAR_SLOTS)` 将 `GEAR[gid].mods` × `QUAL_MUL[q]` 累加到 `gm`，套装档位再叠加；`emptyGm()` 提供默认字段
- 展示：`gearItem(g)`（`server.mjs:337`）→ `{uid,gid,q,name,desc,slot,set,...}`；面板推送 `sendGearInv`（`:353`）携带 `cores: u.cores`、`cap: BAG_CAP`
- 货币：晶核 `u.cores`；出售装备 `u.cores += QUAL_PRICE[g.q]`（`:402`）；`QUAL_PRICE`/`QUAL_MUL`/`QUAL_CN` 位于 `server.mjs:166-170`
- 装备库操作：穿 `gearOn`、脱 `gearOff`（`:386`）、卖（`:396` 一带），消息分发位于 `server.mjs:3919` 附近（`t: 'equip'` / `'gear:off'` / `'gear:sell'`）
- 客户端装备面板：`public\game.js` 的 `renderGearPanels`（v0.13.4 合并而成）、`gear:inv` 处理、`.card`/`.gear` 样式；`#bag` 面板
- 测试基础：`tools\_t8_helpers.mjs`、`tools\_mk_audit.mjs`、`_mk_fast.mjs`、`_chk_hash.mjs`

## 2. 任务内容（四项，按顺序完成，每项自测通过后再进行下一项）

### 2.1 装备词条（affix）

- 新表 `AFFIX_POOL`（置于 `GEAR` 表之后）：`{ k, name, min, max, fixed }`，k 使用现有 `MOD_NAME` 的键（dmg/atk/spd/cd/crit/cdmg/range/hp/exp/core）＋新增 `leech`（击杀回血）
- 生成时按品质确定条数：白 0、绿 1、蓝 1、紫 2、金 2、红 2；存储为 `g.a = [{ k, v }]`，v 按品质乘 `QUAL_MUL[q]`
- `recalcGear` 的累加循环中将 `g.a` 一并加入 `gm`（固定值 range/hp 使用 `Math.round`，其余 `round3`）
- `gearItem` 输出 `affix: [{k,v,cn}]`，`desc` 之后接一行形如「词条：暴击 +4.5% · 击杀回血 1%」
- 掉落 `rollGearDrops`（`server.mjs:447`）生成实例时 roll 词条；**老存档中的装备无 `g.a`，一律按空数组处理，不得报错**

### 2.2 洗练

- 协议 `{ t: 'gear:reroll', uid }`：重 roll 该件全部词条，费用 `Math.round(QUAL_PRICE[q] * (0.5 + 0.5 * (g.rr || 0)))`，以 `g.rr` 计数（上限 9 次，达到上限后价格封顶）
- 校验：在背包内、晶核充足、非白装（白装无词条，直接拒绝）
- 失败使用现有 `{ t: 'meta:err', msg }`；成功仅回一份最新 `gear:inv`（客户端 `public\game.js:246` 收到后重绘），**无 toast 通道，不得另行新建**

### 2.3 合成

- 协议 `{ t: 'gear:fuse', uids: [...] }`：3 件 **同品质、同部位** 的装备 → 1 件随机同部位、品质升一级的新装备（红装不可合成）
- 新装备 `src: 'fuse'`，词条重新 roll；消耗的三件从背包移除；产出直接进入背包
- 校验：数量恰为 3、均在背包、部位相同、品质相同、品质 < red、背包未满

### 2.4 强化

- 每件装备 `g.lv`（0~5），属性倍率 `1 + 0.05 * g.lv`（在 `recalcGear` 中乘到 `mods` 与词条上）
- 协议 `{ t: 'gear:up', uid }`：费用 `10 * (g.lv + 1)` 晶核，`g.lv` 达到 5 时拒绝
- `gearItem` 输出 `lv` 与名字后缀「+N」

## 3. 客户端

- 背包卡片增加三个按钮：「洗练」「强化」「合成」（合成需勾选 3 件，或在详情面板中「选择合成材料」）
- 卡片右上角显示 `+N`；词条行使用暗色小字
- 全部复用现有 `.card`/`.btn` 样式与 `renderGearPanels` 的刷新链路；**不得新开面板**

## 4. 测试（须新编写）

- `tools\_t15_gear.mjs`（离线 vm，抓取 `recalcGear`/`gearItem`/`AFFIX_POOL`）：
  - 词条条数与品质一致；`g.a` 为 undefined 时属性与 v0.14.2 完全一致（老存档兼容）
  - 洗练价格公式递增、9 次封顶；白装拒绝
  - 合成：3 件同部位同品质成功、不同部位/品质失败、红装拒绝、背包满拒绝
  - 强化：0→5 属性 ×1.25、晶核不足拒绝、+5 再次点击拒绝
- `tools\_t15_gear_live.mjs`（8799 真机）：穿脱不受影响、洗练后 `gear:inv` 中词条变化且晶核扣除、合成后三件消失并产出一件、强化后属性相应提升
- 回归必跑：`_t12_*`、`_t9_evolve/cards/hazard`、`_t8_unit/smoke/reroll`、`_t13_hordemap`、`_t10_evolve`、`_t14_offers`、`_t15_stacks/_t15_live_info`

## 5. 验收

1. `node --check` 无输出；`_mk_audit`/`_mk_fast`/`_chk_hash` → same true / fastDiff 2
2. 老账号（`data\accounts.json` 中的真实数据）可正常登录、穿戴装备、开始一局，属性与改动前一致（无词条 / 强化时）
3. 8799 上将四项功能各操作一遍，无需录像 / 截图，报告中写明每一步的数值
4. 报告写明改动行号与「仅做代码审查」的部分

## 6. 禁改项

- 8731 进程、`data\accounts.json` 的真实存档内容、`GEAR`/`SETS` 的现有数值（仅新增 `AFFIX_POOL`，不得改动老表）
- 不得改动背包上限 `BAG_CAP = 60`、回保时长 `INS_DELAY`
