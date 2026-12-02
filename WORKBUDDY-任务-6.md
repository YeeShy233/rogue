# 任务 6：局外成长（晶核 + 基地升级 + 倒地观战 + 一局结束）

目标版本 **v0.7.0**。只改 `server.mjs`、`public\game.js`、`public\index.html`、`public\style.css`，可新增 `data\` 目录。**不许碰 8731、不许重启任何服务**，自测一律用 8799/8800 两个测试端口。

---

## 0. 一句话

把「死一次 3.5 秒原地复活、永远不结束」改成：**倒地进观战，队友清掉本关才复活（拿队友本关经验的 70%）；全队都倒了本局结束**，结算按到达关卡发「晶核」，晶核可以在基地里买永久成长。

存档挂在**账号**下（用户名 + 密码注册），换设备、换浏览器登录同一个号就能接着玩；密码只存 scrypt 哈希，不存明文。

---

## 第 0 节 · 无人值守规矩（同任务单 3/5，重用）

- 不许弹窗、不许发声、不许提权、不许改系统设置
- 每完成一项，**追加**一节到 `tools\WORKBUDDY-报告-6.md`（别覆盖），写：改了哪些文件、关键行、怎么验的、通过/没通过
- 选最小可回滚的改法；一项改完先 `node --check`
- 单条卡住 25 分钟就跳过，报告里写原因
- **别用 PowerShell 5.1 的 Get-Content/Set-Content 改 UTF-8 源文件**（客户端中文会乱码），要改就用编辑工具或 node
- 测试服副本 `tools\_audit_server.mjs`（8799）和 `tools\_fast_server.mjs`（8800）是从 `server.mjs` 复制的，改完 server.mjs 要用 `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成，保证与 server.mjs 只差端口和 BOSS 环境变量
- 线上 8731 正在跑，一根手指都别碰

---

## 1. 局内：倒地 / 观战 / 复活

### 1.1 取消自动复活

- 删掉 `hurtPlayer` 里 `p.respawnT = 3.5` 的复活计时（server.mjs:474）以及 tick 里 `p.respawnT -= DT` / `if (p.respawnT <= 0)` 那一段（约 server.mjs:780-786）。
- 倒地时保持 `p.hp = 0; p.alive = false`，不再有 `respawnT`。
- `#deadnote` 文案改成「倒地 · 观战中 · 队友清掉本关后复活」。

### 1.2 观战视角

- 客户端 `frame()` 里的相机（public\game.js:1439-1444）现在是我死了就停在原地；改成：我死了就跟随一个存活队友（优先距离最近的），画面上方给一行观战提示。
- 没有存活队友时（就快结算了）停在原地即可。

### 1.3 清关复活

- 每个玩家新增 `stageExp`（本关通过经验珠实际获得的经验合计），每关开始（`advanceTo`）清零，吃经验珠时累加（找到 `p.exp += o.v` 的位置，同步 `p.stageExp += o.v`）。
- `clearStage(p)` 里，给所有 `!p.alive` 的玩家复活：
  - `p.hp = Math.ceil(p.maxHp * 0.5)`、`p.alive = true`
  - `reviveExp = Math.round(0.7 * Σ 其他存活玩家的 stageExp)`
  - `p.exp += reviveExp`，然后照常走 `while (p.exp >= p.need)` 升级
  - 广播一条效果给客户端提示「复活 +N 经验」
- 注意：Boss 关也走 `clearStage`，同样复活。

### 1.4 全灭 = 本局结束

- 判定时机：任意一次玩家倒地之后。条件：`players` 里没有任何 `alive` 的玩家（离线座位也算 players，先按这个简单条件实现，写清楚即可）。
- 满足时服务端广播 `{ t: 'runover', stage, kills, bossKills, cores, totalCores }`（每人一份，见下），随后把房间 phase 切回 `hub`（基地），清场，不刷怪。
- 单人：自己一倒就满足条件，立刻结算。
- 服务端加 `runEnded` 标志：一局只结算一次，同一帧里多人同时倒也只发一遍；玩家重复发 `restart` 要幂等，别结算两遍。

### 1.5 结束后回基地、约好再开

- 结算面板两个按钮：「回基地」和「再来一局（回基地准备）」——都得先回基地，没有「一键原地重开」。
- 回基地后世界清空、玩家回到出生点、`alive = true`、`hp` 满，等所有人重新在基地里选模式并「准备」。
- 全部准备完自动开局（见 2.5），断线/重连的座位逻辑不动，回来的座位依旧落在基地里。

---

## 2. 局外：晶核与基地

### 2.1 晶核

结算时按本局战绩给晶核，公式固定：

```
cores = stage * 4 + bossKills * 12 + Math.floor(kills / 5)
```

- `stage`：本局到达的关卡数；`kills`：本局击杀小怪数；`bossKills`：本局打掉的 Boss 数。
- 每个玩家各算各的（联机里谁打到哪算谁的）。
- 结算面板显示：本局到达第 N 关、击杀数、获得晶核、累计晶核。

### 2.2 存档与账号

存档挂在**用户名**下，不是浏览器下，换设备换个浏览器登录同一个号就能接着玩。

- 新文件 `data\accounts.json`（目录不在就 `fs.mkdirSync(..., { recursive: true })`），结构：

```json
{
  "v": 1,
  "users": {
    "<username>": {
      "salt": "hex",
      "hash": "hex",
      "created": 1763300000000,
      "sessions": [{ "id": "hex32", "at": 1763300000000 }],
      "lastToken": "设备 token",
      "cores": 120,
      "totalCores": 340,
      "up": { "atk": 2, "hp": 1, "spd": 0, "range": 0, "crit": 0, "cdmg": 0 },
      "runs": 7,
      "bestStage": 18,
      "bestKills": 220
    }
  }
}
```

- 密码：`crypto.scryptSync(pass, salt, 64).toString('hex')`，`salt` 用 `crypto.randomBytes(16).toString('hex')`；**绝不存明文**，也不往外发 `salt`/`hash`/`sessions`
- 用户名：2~16 字符，只允许中文、字母、数字、下划线；重名注册直接拒绝
- 密码：4~32 字符
- `sessions`：登录成功发一个 32 字节随机 hex 的 session id，最多留 5 条、30 天过期；客户端存 `localStorage['rogue_session']`，下次启动先用它自动登录
- `lastToken`：该账号最近一次用的设备 token。登录成功后服务端把它下发，客户端写回 `localStorage['rogue_token_v1']`，这样换设备登录也是同一个 token → 走现有的「同 token 接管角色」分支，不会变成两个角色
- 只在**结算**、**购买**、**登录/注册**时写盘；写入用「先写 `accounts.json.tmp` 再 rename」的原子方式，别每 tick 写
- 读盘在服务启动时做一次；文件坏了（JSON 解析失败）就当作空档，别让服务崩
- v0.6.6 的老玩家本来没有账号，首次打开会看到登录面板，注册一个号就从 0 晶核开始；不做匿名/游客通道（简单，也少一条后门）

### 2.3 升级项

| id | 名称 | 每级效果 | 上限 | 价格（第 lv 级，从 0 开始） |
|----|------|----------|------|------------------------------|
| atk | 力量 | 初始攻击 +2 | 10 | 25 + 15 * lv |
| hp | 体魄 | 最大生命 +15 | 10 | 25 + 15 * lv |
| spd | 身法 | 移速 +3% | 8 | 40 + 20 * lv |
| range | 精研 | 攻击范围 +12 | 8 | 30 + 15 * lv |
| crit | 锋刃 | 暴击率 +2% | 8 | 45 + 25 * lv |
| cdmg | 重击 | 暴击伤害 +0.1 倍 | 6 | 60 + 30 * lv |

- 加成只在**新角色出生**时套用（`makePlayer` 之后调用 `applyMeta(p, meta)`），局中不受影响，死了重开才重新套。
- 价格按「当前等级」算：lv=0 时买第一级用 `25 + 15*0 = 25`；买到第 10 级后 `up.atk = 10`，不能再买。
- 暴击率还是封顶 1、暴伤不封顶，跟局内卡池的规则一致。

### 2.4 协议（WebSocket）

新增这些消息，风格跟现有的 `t:'join'` / `t:'upgrade'` 一致：

- `{ t: 'auth', mode: 'register', user, pass }` → 成功回 `{ t: 'auth:ok', user, session, token, meta: { cores, totalCores, up, bestStage, bestKills, runs } }`；失败 `{ t: 'auth:err', msg: '用户名已存在' }`
- `{ t: 'auth', mode: 'login', user, pass }` → 成功同上；失败 `{ t: 'auth:err', msg: '用户名或密码不对' }`（别区分是哪个错）
- `{ t: 'auth', mode: 'session', session }` → 用已存的 session 自动登录，成功同上；失败 `{ t: 'auth:err', msg: '登录已过期' }`
- 没登录就发 `join`：直接回 `{ t: 'auth:err', msg: '请先登录' }` 并忽略这次 join
- 登录后入座再发 `{ t: 'meta', cores, totalCores, up, bestStage, bestKills, runs }`
- 客户端 → 服务端 `{ t: 'meta:buy', id: 'atk' }` → 回 `{ t: 'meta', ... }`（成功）或 `{ t: 'meta:err', msg: '晶核不够' / '已满级' }`（失败，客户端弹 toast）
- 客户端 → 服务端 `{ t: 'restart' }` → 按 1.5 的逻辑
- 全灭时服务端主动发 `{ t: 'runover', ... }`
- 失败尝试限流：同一个连接 10 秒内 `auth` 失败超过 5 次就断开，别让人拿脚本穷举密码

### 2.5 基地大厅与游戏模式

房间有两个阶段：`hub`（基地）和 `playing`（局内）。登录进来先在基地，不自动开打。

**基地里能做什么**

- 走两步、看看自己的角色（没有怪、不刷怪、不结算）
- 右侧常驻面板：账号名、晶核余额、六项升级（点了即时生效，买完立刻反映到下一次出生）、模式选择、准备按钮
- 关掉浏览器再回来，人还在基地，升级也在

**游戏模式**（房主选，其他人看结果）

| mode | 名称 | 规则 | 晶核倍率 |
|------|------|------|----------|
| standard | 标准 | Boss 每 10 关，数值同 v0.6.6 | ×1.0 |
| horde | 狂潮 | Boss 每 5 关；怪血 ×0.85；每关额度 ×1.25 | ×1.3 |
| onelife | 一命 | 没有复活：倒地即出局（观战到本局结束）；全灭结束 | ×1.5 |

- `BOSS_STAGE_EVERY` 现在是 `const` 从环境变量读的，改成每局开局时按 mode 设定的可变值 `bossEvery`（standard 10、horde 5、onelife 10），`stageIsBoss` 用它；环境变量 `BOSS_EVERY` 仍然能覆盖（给 8800 加速服留着）
- 倍率只作用在结算的 `cores` 上，向上取整：`Math.round(cores * mul)`
- 一命模式下倒地：`alive=false`、不复活，清关也不复活，等全灭结算

**准备与开始**

- 模式只能由房主选：非房主点模式按钮提示「房主决定模式」；房主换了模式，所有人的准备状态清零
- 每个人在基地点「准备」→ `ready = true`，开始按钮变亮；再点一次取消
- 当所有在线玩家 `ready` 且模式已选 → 服务端自动开局：`resetWorld()`、每人 `makePlayer` + `applyMeta`、`phase = 'playing'`、`stage = 1`，广播开局
- 单人：自己选了模式再点准备，立刻开始
- 局进行中有人登录/进来：直接进基地观战位，不下场、不刷怪；等下一局开始自动带上（`phase = 'hub'` 期间都可以随意进出）
- 结算后 `phase` 回到 `hub`，所有人的 `ready` 清掉

**协议**

- `{ t: 'hub' }` 由服务端在入座/阶段切换时主动下发：`{ phase, mode, readyMap: { id: bool }, hostId, canPick }`
- 客户端 `{ t: 'mode', mode: 'standard' }`（仅房主）→ 广播 `hub`
- 客户端 `{ t: 'ready', on: true }` → 广播 `hub`
- 阶段是 `playing` 时收到的 `ready` / `mode` 一律忽略

---

## 3. 客户端 UI

### 3.0 登录界面

- 开场面板从 `#join` 改成 `#login`：两个小 tab「登录 / 注册」、用户名输入、密码输入（`type="password"`）、「进入」按钮，下面一行错误提示
- 注册成功直接算登录成功，不用再输一遍
- 登录成功后**直接进基地**，不再有原来的昵称/「进入战场」面板：角色名就用账号名
- 启动时先看 `localStorage['rogue_session']`，有就发 `auth mode:'session'` 自动登录，失败才显示登录面板
- 登录成功后把服务端下发的 `token` 写进 `localStorage['rogue_token_v1']`，再走原来的 join 流程
- 断线重连逻辑不动：重连时用 session 自动登录，不用弹面板

### 3.1 基地主界面（右侧面板）

- 登录后先进基地：左边 canvas 是基地场景（见 3.4），**右侧一条竖排面板常驻**，不是弹窗：
  - 顶行：`用户名`、`晶核 120`、`累计 340`、`最佳 18 关`
  - 中间：六行升级项——图标 + 名称 + `Lv.2 / 10` + 效果一句话 + 价格 + 「升级」按钮（余额不够或满级置灰）
  - 下面：模式三选一（标准 / 狂潮 / 一命），当前模式高亮；非房主点了弹 toast「房主决定模式」
  - 底部：「准备」按钮（准备后变「取消准备」），房主额外显示一行当前模式说明
  - 模式没选时「准备」置灰，提示「先选模式」
- 面板走 DOM，不碰 canvas；样式加在 `public\style.css` 里，跟现有 panel 风格一致（深紫底、圆角、细边框）
- 窄屏（手机竖屏）：右侧面板改成底部抽屉，点按钮展开/收起，别挡住操作

### 3.2 结算面板

- 新 overlay `#runover`：标题「本局结束」、到达第 N 关、击杀 X、Boss Y、获得晶核 +Z（累计 W）、「回基地」按钮。
- 显示时禁用移动输入，画面继续渲染；点「回基地」后 `#runover` 关掉，右侧基地面板重新亮起。

### 3.3 观战提示

- 我 `!alive` 时 `#deadnote` 显示「倒地 · 观战中 · 队友清掉本关后复活」，并带一个「还活着：名字」的小字
- 一命模式里改成「倒地 · 本局出局，等队友打完」
- 全灭结算时把 `#deadnote` 藏起来，别跟结算面板叠着

### 3.4 基地场景

- `phase === 'hub'` 时服务端不刷怪、不结算，客户端画一个简单基地：圆形平台、几盏灯、玩家能移动（脚下一圈光），不显示血条/经验条/关卡文字
- 玩家名字牌照常显示；房主头上加皇冠（跟名单里一致）

### 3.5 设置按钮与视野调节

手机横屏时视野太小，看不着怪，加个设置和视野滑块。纯客户端改动，服务端不用动。

- 把 `public\game.js:12` 的 `const Z = 1.15;` 改成 `let Z = 1.15;`，新增 `const Z_MIN = 0.6, Z_MAX = 1.7, Z_DEF_TOUCH = 0.85, Z_DEF_DESK = 1.15;`
- 新增 `applyZoom(v)`：`Z = Math.min(Z_MAX, Math.max(Z_MIN, v))`，写 `localStorage['rogue_zoom']`，更新面板上的 `0.85×` 字样；不用重开连接、不用重来，`w2s` 和视口剔除（game.js:92、:771-772）都实时跟着变
- 启动时读 `localStorage['rogue_zoom']`，没有就按设备给默认值：`IS_TOUCH`（game.js:650-651）为真用 0.85，否则 1.15；读取放在 `initTouch()`（:653）之后，因为默认值依赖 `IS_TOUCH`
- `public\index.html` 加一个齿轮按钮 `#setbtn`（`⚙`），和 `#copybtn` / `#mutebtn` / `#pausebtn` 放同一组，样式照抄它们；不要占用 `Esc`（已经是暂停）
- 点齿轮开 `#setbox`（DOM 面板，`hidden` 切换）：
  - 标题「设置」，一行「视野」：`远 ← [滑块] → 近`，滑块 `min=0.6 max=1.7 step=0.05`，右侧实时显示 `0.85×`
  - 滑块往左 = Z 变小 = 视野拉远；往右 = 拉近、角色变大
  - 一行「恢复默认」按钮；右下「关闭」，点面板外也能关
  - 面板不暂停游戏，开着也能继续走位；窄屏面板占 88% 宽、居中，别盖住血条
- 默认值改动的风险点：`Z` 从 const 变 let 后，任何在模块顶层就依赖 `Z` 的常量（比如按 Z 预计算的值）都要改成调用时现算——检查一遍 `game.js` 里所有 `Z` 的用法，都是绘制/坐标转换里现用，没问题
- `const YS = 0.8`（:13）不动，它管的是 2.5D 斜度，不是视野

---

## 4. 验收（必须给出可复核的数字）

1. `node --check server.mjs`、`node --check public\game.js` 都过。
2. 单人本地（8799 副本）：登录后**先落在基地**、不刷怪；选「标准」点准备 → 立刻开局进第 1 关；撞怪致死 → 收到 `runover`，`cores` 符合 `stage*4 + bossKills*12 + floor(kills/5)`；点「回基地」后回到基地、血满、玩家能走动
3. 双机器人（可用 `tools\_twobot.mjs` 改）：A 倒地 → 不复活；B 清掉本关 → A 复活，且 A 增加的 `exp` 等于 `round(0.7 * B.stageExp)`（在报告里贴出两边数字）
4. 准备流程：两人都在基地时，一个点准备另一个不点 → 不开局；两个都点 → 自动开局；房主换模式 → 两人 `ready` 都被清掉；非房主改模式被拒
5. 模式：`horde` 下第 5 关、第 10 关是 Boss 关，怪血约 ×0.85，结算 `cores` 是标准的 1.3 倍（贴出数字）；`onelife` 下倒地不复活、直接等全灭，`cores` ×1.5
6. 局中新人：一局打到第 5 关时第三个人登录进来 → 落在基地、不下场、`players` 里没有他参战的角色，下一局开始自动带上
7. 存档：`data\accounts.json` 生成、服务重启后同账号登录能读回、`cores` 与 `up` 不变；文件里搜不到明文密码
8. 购买：余额 30 买 `atk`（25）成功；余额 10 买失败；`up.atk=10` 再买失败
9. 注册/登录：重名注册被拒；密码错被拒；正确登录返回 `auth:ok` 且带 meta；会话在服务重启后仍能自动登录（session 写盘）
10. 同账号两台"设备"（两个 node 客户端，各自本地 token 不同）：先登录的用账号 `lastToken`，后登录的接管同一个角色，`players.size` 不增加；两台设备上 `cores`/`up` 一致
11. 联机两个不同账号：局外加成只作用各自角色，互不影响
12. 设置与视野：桌面拖滑块从 0.6 到 1.7，画面缩放明显变化；刷新页面后 `Z` 保持上次的值；手机横屏默认是 0.85，齿轮点开、滑块拉到 0.7 能看见更多怪；`node --check public\game.js` 过
13. v0.6.6 → **v0.7.0**：`public\game.js` 的 `VER`、`public\index.html` 的 `#ver` 都改。

---

## 5. 禁改清单

- 不碰 8731、不重启线上；测试服端口自己起 8799/8800。
- 不动 `boss` 的生成/伤害公式、不动 `stageDmg`、不动卡池权重（v0.6.6 刚定的，别回滚）。
- `stageNeedFor` 的基数 `10 + (stage - 1) * 2` 不动；只允许按 mode 乘倍率（horde ×1.25），别顺手改基数。
- 不加 npm 依赖；存档和密码哈希只用 `node:fs` + `node:crypto`，不许引第三方登录/加密库
- 登录凭据（密码、hash、session）不许写进日志，也不许出现在 `client-*.log` 里
- `public\index.html` / `game.js` / `style.css` 里的中文**只用编辑工具写 UTF-8**，不要用 PowerShell 的 `Set-Content` 写中文（会乱码，之前踩过）。
- 客户端别每帧写 DOM，基地/结算面板打开时再更新。

---

## 6. 实施顺序（建议，不强制）

按「改坏了最容易回滚」的顺序来，每项独立可验：

1. **纯客户端** 3.5 视野滑块 → 不依赖服务端，改完立刻真机看
2. **服务端骨架** 2.5 的 `mode` / `bossEvery` / `phase` / `ready` / hub 广播 → 先不登录也能本地跑通
3. **账号与存档** 2.2 + 2.4 的 auth → 客户端 `#login`（3.0）
4. **局内** 1.1 取消自动复活 + 1.2 观战 + 1.3 清关复活
5. **全灭** 1.4 + 1.5 回基地 + `#runover`（3.2）
6. **局外升级** 2.3 + 3.1 右侧面板
7. **收尾** 3.4 基地场景、3.3 文案、版本号 v0.7.0

每步 `node --check` 过、8799 起一次自测，然后 append 报告；任一步失败先回滚这一步再往下。

## 7. 测试脚本

- `tools\_twobot.mjs` 已有，改成能传「账号名 + 模式」的版本；不要为测试给 `server.mjs` 加 exports
- 新增 `tools\_meta_test.mjs`：无头客户端依次跑 注册 → 登录 → 准备 → 打死几只怪 → 自杀 → 收 `runover` → 回基地 → 买 `atk`，断言并打印 `PASS/FAIL`：
  - `cores === stage*4 + bossKills*12 + floor(kills/5)`
  - 买完 `meta.up.atk` 加 1、`meta.cores` 减掉正确价格
  - 用同一 session 重连能自动登录；乱 session 得到 `auth:err`
  - 重名注册被拒、错密码被拒
- 8799 跑 standard；8800 用 `BOSS_EVERY=2` 顺便验 horde（Boss 每 5 关）
- `_audit_server.mjs` / `_fast_server.mjs` 每次改完 `server.mjs` 都要用 `tools\_mk_audit.mjs` / `tools\_mk_fast.mjs` 重新生成，报告里贴三份文件的 sha256

## 8. 边界与安全

- 用户名 trim 后再校验，拒绝空、空格、控制字符；密码 4~32 且 trim 后算长度
- `meta:buy`：未知 id / 负数 / 非整数一律回 `meta:err`，不许抛异常把连接打挂；连点两次按「第二次已经是新等级的价格」算，余额不够就拒
- 同一账号两个连接：只保证「不会出现两个角色」（后登录接管 `lastToken`），被顶下来的旧连接购买一律回 `meta:err: 账号已在别处登录`，别做双向同步
- `runover` 只结算一次：加 `runEnded` 标志，同一帧里多人同时倒也只发一遍；重复 `restart` 幂等
- 阶段隔离：`playing` 里收到的 `ready`/`mode`/`meta:buy` 一律回错误或忽略，别让局中改存档
- `accounts.json` 只放 `data\`，别写进 `public\`；日志和 `client-*.log` 里不许出现密码、hash、session
- 不做反作弊校验：朋友间联机，别为了防假客户端把自己绕进死路

## 9. 回滚与留痕

项目没有 git，所以：

- 动 `server.mjs` 之前先 `Copy-Item server.mjs tools\_bak\server.v066.mjs`；客户端三个文件同样备份到 `tools\_bak\`（目录不存在就建）
- 每步完成后把当时版本存成 `tools\_bak\server.stepN.mjs`，报告里写清文件名
- 一项自测不过、25 分钟内修不好，就 `Copy-Item` 回滚该项，报告写「已回滚 + 原因」，接着做下一项，别死磕
- 收尾时留一份 `server.v070.mjs` 供日后对比，`tools\_bak\` 里的东西不许删线上的任何文件

## 10. 报告格式（`tools\WORKBUDDY-报告-6.md`）

每项一节，标题用任务单里的编号：

```
## 3.5 视野滑块
- 状态：通过 / 跳过 / 回滚
- 改动：public\game.js:12-40、public\index.html:33、public\style.css:520
- 验证：node --check 过；桌面 0.6→1.7 拖动正常，刷新后仍是 0.85（附实际读数）
- 风险 / 未覆盖：手机真机没点，只按 IS_TOUCH 逻辑判断
```

最后一节 `## 总结`：通过 N 项、跳过 M 项、各自原因、遗留 TODO、`server.mjs` / `_audit_server.mjs` / `_fast_server.mjs` 三份 sha256。
