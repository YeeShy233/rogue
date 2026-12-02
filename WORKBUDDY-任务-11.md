# WORKBUDDY · 任务 11：装备与套装

一句话：在武器 / 技能之外加一层「装备」——六个部位各穿一件，同套装凑件数触发加成；六档品质，局内掉落、结算带出，基地里能看、能换、能卖。武器和技能这轮全然不动，任务 10 那六条进化线照旧。

目标版本：`v0.12.0`。项目目录 `D:\DeepSeek Harness\WORKPLACE\1\game\rogue`。

---

## 第 0 节 无人值守规矩（先读这一段）

1. **不碰正在跑的服务**：8731 的进程、`tools\cpolar\`、`tools\public-url.txt` 一律不动，不许停不许重启。
2. **不许提权、不许弹窗**；需要管理员的操作直接跳过，报告里写「需要提权，跳过」。
3. **每完成一项就往 `tools\WORKBUDDY-报告-11.md` 追加一节**，别攒到最后写。
4. **改含中文的源码只用 edit / write**，绝对不要 `Get-Content | Set-Content`（PS 5.1 是 GB2312，会把 UTF-8 写坏）。
5. **每改一次 `server.mjs` 立刻跑 `node tools\_mk_audit.mjs` 和 `node tools\_mk_fast.mjs`**，报告里贴三份哈希。
6. **起服务只用后台作业**（`$env:PORT='8799'; node server.mjs`），禁 `Start-Process` 起常驻。
7. **改之前备份**：`Copy-Item server.mjs tools\_bak\task11\server.mjs.<时间戳>`，`public\game.js`、`public\index.html`、`public\style.css` 同理。
8. **单个阶段 25 分钟没进展就跳过**，报告里写清卡在哪。

---

## 1 目标

1. 新增六件装备位：**头 / 胸甲 / 鞋子 / 项链 / 手套 / 圣遗物**
2. 六套套装，同套凑 **2 件 / 4 件 / 6 件** 各触发一档效果
3. 装备**随机掉落**：清关时按概率掉 0~3 件，摆在清点面板下半部分，玩家从中挑一件穿上（也可以跳过）；三选一那张照旧必选，两件事互不占位
4. 装备属性分两种：单件的固定加成 + 套装的乘算加成
5. 装备分**白 / 绿 / 蓝 / 紫 / 金 / 红**六档品质，品质决定属性倍率与售价
6. 局内穿着的东西：**赢了带出到账号，输了全掉**；开局前可勾任意件回保（不封顶），输了 30 分钟后自动返还
7. 基地新增「装备库」「人物」两个面板：人物看身上六件、可卸、可勾回保；库里可穿、可**出售换晶核**
8. 卡牌与装备都带悬浮窗，鼠标停留（或手机长按）显示完整说明
9. **武器、技能、进化线、Boss、场地、救援：这轮一行都不改**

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

- `p.gear` 每格只能放一件；**同部位再穿上新的就替换**（旧的直接消失，不退还、不折价）
- `recalcGear(p)` 每次装备变动后重算：先清零 `p.gm`，遍历六格累加单件属性，再按套装件数套用档位效果
- 快照新增 `gr`（六格 `{uid,gid,q}` 或 null）与 `gs`（套装件数，形如 `{ lava: 2, frost: 1 }`）

---

## 3 属性钩子（只改这几处，别扩散）

| 汇总字段 | 生效位置 |
|---|---|
| `gm.dmg` | `rollDmg()` 的最终乘算里再乘 `(1 + p.gm.dmg)` |
| `gm.atk` | 近战/武器冷却——找现有攻速生效点，冷却时间除以 `(1 + p.gm.atk)` |
| `gm.spd` | 玩家移动速度乘以 `(1 + p.gm.spd)` |
| `gm.cd` | `castSkill()` 里 `p.skCd[id] = def.cd * (1 - p.gm.cd)` |
| `gm.crit` | 装备变动时直接加进 `p.crit`，替换时先减再算（`p.crit` 本来就加来加去，破例） |
| `gm.cdmg` | 装备变动时直接加进 `p.cdmg`（暴击伤害倍率），替换时先减再算，与 `u:cdmg` 走同一字段 |
| `gm.range` | 直接加到 `p.range`，同上处理 |
| `gm.hp` | 直接加到 `p.maxHp` 与 `p.hp`（上限部分），替换时回退 |
| `gm.exp` | 清点兑经验处 `p.exp += orb.v * (1 + gm.exp)` |
| `gm.core` | 结算晶核处乘 `(1 + gm.core)` |
| `gm.burn` | 喷火/火圈那类持续伤害乘 `(1 + gm.burn)` |

- 每处钩子都要有注释写清「装备加成」，方便以后排查
- 除了 `crit / cdmg / range / hp` 这几个本来就是累加的字段，**其余一律走 `p.gm` 乘算**，不许直接改基础值

---

## 4 六套套装

件数跨部位算，一个套装最多 6 件（六个部位各一件）。数值先按下面的写，跑完实测再在报告里说要不要调。

| id | 名字 | 2 件 | 4 件 | 6 件 |
|---|---|---|---|---|
| `lava` | 熔岩之誓 | 伤害 +8% | 灼烧/火圈伤害 ×1.25 | 暴击率 +15% |
| `frost` | 霜语行者 | 减速时长 +20% | 被减速的怪受伤 +10% | 冰冻效果 +1s |
| `wild` | 荒野猎手 | 移速 +8% | 攻速 +12% | 射程 +15% |
| `void` | 虚空低语 | 技能冷却 -10% | 技能伤害 +20% | 每 20 秒随机刷一次三选一（每关最多 1 次） |
| `bone` | 亡者遗骨 | 最大生命 +12% | 受击回血 2%/次（0.5s 冷却） | 清关复活回血比例 +20 个百分点 |
| `royal` | 王庭圣物 | 经验 +15% | 晶核 +15% | 清点多一次刷新 |

- `void` 的 6 件效果要防止刷屏：每关最多触发一次，用 `p.voidGiftT` 计时
- `frost` 的 4 件效果：怪被 `slowT > 0` 时受伤乘 1.10，在 `damageMonster` 入口加
- `bone` 的 4 件效果：`hurtPlayer` 里回血，0.5s 冷却，别每帧回
- `bone` 的 6 件效果：只影响清关复活（`reviveDeadPlayers` 里的 `pct`），不影响拉人复活的 50%

---

## 5 装备清单（36 件：六部位 × 六套各一件）

每件给一个固定属性，**表里写白装数值**，实际生效 = `Math.round(白值 × QUAL_MUL[q])`，数值控制在「白装一件 ≈ 一张同类被动卡」的量级。部位决定属性倾向：

| 部位 | 属性倾向 |
|---|---|
| 头 | 射程 / 暴击 |
| 胸甲 | 最大生命 / 受击减伤 |
| 鞋子 | 移速 / 攻速 |
| 项链 | 技能冷却 / 技能伤害 |
| 手套 | 伤害 / 暴击伤害 |
| 圣遗物 | 经验 / 晶核 / 特殊 |

- 36 件的名字要成套感：熔岩系（炎冠、熔壳……）、霜语系、荒野系、虚空系、亡者系、王庭系
- **不要每件都编效果分支**——全部只用 `mods` 里的字段（`dmg/atk/spd/cd/crit/cdmg/range/hp/exp/core`），能落到第 3 节那几处钩子里的才算，落不进去的别写

---

## 6 装备掉落（不走卡池）

装备不塞进三选一，清关时单独摇一次：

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

品质按关卡摇（`rollQual(st)`，权重百分比）：

| 关 | 白 | 绿 | 蓝 | 紫 | 金 | 红 |
|---|---|---|---|---|---|---|
| 1–5 | 70 | 25 | 5 | 0 | 0 | 0 |
| 6–10 | 50 | 30 | 15 | 5 | 0 | 0 |
| 11–20 | 30 | 32 | 25 | 10 | 3 | 0 |
| 21–30 | 15 | 25 | 30 | 20 | 8 | 2 |
| 31–40 | 8 | 18 | 28 | 26 | 15 | 5 |

- **掉 0 件是正常结果**，右侧掉落栏整块不出现
- 件数概率（无修正）：0 件 45% / 1 件 40% / 2 件 13% / 3 件 2%；第 11 关起 35/40/19/6，第 21 关起 30/38/24/8
- Boss 关 `+1` 件后再封顶 3
- 多人各摇各的（按各自 `p.stage`），互不影响
- 掉落栏是**可往返的池子**：`p.gd` 里是当前栏里的全部装备（本关掉 + 换下来的），点「换上」是**交换**，不是消耗
  - `gearpick`：客户端发 `{ t:'gearpick', uid }`，服务端校验 `p.gd.some(g => g.uid === uid)` → 找到该件对应槽位 → 把该槽旧件（若有）换成新件、新件占位 → 校验通过后 `recalcGear(p)` 并广播 `effects.push({ k:'gear', slot, gid, q })`
  - 换下但**没投保**的旧件**留在 `p.gd` 里**（不销毁），玩家可以再换回来；**投保的旧件不进 `p.gd`**，进 `p.loose`（见第 9 节）
  - 点「继续」关面板 → `p.gearTaken = true`；结算时 `p.gd` 里没穿在身上的整栏丢弃
- `gearskip`：只关面板，不改装备，`p.gd` 里的东西一样丢
- 清关进入下一关时 `p.gd = []`、`p.gearTaken = false` 重置
- 快照：`gd` 只发给本人（`[{uid,gid,q,src}]`，`src` 为 `'drop'` 或 `'swap'` 只用于客户端标小字），`gr` 发 `[{uid,gid,q}]`，`gs` 照常；`gt` 下发 `p.gearTaken ? 1 : 0`
- `newGearUid()`：账号级自增，**必须 `saveAccounts()` 后再用**，格式 `'g' + n`；同一 uid 全局唯一，写进存档

---

## 7 客户端

1. 清点面板：武器槽与技能槽之间加一横排「装备」六格（头/胸/鞋/项链/手套/圣遗物），空格画虚线 + 部位名；穿上后画装备图标 + 套装色边框
2. 套装进度：装备排下方一行小字，按件数排序，如「熔岩 3/6 · 霜语 2/6」，凑满 2/4/6 时该段高亮
3. 面板**右侧**新增掉落栏 `#dropright`（竖向一列，宽约 180px）：标题「本关掉落 N 件」，下面竖排掉落卡；窄屏（<720px）时挪到面板底部横排，不许遮住三选一
4. 掉落栏里的东西是**可往返的战利品池**：点一张 → 点「换上」→ 该槽旧件**进掉落栏，不销毁**；再点旧件又能换回来，来回换都行
   - `p.gd`（本关掉落）与换下的旧件共用这一栏，客户端只维护展示顺序
   - 点「继续」关面板时，栏里没穿在身上的全部丢弃（投保件除外，见第 9 节 `p.loose`）
   - 栏里的卡带小标「掉落」/「换下」/「已投保」，方便分辨
5. 掉落卡样式：沿用现有卡面骨架，**边框用品质色**（白/绿/蓝/紫/金/红），左上角套装色小圆点、右上角「部位 · 品质」，名字下面一行写实际数值；若该部位已穿装备，卡底加一行灰字「替换：<旧装备名>（<品质>）」
6. **悬浮窗**：卡牌和装备都要有
   - 单例 `#tip`（`position:fixed`、`pointer-events:none`、`z-index` 高于面板），全站只有这一个
   - 卡牌内容：名字 / 类型（武器·技能·被动）/ 品质 / 完整效果文案 / 当前级 → 下一级变化（有下一级才写）
   - 装备内容：名字 / 品质 / 部位 / 套装 / 各项加成（固定数值）/ 该套装当前件数与已生效档位 / 换下是否投保
   - 触发：桌面 `mouseenter` 显示、`mouseleave` 隐藏、`mousemove` 跟随（偏离指针 14px）；触屏 `touchstart` 长按 350ms 显示、抬手或点别处隐藏
   - 贴近视口边缘时自动翻到另一侧，距边 12px 收住；宽度上限 260px，文字 `white-space:pre-wrap`
   - **不许用 `title` 属性**（样式不可控、移动端不弹）
7. 局内 HUD 不新增面板，**别加第七个 HUD 元素**
8. 装备变化时播放一次 `k:'gear'` 特效（脚下生成一圈套装色光环）

- 所有新 id 必须先在 `public\index.html` 里定义，改完跑 `node tools\_idcheck.mjs`

---

## 8 兼容与不变量

- `WEAPON`、`EVOLVE`、`SKILLS`、`STAT_CARDS`、`HIGH_CARDS`：一个数都不许改
- 任务 9/10 的精英怪、Boss 分档、场地、拉人复活、进化线：一行不碰
- 武器槽 4 / 技能槽 6 / 刷新 2 次：不动
- 装备只加乘算与少数累加字段，**不许新增第七个槽位、不许改三选一的张数与刷新次数**
- 装备掉落是一次独立的额外机会，**不从三选一里扣牌**，也不占武器槽 / 技能槽
- 快照字段名：`gr` / `gs` 新增，其余不许改名

---

## 9 局外：带出与存档

- 账号新增字段（`server.mjs` 的注册块 `accounts.users[user] = {...}` 里补，老账号读档时在 `loadAccounts()` 后补齐默认值，别崩）：
  ```js
  bag: [],          // 装备库：[{uid,gid,q}]，上限 BAG_CAP = 60
  worn: {},         // 人物身上：{ head: {uid,gid,q} | null, ... }
  gearSeq: 0,       // uid 自增号
  insured: [],      // 开局前勾选回保的 uid，**数量不限**（详见第 15 节）
  claims: [],       // 待返还：[{uid,gid,q,readyAt}]，到点才回库
  ```
- **赢了**：`settleRun(true)` 里把 `p.gear` 六格写进 `u.worn`，本局新穿上、原本不在库里的追加进 `u.bag`（uid 去重）；清空 `u.insured`
- **输了**（含主动退出、掉线判死）：`p.gear` 六格**全部作废**，`u.worn` 清空；其中勾选了回保的 uid 转进 `u.claims`，其余彻底消失
  - 库里的东西是安全的，输了不受影响
- **局内被换下的装备**分两种处理，`gearpick` 换下那一刻判定：
  - **没投保的**：进 `p.gd`（右侧掉落栏），本关内可以再换回来；关面板前还留在栏里的就丢了——不进 `bag`、不进 `worn`、不进 `claims`
  - **开局投保的**（`old.uid ∈ u.insured`）：保险跟装备不跟槽位，**不进掉落栏**，挪进 `p.loose = [{uid,gid,q}]`
    - 赢了结算：`p.loose` 里的东西回 `u.bag`（没丢，保险不触发；库满则提示带不出）
    - 输了结算：`p.loose` 里的东西和身上的投保件一起进 `u.claims`，30 分钟后返还
  - 界面覆盖前提示要分开写：未投保「换下即销毁」、已投保「已投保，换下仍可返还」，玩家确认后才换
- 装备库满了（`u.bag.length >= BAG_CAP`）：新装备不入库，结算面板提示「装备库已满，本次掉落未能带出」
- **进局**：`startGame()` / 玩家进局时把 `u.worn` 六格套进 `p.gear`（登记 `p.gearOwned`），并**锁定回保名单**（进局后 `insured` 不可改，直到结算）
- `runover` 消息追加 `bags: u.bag.length`、`bagFull: 0|1`、`insuredN`、`lostN`，结算面板显示「装备库 N/60」「回保 ×N（30 分钟后返还）」「遗失 ×N」
- 存档用现有 `saveAccounts()`，**不许另开文件**；写盘失败沿用现有 `console.error`

---

## 10 局外：装备库与人物面板

基地 `#hub` 里加两个按钮（放在 `#upgrades` 与「游戏模式」之间）：

- `#btnBag`「装备库」、`#btnChar`「人物」，样式复用现有按钮，不要新造一套视觉
- 点开覆盖层 `#gearPanel`（复用 `.overlay` + `.panel`），内部两个 tab：

**人物 tab**
- 上半：六格装备位，画当前穿着（边框品质色、套装色小圆点、名字下方写数值）
- 下半：套装件数与生效档位（「熔岩 3/6 · 已生效：伤害 +8%」这种），以及属性汇总：**伤害 / 攻速 / 移速 / 技能冷却 / 暴击率 / 暴击伤害 / 射程 / 最大生命 / 经验 / 晶核**——暴击伤害按现有 `p.cdmg` 显示成「暴击伤害 ×2.4」这种倍率（基础 1 + 加成），和局内 `u:cdmg` 卡同一口径
- 每格右上角一个小勾「回保」，**想勾几件勾几件**（穿上几件最多勾几件，不额外限制）；局内锁定，不可改。顶部写「回保 N 件」
- 每格点一下弹「卸下」，卸下的装备回 `u.bag`（库满则拒绝并提示）

**装备库 tab**
- 网格列出 `u.bag`，每格画装备卡（品质边框 + 部位 + 套装点）
- 点开单件：两个按钮「穿上」「出售（+N 晶核）」
- 「穿上」：对应部位已有装备 → 旧的自动回库；若库满且旧的取不回，**拒绝并提示**
- 顶部显示「晶核 N · 装备 N/60」，支持按部位/品质筛选（下拉或小标签，简单实现即可）

协议（服务端新增，全部要校验登录与 `u` 存在）：

| 客户端发 | 服务端回 |
|---|---|
| `{t:'gear:inv'}` | `{t:'gear:inv', bag, worn, cores, cap}` |
| `{t:'gear:wear', uid}` | `{t:'gear:inv', ...}` 或 `{t:'gear:err', msg}` |
| `{t:'gear:off', slot}` | 同上 |
| `{t:'gear:sell', uid}` | `同上 + cores` |
| `{t:'gear:insure', slot, on:0/1}` | 改 `u.insured`（不限件数），推 `gear:inv` |

- `gear:wear`：从 `bag` 取出该 uid → 放进 `worn[slot]`，原来的进 `bag`
- `gear:off`：`worn[slot]` 进 `bag`（满则拒），槽位置空
- `gear:sell`：按 `QUAL_PRICE[q]` 加 `u.cores`，从 `bag` 删除；**穿在身上的不能卖**，必须先卸
- 每次变动都 `saveAccounts()`，并给该连接推最新 `gear:inv`
- 进局后收到这些消息一律忽略（`phase !== 'hub'` 直接返回）

---

## 11 装备数值与品质的关系（再确认一遍）

- `GEAR` 表里的 `mods` 一律按**白装**写，最终数值 `Math.round(白值 × QUAL_MUL[q])`
- `desc` 不许写死数字——由 `mods` + 品质实时拼，例如白装「射程 +30」、紫装「射程 +53」
- 套装效果**不随品质放大**（按件数算，与品质无关），否则会滚雪球
- 售价只看品质：白 5 / 绿 12 / 蓝 30 / 紫 80 / 金 200 / 红 500 晶核

---

## 12 验收清单（每条都要贴命令与输出）

1. `node --check server.mjs`、`node --check public\game.js` 均无输出
2. 副本三份哈希一致、`Compare-Object` 差异 2 行
3. `node tools\_idcheck.mjs` 无缺失 id
4. 写 `tools\_t11_gear.mjs`（vm 直测）：
   - 穿 1 件 `lava` → `gs.lava === 1`、无套装效果
   - 穿 2 件 `lava` → `gm.dmg === 0.08`
   - 穿 4 件 → `gm.burn === 0.25`；穿 6 件 → `gm.crit === 0.15`
   - 同部位替换：`head` 从 `lava` 换成 `frost` 后，`lava` 件数减 1、`frost` 加 1，`gm` 同步重算
   - 装备后 `rollDmg` 出的伤害比不带装备时按 `1+gm.dmg` 增长（固定 seed 或多次取均值）
   - 暴击伤害：穿一件 `mods.cdmg = 0.25` 的装备后 `p.cdmg` 涨 0.25，换成别的后回退、再加新的，不许叠加残留；属性栏读到的「×2.4」与 `1 + p.cdmg` 对得上
5. `tools\_t11_drop.mjs`：跑 5000 次 `rollGearDrops`，统计 0/1/2/3 件分布（应落在 45/40/13/2 附近，误差 ±2 个百分点）；Boss 关件数明显偏高；同部位已有装备的 id 出现次数约为其他的一半；同一轮掉落里不出现重复 id
6. 掉落交换接口：vm 直造玩家，`p.gear.head = {uid:'g0',gid:'g_head_frost',q:'green'}`（未投保）、`p.gd = [{uid:'g1',gid:'g_head_lava',q:'blue',src:'drop'}]`，发 `gearpick 'g1'` → `p.gear.head.uid === 'g1'`，**`p.gd` 里出现 `g0`（换下的不销毁）**；再 `gearpick 'g0'` → 换回，`p.gear.head.uid === 'g0'`；`gt=1` 后仍留栏的装备在结算时全部丢弃
7. 回归：`node tools\_t9_elite.mjs`、`_t9_revive.mjs`、`_t8_smoke.mjs`、`_t9_cards.mjs` 全跑一遍
8. `node tools\_sel\bot.mjs` 跑 3 分钟不报错
9. 快照里 `gr` / `gs` / `gd` / `gt` 能正确下发（抓一帧 state 断言；`gd` 只给本人）
10. 界面自检（能跑的那部分就跑，跑不了写「待真机验收」）：
    - `_idcheck.mjs` 覆盖 `#dropright`、`#tip`
    - 用 `_uicheck.mjs` 的思路在沙箱外跑一遍 `document.elementFromPoint`，确认右侧掉落栏不压住三选一卡
    - 鼠标 hover 一张卡与一件装备，`#tip` 出现且内容行数 ≥3；挪开消失；贴右边缘时左边距 ≥12px
11. 写 `tools\_t11_bag.mjs`（vm 直测，不联机）：
    - 新账号字段补全：老档 `{cores:0}` 读进来后 `bag=[]`、`worn={}`、`gearSeq=0`、`insured=[]`、`claims=[]`
    - 赢了带出：`p.gear.head = {uid:'g1',gid:'g_head_lava',q:'blue'}`，`settleRun(true)` → `u.worn.head.uid === 'g1'`、`u.bag` 有该 uid、`bag` 不重复
    - 输了全丢：同上配 `u.insured = []`，`settleRun(false)` → `u.worn` 为空、`u.bag` 里也没有该 uid、`claims` 为空
    - 库满：`bag` 塞到 60 件再赢一局 → `bag` 仍 60、`runover.bagFull === 1`
    - `gear:wear`：穿上后 `worn[slot]` 正确、`bag` 少一件、原装备回库
    - `gear:off`：卸下后回库、槽位空
    - `gear:sell`：卖紫装后 `cores` 涨 80、`bag` 少一件；卖身上的（未卸）被拒
    - `gearSeq` 递增且 uid 全局唯一
12. 品质与数值：`_t11_gear.mjs` 里加断言——同一 `gid` 的白装 / 红装，`mods` 生效值比约 1:2.6；`rollQual` 在第 1 关跑 5000 次不出现金/红，第 35 关跑 5000 次红装约占 5%
13. 存档兼容：拿现有 `data\accounts.json` 的副本读一遍，跑 `loadAccounts()` 不报错、老账号能登录、晶核数不变
14. 回保（`_t11_bag.mjs` 里补段）：
    - `gear:insure` 勾 1 件、勾满 6 件都成功，`u.insured.length === 6` 不被截断；勾一件没穿的 uid 被拒
    - 输了：被保的进 `claims`（`readyAt ≈ now + 30 分钟`、`gid/q` 原样），没保的消失，`worn` 清空
    - 未到点调 `claimInsurance(u)` → 不返还、`bag` 不变；把 `readyAt` 改到过去再调 → 回库、`claims` 清空、返回 `back` 列表
    - 库满时到点 → 仍在 `claims`，腾出空位后再调才回库
    - 赢了：`insured` 清空，但上一次的 `claims` 照旧按时间返还
    - 换下分两种：`p.gear.head = A` 未投保、`gearpick` 换成 B → A 进 `p.gd` 可换回，结算后 A 不出现于 `bag/worn/claims`；若 A 在 `u.insured` 里（开局勾了）→ A 进 `p.loose`、不进 `p.gd`，赢了结算后出现在 `u.bag`，输了出现在 `u.claims`
    - `claims` 里的 uid 发 `gear:wear` / `gear:sell` 一律被拒

---

## 13 禁改清单（碰了就是搞坏线上）

- 8731、`tools\public-url.txt`、`tools\cpolar\`
- `WEAPON` / `EVOLVE` / `SKILLS` / 卡池权重里已有的各项
- 任务 9 的精英 / Boss 分档 / 场地 / 拉人 / 倒地代价
- 任务 10 的六条新进化线（这一轮它可能还没做，做了也不许动）
- 结算公式、登录账号、`hubFrame % 5`、怪血复利 `1.10`、Boss 血 `700+180*stage`
- 已有账号的 `cores` / `totalCores` / `up` / `bestStage` / `maps` / `clears` 字段：只许追加，一个都不许删或改名
- `#pausebox` 那对 `pointer-events` 规则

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

输一局身上全掉，但开局前勾「回保」的那些，输了过 30 分钟自己回来。勾几件都行，不封顶。

- 常量：`INS_DELAY = 30 * 60 * 1000`（30 分钟）；**没有件数上限**，六格全勾也可以
- 勾选：人物 tab 每格右上角小勾，写进 `u.insured`（uid 数组，长度按穿着的件数走）；进局后锁定，结算后才能改
- 输了：把身上六格里 `uid ∈ u.insured` 的、以及 `p.loose` 里 `uid ∈ u.insured` 的，一起转进 `u.claims`（`{uid, gid, q, readyAt: Date.now() + INS_DELAY}`），其余直接销毁
- **保险跟着装备走，不跟槽位**：开局投保的那件中途被换下，照样有保险——赢了回库，输了进 `claims`（见第 9 节 `p.loose`）；没投保的换下就没了
- 赢了：`u.insured` 清空，东西正常带出；**上一次输掉、还在 `claims` 里的照旧按时间返还**
- 返还检查函数 `claimInsurance(u)`，在这几个时机调用：登录成功、`gear:inv` 请求、结算 `settleRun()` 之后
  - 到点（`Date.now() >= readyAt`）且 `u.bag.length < BAG_CAP` → 从 `claims` 摘下、塞进 `bag`，收集进 `back` 列表
  - 库满 → 留在 `claims` 里，下次再试
  - 有返还就 `saveAccounts()` 并推 `{ t:'gear:back', items: back }`，客户端弹一行 toast「回保装备 ×N 已返还」
- `claims` 里的东西**不能穿、不能卖**，只能等它回库
- 装备库 tab 顶部显示「回保中 N · 最近一件还有 mm:ss」（客户端按 `readyAt` 每秒算，服务端只给时间戳）
- 离线也计时（`readyAt` 是绝对时间戳，登录时一次性补算，**不许用 setInterval 按月跑**）
- `runover` 里 `insuredN` 就是这一局送进 `claims` 的件数，结算面板写「已登记回保 ×N · 30 分钟后返还」

---

## 16 追加规则

- 顺序：数据结构（含品质表）与 `recalcGear` → 九处钩子 → 六套效果 → 36 件清单 → 掉落摇号 + `gearpick`/`gearskip` 接口 → 账号字段与输赢带出 → 基地「装备库 / 人物」面板与协议 → 回保勾选与 `claimInsurance` → 客户端装备排与右侧掉落栏 → 悬浮窗 `#tip` → 验收
- 判断顺序：任务单原文 > 现有代码风格 > 直觉，并把判断写进报告
- 不许写「线上验证」，8731 由叶鲸鲸自己重启
- 外观只写「待真机验收」
- 收尾一节写「已改文件 + 副本一致性 + 遗留问题」
