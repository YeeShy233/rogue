# WORKBUDDY · 任务 11：装备与套装

概述：在武器 / 技能之外增加一层「装备」——六个部位各穿一件，同套装凑齐件数触发加成；共六档品质，局内掉落、结算带出，基地内可查看、更换、出售。武器与技能本轮完全不动，任务 10 的六条进化线保持原状。

目标版本：`v0.12.0`。项目目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。

---

## 第 0 节 无人值守规则（先读本段）

1. **不得触动正在运行的服务**：8731 的进程、`tools\cpolar\`、`tools\public-url.txt` 一律不动，不得停止或重启。
2. **不得提权、不得弹窗**；需要管理员权限的操作直接跳过，并在报告中写明「需要提权，跳过」。
3. **每完成一项即向 `tools\WORKBUDDY-报告-11.md` 追加一节**，不得积压至最后统一写入。
4. **修改含中文的源码仅使用 edit / write**，绝对不得使用 `Get-Content | Set-Content`（PowerShell 5.1 为 GB2312，会将 UTF-8 写坏）。
5. **每修改一次 `server.mjs` 立即运行 `node tools\_mk_audit.mjs` 与 `node tools\_mk_fast.mjs`**，并在报告中附上三份哈希。
6. **启动服务仅使用后台作业**（`$env:PORT='8799'; node server.mjs`），禁止以 `Start-Process` 启动常驻进程。
7. **修改前先备份**：`Copy-Item server.mjs tools\_bak\task11\server.mjs.<时间戳>`，`public\game.js`、`public\index.html`、`public\style.css` 同理。
8. **单个阶段 25 分钟无进展即跳过**，并在报告中写明阻塞位置。

---

## 1 目标

1. 新增六个装备位：**头 / 胸甲 / 鞋子 / 项链 / 手套 / 圣遗物**
2. 六套套装，同套凑 **2 件 / 4 件 / 6 件** 各触发一档效果
3. 装备**随机掉落**：清关时按概率掉落 0~3 件，显示在清点面板下半部分，玩家从中挑一件穿上（亦可跳过）；三选一仍为必选，两者互不占位
4. 装备属性分两类：单件固定加成 + 套装乘算加成
5. 装备分**白 / 绿 / 蓝 / 紫 / 金 / 红**六档品质，品质决定属性倍率与售价
6. 局内穿着的装备：**通关带出至账号，失败全部丢失**；开局前可勾选任意件回保（不设上限），失败后 30 分钟自动返还
7. 基地新增「装备库」「人物」两个面板：人物面板查看身上六件、可卸下、可勾选回保；装备库可穿戴、可**出售换取晶核**
8. 卡牌与装备均带悬浮窗，鼠标停留（或手机长按）显示完整说明
9. **武器、技能、进化线、Boss、场地、救援：本轮均不改动**

---

## 2 数据结构

```js
/* 六个部位 */
const GEAR_SLOTS = ['head', 'chest', 'boots', 'neck', 'gloves', 'relic'];
const SLOT_NAMES = { head: '头', chest: '胸甲', boots: '鞋子', neck: '项链', gloves: '手套', relic: '圣遗物' };

/* 装备定义：id / 部位 / 套装 / 名字 / 单件属性 / 说明 */
const GEAR = {
  g_head_frost: { slot: 'head', set: 'frost', name: '霜语兜帽', mods: { range: 30 }, desc: '射程 +30' },
  ...
};

/* 六套 */
const SETS = {
  lava:  { name: '熔岩之誓', color: '#ff7a3d', tiers: [{ n: 2, desc: '伤害 +8%',   eff: { dmg: 0.08 } },
                                                     { n: 4, desc: '灼烧伤害 ×1.25', eff: { burn: 0.25 } },
                                                     { n: 6, desc: '暴击率 +15%',  eff: { crit: 0.15 } }] },
  ...
};

/* 玩家身上 */
p.gear = { head: null, chest: null, boots: null, neck: null, gloves: null, relic: null };  // 每格存装备 id
p.gm = { dmg: 0, atk: 0, spd: 0, cd: 0, crit: 0, cdmg: 0, range: 0, hp: 0, exp: 0, core: 0, burn: 0 };  // 汇总出来的乘算系数
p.gd = [];   // 本关掉落的装备实例（{uid,gid,q}）列表，清关时生成，选完/跳过清空
p.gearTaken = false;  // 本关是否已选过装备

/* 品质六档 */
const QUAL = ['white', 'green', 'blue', 'purple', 'gold', 'red'];
const QUAL_CN = { white: '白', green: '绿', blue: '蓝', purple: '紫', gold: '金', red: '红' };
const QUAL_COLOR = { white: '#cfd4e0', green: '#5fdc7a', blue: '#4fa8ff', purple: '#b46bff', gold: '#ffcf4d', red: '#ff5a5a' };
const QUAL_MUL = { white: 1, green: 1.2, blue: 1.45, purple: 1.75, gold: 2.15, red: 2.6 };   // 属性倍率
const QUAL_PRICE = { white: 5, green: 12, blue: 30, purple: 80, gold: 200, red: 500 };         // 出售晶核

/* 装备实例：同一个 gid 可能有多件不同品质，必须带唯一 uid */
// { uid: 'g17', gid: 'g_head_lava', q: 'blue' }
```

- `p.gear` 每格仅可放置一件；**同部位穿入新装备时直接替换**（旧件消失，不退还、不折价）
- `recalcGear(p)` 在每次装备变动后重算：先将 `p.gm` 清零，遍历六格累加单件属性，再按套装件数套用档位效果
- 快照新增 `gr`（六格 `{uid,gid,q}` 或 null）与 `gs`（套装件数，形如 `{ lava: 2, frost: 1 }`）

---

## 3 属性钩子（仅修改以下位置，不得扩散）

| 汇总字段 | 生效位置 |
|---|---|
| `gm.dmg` | `rollDmg()` 的最终乘算中再乘 `(1 + p.gm.dmg)` |
| `gm.atk` | 近战/武器冷却——定位现有攻速生效点，冷却时间除以 `(1 + p.gm.atk)` |
| `gm.spd` | 玩家移动速度乘以 `(1 + p.gm.spd)` |
| `gm.cd` | `castSkill()` 中 `p.skCd[id] = def.cd * (1 - p.gm.cd)` |
| `gm.crit` | 装备变动时直接加进 `p.crit`，替换时先减再算（`p.crit` 原本即为累加字段，属例外） |
| `gm.cdmg` | 装备变动时直接加进 `p.cdmg`（暴击伤害倍率），替换时先减再算，与 `u:cdmg` 使用同一字段 |
| `gm.range` | 直接加到 `p.range`，处理方式同上 |
| `gm.hp` | 直接加到 `p.maxHp` 与 `p.hp`（上限部分），替换时回退 |
| `gm.exp` | 清点兑经验处 `p.exp += orb.v * (1 + gm.exp)` |
| `gm.core` | 结算晶核处乘 `(1 + gm.core)` |
| `gm.burn` | 喷火/火圈等持续伤害乘 `(1 + gm.burn)` |

- 每处钩子均须加注释说明「装备加成」，便于后续排查
- 除 `crit / cdmg / range / hp` 这类原本即为累加的字段外，**其余一律通过 `p.gm` 乘算**，不得直接修改基础值

---

## 4 六套套装

件数跨部位统计，单个套装最多 6 件（六个部位各一件）。数值先按下表实现，实测后再在报告中说明是否需要调整。

| id | 名字 | 2 件 | 4 件 | 6 件 |
|---|---|---|---|---|
| `lava` | 熔岩之誓 | 伤害 +8% | 灼烧/火圈伤害 ×1.25 | 暴击率 +15% |
| `frost` | 霜语行者 | 减速时长 +20% | 被减速的怪受伤 +10% | 冰冻效果 +1s |
| `wild` | 荒野猎手 | 移速 +8% | 攻速 +12% | 射程 +15% |
| `void` | 虚空低语 | 技能冷却 -10% | 技能伤害 +20% | 每 20 秒随机刷一次三选一（每关最多 1 次） |
| `bone` | 亡者遗骨 | 最大生命 +12% | 受击回血 2%/次（0.5s 冷却） | 清关复活回血比例 +20 个百分点 |
| `royal` | 王庭圣物 | 经验 +15% | 晶核 +15% | 清点多一次刷新 |

- `void` 的 6 件效果须防止过度触发：每关最多触发一次，以 `p.voidGiftT` 计时
- `frost` 的 4 件效果：怪 `slowT > 0` 时受伤乘 1.10，在 `damageMonster` 入口实现
- `bone` 的 4 件效果：在 `hurtPlayer` 中回血，0.5s 冷却，不得每帧回血
- `bone` 的 6 件效果：仅影响清关复活（`reviveDeadPlayers` 中的 `pct`），不影响拉人复活的 50%

---

## 5 装备清单（36 件：六部位 × 六套各一件）

每件给出一项固定属性，**表中按白装数值书写**，实际生效 = `Math.round(白值 × QUAL_MUL[q])`，数值控制在「白装一件 ≈ 一张同类被动卡」的量级。部位决定属性倾向：

| 部位 | 属性倾向 |
|---|---|
| 头 | 射程 / 暴击 |
| 胸甲 | 最大生命 / 受击减伤 |
| 鞋子 | 移速 / 攻速 |
| 项链 | 技能冷却 / 技能伤害 |
| 手套 | 伤害 / 暴击伤害 |
| 圣遗物 | 经验 / 晶核 / 特殊 |

- 36 件的命名须具备成套感：熔岩系（炎冠、熔壳……）、霜语系、荒野系、虚空系、亡者系、王庭系
- **不得为每件单独编写效果分支**——全部仅使用 `mods` 中的字段（`dmg/atk/spd/cd/crit/cdmg/range/hp/exp/core`），能落到第 3 节钩子中的才写入，无法落入的不写

---

## 6 装备掉落（不走卡池）

装备不进入三选一，清关时单独进行一次判定：

```js
const GEAR_DROP = [0, 1, 2, 3];   // 可能掉 0~3 件

function rollGearDrops(p) {
  // 1. 先定件数
  const st = p.stage;
  const shift = st >= 21 ? 2 : st >= 11 ? 1 : 0;   // 后期稍微多掉
  const r = Math.random();
  let n = r < [0.45, 0.35, 0.30][shift] ? 0
        : r < [0.85, 0.75, 0.68][shift] ? 1
        : r < [0.98, 0.94, 0.92][shift] ? 2 : 3;
  if (stageIsBoss(st)) n += 1;      // Boss 关多掉一件
  n = Math.min(3, n);
  // 2. 再逐件抽，同 id 不重复、同部位已有则权重减半
  const pool = gearPool(p);
  for (let i = 0; i < n; i++) {
    const gid = weightedPick(pool, (g) => p.gear[GEAR[g].slot] ? 0.5 : 1);
    if (!gid) break;
    p.gd.push({ uid: newGearUid(), gid, q: rollQual(st) });
    pool.splice(pool.indexOf(gid), 1);
  }
  p.gearTaken = false;
}
```

品质按关卡判定（`rollQual(st)`，权重百分比）：

| 关 | 白 | 绿 | 蓝 | 紫 | 金 | 红 |
|---|---|---|---|---|---|---|
| 1–5 | 70 | 25 | 5 | 0 | 0 | 0 |
| 6–10 | 50 | 30 | 15 | 5 | 0 | 0 |
| 11–20 | 30 | 32 | 25 | 10 | 3 | 0 |
| 21–30 | 15 | 25 | 30 | 20 | 8 | 2 |
| 31–40 | 8 | 18 | 28 | 26 | 15 | 5 |

- **掉 0 件属正常结果**，此时右侧掉落栏整块不出现
- 件数概率（无修正）：0 件 45% / 1 件 40% / 2 件 13% / 3 件 2%；第 11 关起 35/40/19/6，第 21 关起 30/38/24/8
- Boss 关 `+1` 件后再封顶 3
- 多人各自判定（按各自 `p.stage`），互不影响
- 掉落栏为**可往返的池子**：`p.gd` 中是当前栏内的全部装备（本关掉落 + 换下的），点「换上」为**交换**，非消耗
  - `gearpick`：客户端发送 `{ t:'gearpick', uid }`，服务端校验 `p.gd.some(g => g.uid === uid)` → 定位该件对应槽位 → 将槽内旧件（若有）换出、新件占位 → 校验通过后 `recalcGear(p)` 并广播 `effects.push({ k:'gear', slot, gid, q })`
  - 换下且**未投保**的旧件**留在 `p.gd` 中**（不销毁），玩家可再次换回；**已投保的旧件不进入 `p.gd`**，进入 `p.loose`（见第 9 节）
  - 点「继续」关闭面板 → `p.gearTaken = true`；结算时 `p.gd` 中未穿在身上的整栏丢弃
- `gearskip`：仅关闭面板，不修改装备，`p.gd` 中的物品同样丢弃
- 清关进入下一关时重置 `p.gd = []`、`p.gearTaken = false`
- 快照：`gd` 仅发送给本人（`[{uid,gid,q,src}]`，`src` 为 `'drop'` 或 `'swap'`，仅用于客户端标注小字），`gr` 发送 `[{uid,gid,q}]`，`gs` 照常；`gt` 下发 `p.gearTaken ? 1 : 0`
- `newGearUid()`：账号级自增，**必须先 `saveAccounts()` 再使用**，格式 `'g' + n`；同一 uid 全局唯一，写入存档

---

## 7 客户端

1. 清点面板：在武器槽与技能槽之间增加一横排「装备」六格（头/胸/鞋/项链/手套/圣遗物），空格绘制虚线 + 部位名；穿上后绘制装备图标 + 套装色边框
2. 套装进度：装备排下方一行小字，按件数排序，如「熔岩 3/6 · 霜语 2/6」，凑满 2/4/6 件时该段高亮
3. 面板**右侧**新增掉落栏 `#dropright`（竖向一列，宽约 180px）：标题「本关掉落 N 件」，下方竖排掉落卡；窄屏（<720px）时移至面板底部横排，不得遮挡三选一
4. 掉落栏内的物品为**可往返的战利品池**：点选一张 → 点「换上」→ 该槽旧件**进入掉落栏，不销毁**；再点旧件即可换回，可反复交换
   - `p.gd`（本关掉落）与换下的旧件共用该栏，客户端仅维护展示顺序
   - 点「继续」关闭面板时，栏内未穿在身上的物品全部丢弃（投保件除外，见第 9 节 `p.loose`）
   - 栏内卡片带小标「掉落」/「换下」/「已投保」，便于区分
5. 掉落卡样式：沿用现有卡面骨架，**边框使用品质色**（白/绿/蓝/紫/金/红），左上角套装色小圆点、右上角「部位 · 品质」，名字下方一行写实际数值；若该部位已穿装备，卡底增加一行灰字「替换：<旧装备名>（<品质>）」
6. **悬浮窗**：卡牌与装备均须具备
   - 单例 `#tip`（`position:fixed`、`pointer-events:none`、`z-index` 高于面板），全站仅此一个
   - 卡牌内容：名字 / 类型（武器·技能·被动）/ 品质 / 完整效果文案 / 当前级 → 下一级变化（存在下一级时才写）
   - 装备内容：名字 / 品质 / 部位 / 套装 / 各项加成（固定数值）/ 该套装当前件数与已生效档位 / 换下是否投保
   - 触发：桌面端 `mouseenter` 显示、`mouseleave` 隐藏、`mousemove` 跟随（偏离指针 14px）；触屏 `touchstart` 长按 350ms 显示、抬手或点其他位置隐藏
   - 贴近视口边缘时自动翻至另一侧，距边 12px 收住；宽度上限 260px，文字 `white-space:pre-wrap`
   - **不得使用 `title` 属性**（样式不可控、移动端不弹出）
7. 局内 HUD 不新增面板，**不得增加第七个 HUD 元素**
8. 装备变化时播放一次 `k:'gear'` 特效（脚下生成一圈套装色光环）

- 所有新增 id 须先在 `public\index.html` 中定义，修改后运行 `node tools\_idcheck.mjs`

---

## 8 兼容与不变量

- `WEAPON`、`EVOLVE`、`SKILLS`、`STAT_CARDS`、`HIGH_CARDS`：任一数值均不得改动
- 任务 9/10 的精英怪、Boss 分档、场地、拉人复活、进化线：一行不碰
- 武器槽 4 / 技能槽 6 / 刷新 2 次：不动
- 装备仅增加乘算与少数累加字段，**不得新增第七个槽位、不得修改三选一的张数与刷新次数**
- 装备掉落为独立的额外机会，**不从三选一中扣牌**，也不占武器槽 / 技能槽
- 快照字段名：新增 `gr` / `gs`，其余不得改名

---

## 9 局外：带出与存档

- 账号新增字段（在 `server.mjs` 的注册块 `accounts.users[user] = {...}` 中补充，旧账号读档时在 `loadAccounts()` 后补齐默认值，不得报错）：
  ```js
  bag: [],          // 装备库：[{uid,gid,q}]，上限 BAG_CAP = 60
  worn: {},         // 人物身上：{ head: {uid,gid,q} | null, ... }
  gearSeq: 0,       // uid 自增号
  insured: [],      // 开局前勾选回保的 uid，**数量不限**（详见第 15 节）
  claims: [],       // 待返还：[{uid,gid,q,readyAt}]，到点才回库
  ```
- **通关**：`settleRun(true)` 中将 `p.gear` 六格写入 `u.worn`，本局新穿上且原本不在库中的追加进 `u.bag`（按 uid 去重）；清空 `u.insured`
- **失败**（含主动退出、掉线判死）：`p.gear` 六格**全部作废**，`u.worn` 清空；其中勾选回保的 uid 转入 `u.claims`，其余彻底消失
  - 库内物品不受影响，失败时保持安全
- **局内被换下的装备**分两种处理，在 `gearpick` 换下时刻判定：
  - **未投保的**：进入 `p.gd`（右侧掉落栏），本关内可再次换回；关面板前仍留在栏内的即丢失——不进入 `bag`、`worn`、`claims`
  - **开局投保的**（`old.uid ∈ u.insured`）：保险跟随装备、不跟随槽位，**不进入掉落栏**，转入 `p.loose = [{uid,gid,q}]`
    - 通关结算：`p.loose` 中的物品回到 `u.bag`（未丢失，保险不触发；库满则提示无法带出）
    - 失败结算：`p.loose` 中的物品与身上的投保件一同进入 `u.claims`，30 分钟后返还
  - 界面覆盖前的提示须区分表述：未投保「换下即销毁」、已投保「已投保，换下仍可返还」，玩家确认后方可换下
- 装备库已满（`u.bag.length >= BAG_CAP`）：新装备不入库，结算面板提示「装备库已满，本次掉落未能带出」
- **进局**：`startGame()` / 玩家进局时将 `u.worn` 六格套入 `p.gear`（登记 `p.gearOwned`），并**锁定回保名单**（进局后 `insured` 不可修改，直至结算）
- `runover` 消息追加 `bags: u.bag.length`、`bagFull: 0|1`、`insuredN`、`lostN`，结算面板显示「装备库 N/60」「回保 ×N（30 分钟后返还）」「遗失 ×N」
- 存档沿用现有 `saveAccounts()`，**不得另开文件**；写盘失败沿用现有 `console.error`

---

## 10 局外：装备库与人物面板

基地 `#hub` 中增加两个按钮（位于 `#upgrades` 与「游戏模式」之间）：

- `#btnBag`「装备库」、`#btnChar`「人物」，样式复用现有按钮，不得新造一套视觉
- 点开后显示覆盖层 `#gearPanel`（复用 `.overlay` + `.panel`），内部含两个 tab：

**人物 tab**
- 上半：六格装备位，绘制当前穿着（边框品质色、套装色小圆点、名字下方写数值）
- 下半：套装件数与生效档位（如「熔岩 3/6 · 已生效：伤害 +8%」），以及属性汇总：**伤害 / 攻速 / 移速 / 技能冷却 / 暴击率 / 暴击伤害 / 射程 / 最大生命 / 经验 / 晶核**——暴击伤害按现有 `p.cdmg` 显示为「暴击伤害 ×2.4」形式（基础 1 + 加成），与局内 `u:cdmg` 卡口径一致
- 每格右上角一个小勾「回保」，**可勾选任意件数**（最多不超过已穿件数，不额外限制）；局内锁定，不可修改。顶部显示「回保 N 件」
- 每格点击后弹出「卸下」，卸下的装备回到 `u.bag`（库满则拒绝并提示）

**装备库 tab**
- 网格列出 `u.bag`，每格绘制装备卡（品质边框 + 部位 + 套装点）
- 点开单件后提供两个按钮：「穿上」「出售（+N 晶核）」
- 「穿上」：对应部位已有装备时旧的自动回库；若库满且旧件无法取回，**拒绝并提示**
- 顶部显示「晶核 N · 装备 N/60」，支持按部位/品质筛选（下拉或小标签，简单实现即可）

协议（服务端新增，均须校验登录与 `u` 存在）：

| 客户端发 | 服务端回 |
|---|---|
| `{t:'gear:inv'}` | `{t:'gear:inv', bag, worn, cores, cap}` |
| `{t:'gear:wear', uid}` | `{t:'gear:inv', ...}` 或 `{t:'gear:err', msg}` |
| `{t:'gear:off', slot}` | 同上 |
| `{t:'gear:sell', uid}` | `同上 + cores` |
| `{t:'gear:insure', slot, on:0/1}` | 改 `u.insured`（不限件数），推 `gear:inv` |

- `gear:wear`：从 `bag` 取出该 uid → 放入 `worn[slot]`，原装备进入 `bag`
- `gear:off`：`worn[slot]` 进入 `bag`（满则拒绝），槽位置空
- `gear:sell`：按 `QUAL_PRICE[q]` 增加 `u.cores`，从 `bag` 删除；**穿在身上的不可出售**，须先卸下
- 每次变动均调用 `saveAccounts()`，并向该连接推送最新 `gear:inv`
- 进局后收到上述消息一律忽略（`phase !== 'hub'` 时直接返回）

---

## 11 装备数值与品质的关系（再次确认）

- `GEAR` 表中的 `mods` 一律按**白装**书写，最终数值 `Math.round(白值 × QUAL_MUL[q])`
- `desc` 不得写死数字——由 `mods` + 品质实时拼接，例如白装「射程 +30」、紫装「射程 +53」
- 套装效果**不随品质放大**（按件数计算，与品质无关），否则会形成滚雪球效应
- 售价仅取决于品质：白 5 / 绿 12 / 蓝 30 / 紫 80 / 金 200 / 红 500 晶核

---

## 12 验收清单（每条均须附命令与输出）

1. `node --check server.mjs`、`node --check public\game.js` 均无输出
2. 副本三份哈希一致、`Compare-Object` 差异 2 行
3. `node tools\_idcheck.mjs` 无缺失 id
4. 编写 `tools\_t11_gear.mjs`（vm 直测）：
   - 穿 1 件 `lava` → `gs.lava === 1`、无套装效果
   - 穿 2 件 `lava` → `gm.dmg === 0.08`
   - 穿 4 件 → `gm.burn === 0.25`；穿 6 件 → `gm.crit === 0.15`
   - 同部位替换：`head` 由 `lava` 换成 `frost` 后，`lava` 件数减 1、`frost` 加 1，`gm` 同步重算
   - 装备后 `rollDmg` 产生的伤害较无装备时按 `1+gm.dmg` 增长（固定 seed 或多次取均值）
   - 暴击伤害：穿一件 `mods.cdmg = 0.25` 的装备后 `p.cdmg` 增加 0.25，替换为其他装备后回退、再叠加新值，不得残留叠加；属性栏读到的「×2.4」与 `1 + p.cdmg` 一致
5. `tools\_t11_drop.mjs`：运行 5000 次 `rollGearDrops`，统计 0/1/2/3 件分布（应落在 45/40/13/2 附近，误差 ±2 个百分点）；Boss 关件数明显偏高；同部位已有装备的 id 出现次数约为其他的一半；同一轮掉落中不出现重复 id
6. 掉落交换接口：vm 直接构造玩家，`p.gear.head = {uid:'g0',gid:'g_head_frost',q:'green'}`（未投保）、`p.gd = [{uid:'g1',gid:'g_head_lava',q:'blue',src:'drop'}]`，发送 `gearpick 'g1'` → `p.gear.head.uid === 'g1'`，**`p.gd` 中出现 `g0`（换下的不销毁）**；再 `gearpick 'g0'` → 换回，`p.gear.head.uid === 'g0'`；`gt=1` 后仍留在栏内的装备在结算时全部丢弃
7. 回归：`node tools\_t9_elite.mjs`、`_t9_revive.mjs`、`_t8_smoke.mjs`、`_t9_cards.mjs` 全部运行一遍
8. `node tools\_sel\bot.mjs` 运行 3 分钟不报错
9. 快照中 `gr` / `gs` / `gd` / `gt` 可正确下发（抓取一帧 state 断言；`gd` 仅发给本人）
10. 界面自检（可执行部分须执行，无法执行者写「待真机验收」）：
    - `_idcheck.mjs` 覆盖 `#dropright`、`#tip`
    - 参照 `_uicheck.mjs` 的思路在沙箱外运行一遍 `document.elementFromPoint`，确认右侧掉落栏未压住三选一卡
    - 鼠标 hover 一张卡与一件装备，`#tip` 出现且内容行数 ≥3；移开后消失；贴近右边缘时左边距 ≥12px
11. 编写 `tools\_t11_bag.mjs`（vm 直测，不联机）：
    - 新账号字段补全：旧档 `{cores:0}` 读入后 `bag=[]`、`worn={}`、`gearSeq=0`、`insured=[]`、`claims=[]`
    - 通关带出：`p.gear.head = {uid:'g1',gid:'g_head_lava',q:'blue'}`，`settleRun(true)` → `u.worn.head.uid === 'g1'`、`u.bag` 含该 uid、`bag` 不重复
    - 失败全丢：同上配置 `u.insured = []`，`settleRun(false)` → `u.worn` 为空、`u.bag` 中亦无该 uid、`claims` 为空
    - 库满：`bag` 填至 60 件后再通关一局 → `bag` 仍为 60、`runover.bagFull === 1`
    - `gear:wear`：穿上后 `worn[slot]` 正确、`bag` 少一件、原装备回库
    - `gear:off`：卸下后回库、槽位为空
    - `gear:sell`：出售紫装后 `cores` 增加 80、`bag` 少一件；出售身上装备（未卸）被拒
    - `gearSeq` 递增且 uid 全局唯一
12. 品质与数值：在 `_t11_gear.mjs` 中增加断言——同一 `gid` 的白装 / 红装，`mods` 生效值比约为 1:2.6；`rollQual` 在第 1 关运行 5000 次不出现金/红，第 35 关运行 5000 次红装约占 5%
13. 存档兼容：以现有 `data\accounts.json` 的副本读取一遍，运行 `loadAccounts()` 不报错、旧账号可登录、晶核数不变
14. 回保（在 `_t11_bag.mjs` 中补充）：
    - `gear:insure` 勾选 1 件、勾满 6 件均成功，`u.insured.length === 6` 不被截断；勾选未穿着的 uid 被拒
    - 失败：已投保的进入 `claims`（`readyAt ≈ now + 30 分钟`、`gid/q` 原样），未投保的消失，`worn` 清空
    - 未到点调用 `claimInsurance(u)` → 不返还、`bag` 不变；将 `readyAt` 改至过去再调用 → 回库、`claims` 清空、返回 `back` 列表
    - 库满时到点 → 仍留在 `claims`，腾出空位后再调用才回库
    - 通关：`insured` 清空，但此前 `claims` 照旧按时间返还
    - 换下分两种：`p.gear.head = A` 未投保、`gearpick` 换成 B → A 进入 `p.gd` 可换回，结算后 A 不出现在 `bag/worn/claims`；若 A 在 `u.insured` 中（开局已勾选）→ A 进入 `p.loose`、不进入 `p.gd`，通关结算后出现在 `u.bag`，失败则出现在 `u.claims`
    - `claims` 中的 uid 发送 `gear:wear` / `gear:sell` 一律被拒

---

## 13 禁改清单（改动即影响线上服务）

- 8731、`tools\public-url.txt`、`tools\cpolar\`
- `WEAPON` / `EVOLVE` / `SKILLS` / 卡池权重中已有的各项
- 任务 9 的精英 / Boss 分档 / 场地 / 拉人 / 倒地代价
- 任务 10 的六条新进化线（本轮可能尚未实现，即使已实现亦不得改动）
- 结算公式、登录账号、`hubFrame % 5`、怪血复利 `1.10`、Boss 血 `700+180*stage`
- 已有账号的 `cores` / `totalCores` / `up` / `bestStage` / `maps` / `clears` 字段：仅允许追加，不得删除或改名
- `#pausebox` 的那一对 `pointer-events` 规则

---

## 14 报告格式

`tools\WORKBUDDY-报告-11.md`，每项追加：

```
## 阶段 N：<做什么>

- 改了什么：`文件:行号` 一句话
- 改前 / 改后：逻辑要点
- 自检：`node --check`、副本哈希
- 实测：命令 + 原始输出
- 没做完 / 偏离：原因
```

---

## 15 回保机制（塔科夫式）

失败一局即身上全掉，但开局前勾选「回保」的件数，失败后 30 分钟自行返还。勾选件数不限，不设上限。

- 常量：`INS_DELAY = 30 * 60 * 1000`（30 分钟）；**无件数上限**，六格全勾亦可
- 勾选：人物 tab 每格右上角小勾，写入 `u.insured`（uid 数组，长度随穿着件数）；进局后锁定，结算后方可修改
- 失败：将身上六格中 `uid ∈ u.insured` 的、以及 `p.loose` 中 `uid ∈ u.insured` 的，一并转入 `u.claims`（`{uid, gid, q, readyAt: Date.now() + INS_DELAY}`），其余直接销毁
- **保险跟随装备、不跟随槽位**：开局投保的那件中途被换下仍有保险——通关回库，失败进入 `claims`（见第 9 节 `p.loose`）；未投保的换下即丢失
- 通关：`u.insured` 清空，物品正常带出；**上一次失败、仍在 `claims` 中的照旧按时间返还**
- 返还检查函数 `claimInsurance(u)`，调用时机：登录成功、`gear:inv` 请求、结算 `settleRun()` 之后
  - 到点（`Date.now() >= readyAt`）且 `u.bag.length < BAG_CAP` → 从 `claims` 取出、放入 `bag`，收入 `back` 列表
  - 库满 → 留在 `claims` 中，下次再试
  - 存在返还时调用 `saveAccounts()` 并推送 `{ t:'gear:back', items: back }`，客户端弹出一行 toast「回保装备 ×N 已返还」
- `claims` 中的物品**不可穿、不可卖**，仅可等待回库
- 装备库 tab 顶部显示「回保中 N · 最近一件还有 mm:ss」（客户端按 `readyAt` 每秒计算，服务端仅提供时间戳）
- 离线同样计时（`readyAt` 为绝对时间戳，登录时一次性补算，**不得使用 setInterval 周期执行**）
- `runover` 中 `insuredN` 即本局送入 `claims` 的件数，结算面板写「已登记回保 ×N · 30 分钟后返还」

---

## 16 追加规则

- 顺序：数据结构（含品质表）与 `recalcGear` → 九处钩子 → 六套效果 → 36 件清单 → 掉落判定 + `gearpick`/`gearskip` 接口 → 账号字段与输赢带出 → 基地「装备库 / 人物」面板与协议 → 回保勾选与 `claimInsurance` → 客户端装备排与右侧掉落栏 → 悬浮窗 `#tip` → 验收
- 判断顺序：任务单原文 > 现有代码风格 > 自行判断，并将判断依据写入报告
- 不得写「线上验证」，8731 由另一智能体自行重启
- 外观类结论仅写「待真机验收」
- 收尾一节写「已改文件 + 副本一致性 + 遗留问题」
