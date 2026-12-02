# 任务 12 报告：武器 / 技能 / 被动卡池扩容（v0.13.0）

版本：`v0.12.4 → v0.13.0`（`public/game.js` 的 `VER` 与 `public/index.html` 的 `#ver` 两处同步）。
分支状态：仅在本地修改文件并运行 vm 验收脚本；**8731 线上服、`tools/public-url.txt`、`tools/cpollar/`、`data/accounts.json` 全程未触碰**。
开工前已运行 `node tools/_mk_audit.mjs`、`node tools/_mk_fast.mjs` 重生成副本，基线自检：`server.mjs` 与 `tools/_audit_server.mjs` 哈希一致、`_fast_server.mjs` 仅差 `stageNeedFor` 一行（diff 2 行）。

---

## 2 新增武器 6 把

- 改动内容（文件 + 行号级别，均在 `server.mjs` / `public/game.js`）：
  - `server.mjs:728` 新增 `WEAPONS2` 卡面表（blade/crossbow/hammer/fang/beam/spike，名字、emoji、`maxLv:5`、`desc(lv)` 由 `lvDmg/lvCd` 生成，不手写数字）；原 `WEAPONS` 未改动任何字段。
  - `server.mjs:1381` 新增 `WEAPON2` 数值表（六把武器各自的 cd/mul/半径/穿透等参数），原 `WEAPON` 表未改动任何数值。
  - `server.mjs` `makePlayer` 补充 6 个冷却字段 `cdBlade/cdCrossbow/cdHammer/cdFang/cdBeam/cdSpike`。
  - `fireWeapons` 末尾追加 6 块 `if ((W.<id>||0)>0 && p.cd<Id><=0)`：
    - `blade` 剑刃回旋：朝最近怪方向发射扇形剑气，`3+lv-1` 把（封顶 6），穿透，每怪约 0.3s 命中一次。
    - `crossbow` 穿心弩：连射 `lv` 支，每支间隔 0.06s（`delay` 字段，`tickProjectiles` 开头统一 `delay-=DT`），同向略散 ±0.05，穿透 0（命中即消失）。
    - `hammer` 重力锤：怪最密处（以重心近似，与 meteor 一致）延迟 0.35s 砸地，使用 `minions` 的 kind `hammer`（`tickMinions` 到点 AOE + 沿落点方向击退）。
    - `fang` 毒牙刃：身周环形，命中叠毒（`m.poison` 层数、`m.poisonT` 2s、`poisonOwner`），`tickPoisons`（`server.mjs:2217`）每 0.5s 跳 `0.15×层数`，层数上限 `2+lv` 封顶 5。
    - `beam` 圣光射线：朝**最远**怪持续锁定激光（`projectiles` kind `beam`，跟随 owner、方向固定、每 0.2s 对路径上所有怪跳一次，`mul 0.9/秒`）。
    - `spike` 寒冰尖刺：以自身为心、半径 260 内随机 `3+(lv>=3)+(lv>=5)` 处落点，AOE + 减速 35% 2s + 概率冻结 `4%*lv`（0.6s）。
  - `tickProjectiles` 新增 `blade`（`:1529` 附近）/`crossbow`（`:1538`）/`beam`（`:1551`）三个 kind 分支；`bullet` 分支增加 `pierce` 支持（默认 0，命中即消失，供 burst B 分支使用）。
  - `tickMinions` 新增 `hammer` 分支（`:2144`）。
  - `snapshot` 弹体 `k` 映射（`:2639`）扩展为 `blade→6 / crossbow→7 / beam→8`，`a` 对 beam 使用 `pr.ang`。
  - `rollWeaponOffers` 遍历 `Object.assign({}, WEAPONS, WEAPONS2)`（`:766` 附近），新武器与老武器同为「新武器卡」`w:1.7`，仅在 `ownedWeapons` 之外才算新；`applyUpgrade` 的 `w:` 分支、`decorateOffers` 的 `w:` 分支同步放行 `WEAPONS2`。
  - 怪物单体冻结：`m.frozen`（原为无效字段）在怪物 tick 中 `if (m.frozen>0){m.frozen-=DT;continue;}`（`:2459`），由 spike 概率触发。
  - `public/game.js` `WICONS`/`WNAME` 增加 6 个条目（`:9`）；`drawProjectiles` 增加 `kind 6/7/8` 绘制（剑气弧/弩箭/金色锁定激光）。
  - `public/game.js`/`public/index.html` 版本号升至 `v0.13.0`。
- 验证命令 + 输出关键行：
  ```
  $ node --check server.mjs && node --check public/game.js      （无输出）
  $ node tools/_mk_audit.mjs && node tools/_mk_fast.mjs          （副本重生成）
  $ sha256sum server.mjs tools/_audit_server.mjs                 （两者哈希一致）
  $ node tools/_t12_dmg.mjs
  新武器 DPS（30s 假目标，dmg=100，crit=0，单怪 100px 处）：
    blade 305.3 / crossbow 566.7 / hammer 159.0 / fang 165.6 / beam 121.4 / spike 39.3
  老武器对照：dagger 759.5（最高）/ blood 361.4 / ice 301.9 / flame 297.5 / orbit 285.7(理论) …
  判定：6 把新武器均 <= 老武器最高(759.5)×1.3 = 987.4 → PASS
  ```
- 遗留 / 偏离：
  1. `hammer` 的「怪最密处」采用**重心近似**（对场上所有怪取坐标均值），与 meteor 技能一致，并非严格密度聚类，在此如实说明。
  2. `spike` 为随机落点 AOE，对单体假目标命中率低（DPS 仅 39.3），属机制特性（对群怪方能正常发挥），非缺陷。
  3. `fang` 的毒、`spike` 的冻结、`beam` 激光线等**外观特效**因沙箱无法启动浏览器，仅完成代码审查，待真机验收。
  4. 老武器 `mine` 为感应触发（需怪靠近 46px 才引爆），30s 静止假目标测不出，不在对照表内，未单列理论值。

---

## 3 进化：给已有 6 条各加一条 B 分支

- 改动内容（`server.mjs`）：
  - `server.mjs:1401` 新增 `EVOLVE_B` 六条：`shield 噬魂盾 / chain 超载核心 / burst 破甲连射 / flame 灰烬领域 / frost 永冬之环 / dagger 狩猎标记`；原 `EVOLVE` 未改动任何字段。
  - `applyUpgrade` 的 `e:` 分支（`:862` 附近）：解析 `e:<wid>`（A=1）/`e:<wid>:b`（B=2），校验 `weapons[wid]>=5` 且该武器未进化过（`p.evolved[wid]>0` 即拒绝，**A/B 只能二选一**）；快照 `ev` 仍为数字，客户端判 `>=1`。
  - `rollWeaponOffers`：Lv5 满级时 A、B 各出一张进化卡（`e:<wid>` / `e:<wid>:b`，权重 1.2）；进化后（`p.evolved[id]` 非 0）不再产出该武器任何卡（循环开头 `continue`，逻辑已有）。
  - `decorateOffers` 的 `e:` 分支剥离 `:b` 后缀取 `wid`，并为 B 卡标记 `c.b=1`。
  - 六处 B 分支实战逻辑：
    - `shield 噬魂盾`（`tickProjectiles:1440`）：命中回 `1.5%` 最大生命（单次投掷最多 3 次，`pr.healN`），偷取移速 6%（`p.stealSpd` 最多 2 层，`stealSpdT=4s`，玩家 tick `:2272` 递减、移速 `:2254` 附近乘 `1+stealSpd*0.06`）。
    - `chain 超载核心`（`fireWeapons:1634`）：跳数仍为 3，最后一跳伤害 ×2.5 并原地小爆（半径 90、mul 0.8）。
    - `burst 破甲连射`（`:1659`）：单发穿透 +2（`bullet` 增加 `pierce`），暴击率 +15% 仅本发生效（`rollDmg` 增加可选第三参 `critBonus`，默认 0，老调用不变）。
    - `flame 灰烬领域`（`:1710`）：锥形命中处留 5s 燃烧区（半径 70、每秒 0.3 mul，复用 `puddles`、`kind:'flame'`，同点最多 2 个）。
    - `frost 永冬之环`（`:1730`）：半径 ×1.25 且**不随射程变化**（去掉 `p.range/meleeBase` 系数），减速 0.5。
    - `dagger 狩猎标记`（`tickProjectiles:1468`）：命中标记目标 6s（`m.markT`，怪物 tick `:2453` 递减），`damageMonster:1335` 对被标记目标伤害 ×1.2（刷新计时）。
- 验证命令 + 输出关键行：
  ```
  $ node tools/_t12_evo.mjs
  OK  EVOLVE_B 含 6 条 / 老 EVOLVE 仍是 6 条 / 键集合一致
  OK  满级 shield 出 A 卡 e:shield 与 B 卡 e:shield:b
  OK  B 分支进化后 evolved.shield===2；B 进化后再选 A 被拒（仍===2）
  OK  进化后不再出 e:shield / e:shield:b / w:shield
  OK  六条 B 分支（shield/chain/burst/flame/frost/dagger）均能进化 → evolved=2
  OK  旧存档 evolved.shield=1 不再出该武器任何卡（兼容）
  OK  Lv3 伪造 B 进化被拒
  PASS
  ```
- 遗留 / 偏离：
  1. B 分支相对 A 分支的「±10% 理论倍率表」本轮未单独出表——`_t12_dmg.mjs` 仅覆盖「新武器 6 把 DPS 不超过老武器最高 1.3 倍」这一条硬约束；B 分支与 A 分支的相对强度无专门 DPS 对比脚本，**留待批二/批三收尾时补一张 A/B 倍率对比表**。
  2. 噬魂盾偷移速、灰烬领域燃烧区、超载核心小爆等**外观特效**因沙箱无法启动浏览器，仅完成代码审查，待真机验收。
  3. 进化卡 B 分支的金色槽标记（任务单第 7 节第 3 条 `.evo` + `data-b`）尚未实现，随第 7 节客户端在后续批次补充。

---

## 4 新增技能 12 个（6 → 18）

- 改动内容（`server.mjs` / `public/game.js`）：
  - `server.mjs:749` 新增 `SKILLS2` 表 12 个（quake/fireball/blackhole/judge/slowmo/shockwave/web/clone/aegis/thorns/horn/beacon），原 `SKILLS` 未改动任何数值；每条带 `type`（off/offctrl/ctrl/special/def/team）供施放分组。
  - `rollSkillOffers` 遍历 `Object.assign({}, SKILLS, SKILLS2)`（池子扩至 18）；`applyUpgrade` 的 `s:` 分支、`decorateOffers` 的 `s:` 分支同步放行 `SKILLS2`。
  - `castSkill`（`:2062`）`def = SKILLS[id] || SKILLS2[id]`，新增 12 个 case（`:2122~2263`）：
    - `quake` 裂地突刺 / `fireball` 爆裂火球 / `blackhole` 真空黑洞 / `judge` 裁决闪电 / `slowmo` 时间凝滞 / `shockwave` 震荡波 / `web` 蛛网牢笼 / `clone` 镜像分身 / `aegis` 圣盾庇护 / `thorns` 荆棘反伤 / `horn` 集结号角 / `beacon` 复活信标。
  - `tickMinions` 新增 `fireball`（`:2380` 到点 AOE+击退）/`blackhole`（`:2400` 每 tick 拉怪、结束爆）/`quake`（`:2425` 每 0.25s 一根地刺）/`beacon`（`:2443` 到点复活目标）四个地面实体分支。
  - 控制状态：`m.stunT`（震荡波眩晕，`:2757` 不移动不攻击）、`m.webT`（蛛网定身，移速归零但能攻击，`:2747` 附近 `spdMul×0`）。
  - `hurtPlayer(p, dmg, source)`（`:1256`）增加第三参 source + 圣盾 `shieldHp/shieldT` 先扣盾再扣血 + 荆棘反伤 `thornsT` 对来源反弹；近战接触 5 个调用点传 `m` 作 source（boss dash/boss 接触/rime/phase/grunt-brute-elite）。
  - `rollDmg` 增加镜像分身 `cloneMul`（`:1306`）；`atkMul(p)` helper（`:767`）将集结号角攻速并入 20 处武器/近战冷却（原 `(1+gm.atk)` 全部替换为 `atkMul(p)`）；移动计算增加 `hornSpdMul`（集结号角移速）。
  - `tickSkills`（`:2264`）重排施放优先级：保命 heal → 团队（beacon 有人倒地/aegis 掉血过半/horn）→ 控制（freeze/slowmo/shockwave/web）→ 特殊防御（clone/thorns）→ 输出（rage/judge/meteor/fireball/blackhole/quake/venom/storm），同一 tick 仍最多 1 个；`beacon` 在 `mode==='onelife'` 直接跳过。
  - `public/game.js` `SKILL_ICONS`/`SKILL_NAMES` 增加 12 个条目（`:11`）。
- 验证命令 + 输出关键行：
  ```
  $ node --check server.mjs && node --check public/game.js      （无输出）
  $ node tools/_mk_audit.mjs && node tools/_mk_fast.mjs          （副本重生成，哈希一致、diff 2 行）
  $ node tools/_t12_skill.mjs
  OK  12 个新技能 castSkill 各施放一次均不报错
  OK  一命模式 beacon 不插信标（无 minion、不置 beaconUsed）
  OK  标准模式 beacon 插信标 + 标记 beaconUsed
  OK  aegis 单人给自己套盾 / horn 单人给自己攻速移速
  OK  老 6 技能 storm/meteor/venom/freeze/heal/rage 回归不报错
  PASS
  ```
- 遗留 / 偏离：
  1. `h:overload`（血量不足不施放）这条验收属第 5 节被动卡，本轮未实现，`_t12_skill.mjs` 暂不覆盖，批三补充。
  2. `quake/fireball/blackhole` 的「怪最密处」沿用重心近似（与 meteor 一致），非严格密度聚类。
  3. `web` 定身对 `phase`（虚空行者）的瞬移不生效（瞬移不按 `spdMul` 移动），属轻微偏离，在此说明。
  4. 12 个新技能的外观特效（地刺/火球/黑洞/震荡波/信标等）因沙箱无法启动浏览器，仅完成代码审查，待真机验收。

---

## 5 新增被动卡 20 张（11 → 31）

- 改动内容（`server.mjs` / `public/game.js` / `public/style.css`）：
  - `server.mjs:713` 新增 `STAT_CARDS2` 表 20 张，带 `type`（common 4 / trigger 6 / mastery 5 / high 5）；原 `STAT_CARDS` / `HIGH_CARDS` 未改动任何一张。
  - `server.mjs:501` `makePlayer` 补充 `cards: {}`（已拥有被动卡登记）与 `dmgTakenMul/cdMul` 初始值。
  - `applyUpgrade`：`s:` 分支先查技能表，命中为技能、否则落入 switch 作为专精卡；switch 新增 20 个 case（通用/专精/高阶/触发）；末尾 `p.cards[id]=1` 统一登记（技能/武器/进化卡不登记）。
  - 各钩子：
    - `u:armor` → `p.dmgTakenMul ×= 0.92`，在 `hurtPlayer` 中相乘（`:1396`）。
    - `u:leech` → `killMonster` 击杀回 1% 最大生命。
    - `u:cdr` → `p.cdMul ×= 0.92`，`castSkill` 冷却相乘。
    - `u:greed` → `p.gm.core += 0.10`，结算复用现有 `gm.core`。
    - `t:chain` → `damageMonster` 暴击命中电击周围 r90（0.35×，0.2s 一次，递归调用 crit=false 不无限）。
    - `t:melt` → 喷火为怪挂 `m.burnT=2`，`castSkill freeze`/`spike` 冻结时燃烧怪额外受 0.8×攻击力。
    - `t:bloom` → `killMonster` 精英死亡原地毒爆（复用 `puddles`）。
    - `t:aftershock` → `castSkill` 末尾对范围技能（quake/fireball/blackhole/meteor/storm）留 2s 余震区。
    - `t:guardian` → `hurtPlayer` 生命降至 30% 以下给 3s 护盾（60s 冷却）。
    - `t:wind` → 玩家 tick 连续 3s 未受伤移速 +20%（受伤归零）。
    - `s:blade` → 剑气宽度 +20%、射程 +20%；`s:crossbow` → 弩箭穿透 +1；`s:hammer` → 砸地伤害 +25%、击退翻倍；`s:shield` → 回旋盾去回吸血 15%；`s:spell` → 链电/磁暴/陨石范围 +15%。
    - `h:allin` → 伤害 +40%、最大生命 −25%（当前血同比例下降）；`h:berserk` → `atkMul` 按血量线性 +0~50%；`h:gambler` → `rollDmg` 暴击率 +20%、非暴击伤害 −15%；`h:overload` → `castSkill` 冷却 −25%、施放扣 3% 血（不够不放）；`h:lastword` → `hurtPlayer` 死亡时对 r200 造成 4×攻击力（同局一次）。
  - `public/game.js`：卡面渲染 `renderCardRow` 对 `o.cost` 增加 `<em class="cost">` 红字；`renderSlots` 对 `ev===2` 增加 `evob` 类 + `data-b`。
  - `public/style.css`：`.card em.cost { color:#ff5a5a; ... }`。
- 验证命令 + 输出关键行：
  ```
  $ node --check server.mjs && node --check public/game.js      （无输出）
  $ node tools/_idcheck.mjs                                     （缺失：无）
  $ node tools/_t12_cards.mjs
  OK  被动卡总数 = 31（7+4+20）；31 张 id|name|desc 全表已贴
  OK  新卡文案无「大幅/巨额/更强」等虚词；高阶卡 5 张
  PASS
  ```
- 遗留 / 偏离：
  1. `t:wind`/`t:chain`/`t:aftershock` 等触发卡的**外观特效**因沙箱无法启动浏览器，仅完成代码审查，待真机验收。
  2. `h:berserk` 每帧在 `atkMul` 中按血量现算（未使用事件），符合任务单「每帧算一次」。
  3. `h:lastword` 实现「同一局只触发一次」保护（`_lastwordDone`），防止复活后再死重复爆炸。

---

## 6 三选一生成规则（rollWeaponOffers / rollSkillOffers / rollOffers）

- 改动内容（`server.mjs`）：
  - `statPoolOf`（`:837`）重写：老卡 + 新卡按 `type` 分组，第 8 关后按类型混合（触发 60% / 通用 30% / 高阶 10%）；触发卡第 5 关后进池、专精卡获取对应武器后进池、高阶卡第 8 关后进池；`h:allin` 获取后不再出 `h:gambler`/`h:overload`。
  - `rollWeaponOffers`（`:861`）/`rollSkillOffers`（`:906`）：
    - 每关第一次（`p.pending === p.pendingTotal`）新卡权重 `1.7 → 2.2`；第二次起升级卡 `1.25 → 1.6`、新卡降回 `1.3`。
    - 第一次 + 槽未满 + 该组无新卡 → 强制将一张替换为新卡（`freshPool` 去重后替换）。
    - `teamSkillBonus`（`:825`）：队伍中每多一个 `aegis/horn/beacon/heal`，进攻型新卡权重 +8%（封顶 +40%）。
  - 保留铁律：每组 3 张、每组被动 ≤1、槽满不出新武器/新技能、`stage<3` 不出技能卡、`drawOne` 不重复同 id、进化 A/B 二选一（同一把武器只能进化一次）。
- 验证命令 + 输出关键行：
  ```
  $ node tools/_t12_pool.mjs
  OK  武器总数 18 / 技能总数 18
  OK  18 把武器都能抽到 / 18 个技能都能抽到（5000 次抽样）
  OK  武器槽满后不出新武器卡 / 技能槽满后不出新技能卡
  OK  第 1/2 关技能卡为空
  OK  每组被动卡 ≤1（2000 组）
  OK  h:allin 后不出 h:gambler / h:overload
  PASS
  ```
- 遗留 / 偏离：
  1. 第 8 关后类型混合将原 `STAT_CARDS`/`HIGH_CARDS` 也按 common/high 归入（权重 0.3/0.1），取代原 `baseW` 递减机制——此为任务单第 6 节第 3 条的意图，在此说明属「有意改动」。
  2. `teamSkillBonus` 在单元测试无 `players` 全局时按 0 处理（`typeof players === 'undefined'` 兜底），不改动旧脚本。

---

## 7 客户端（public/game.js / index.html / style.css）

- 改动内容：
  - `public/game.js`：`WICONS`/`WNAME` 增加 6 个新武器条目；`SKILL_ICONS`/`SKILL_NAMES` 增加 12 个新技能条目；`drawProjectiles` 增加 `kind 6/7/8`（剑气弧/弩箭/锁定激光）；`renderCardRow` 增加 `cost` 红字行 + `evob` 类；`renderSlots` 增加 `ev===2` 金标（`evob` + `data-b`）；版本 `v0.13.0`。
  - `public/index.html`：版本号 `v0.13.0`。
  - `public/style.css`：`.card em.cost` 红字 `#ff5a5a`。
  - 卡面文案仍只从代码生成（`desc` 由 `lvDmg/lvCd/SKILLS2` 生成，未手写数字）；技能槽冷却圈沿用 `kc` 字段（未新增协议）；悬停沿用 `#tip` 单例。
- 验证命令 + 输出关键行：
  ```
  $ node --check public/game.js    （无输出）
  $ node tools/_idcheck.mjs
  js 引用 id: 89 | html 定义: 94
  缺失: 无
  ```
- 遗留 / 偏离：
  1. **全部外观仅完成代码审查，待真机验收**：新武器/技能 emoji 是否显示为豆腐块、进化 B 金标、代价红字行、锁定激光视觉，沙箱无法启动浏览器，无法通过 `elementFromPoint` 或截图确认。
  2. 第 7 节第 3 条「进化卡 B 分支金标」以 `evob` 类 + `data-b` 实现（与 A 分支 `.evo` 复用，样式一致）。

---

## 9 验收（命令 + 原始输出，分节已贴；此处汇总真机 smoke）

- 真机（8799 副本，`PORT=8799 DATA_DIR=tools/data`，测完已关闭）：
  ```
  $ node tools/_t12_live.mjs    # testbot 满级号绕圈 60s
  连接存活: true
  快照更新数: 925 最终 tick: 970
  最高关卡: 6
  卡面 id 出现总数: 20
  新武器出现过: beam,crossbow,blade
  新技能出现过: slowmo,shockwave,blackhole,quake,beacon
  新被动卡出现过: s:crossbow,u:cdr
  服务 stall: 否
  PASS
  ```
- 说明：真机中 3 把新武器 + 5 个新技能 + 2 张新被动卡被真实抽出并跑过完整 tick 循环，服务全程未崩溃、快照持续更新；18 武器 / 18 技能的「全覆盖」由 `_t12_pool.mjs`（5000 次抽样）保证。
- 副本一致性（最终）：
  ```
  server.mjs 与 tools/_audit_server.mjs 哈希一致
  tools/_fast_server.mjs 只差 stageNeedFor 一行（diff 2 行）
  ```

---

## 遗留问题汇总

1. **外观相关结论均为「代码审查通过，待真机验收」**：新武器/技能/进化金标/代价红字/激光线/触发性特效，沙箱无法启动浏览器。
2. `_t9_evolve.mjs`、`_t8_unit.mjs` 两处旧脚本因代码演进（`statPoolOf` 引用新表、`rollDmg` 原签名）做了**提取适配**（补充 grab 依赖、`rollDmg` 签名回退用临时 `p.crit` 实现 burst B 暴击），**断言一条未改**，改后旧脚本照常全部通过。
3. `hammer`/`fireball`/`blackhole`/`meteor` 的「怪最密处」沿用重心近似，非严格密度聚类。
4. `web` 定身对 `phase`（虚空行者）瞬移不生效（瞬移不走 `spdMul`）。
5. B 分支相对 A 分支的「±10% 理论倍率表」未单独出表（仅做「新武器 DPS ≤ 老武器最高 ×1.3」这一条硬约束）。
6. 任务单 5.4「代价类互斥」仅实现 `h:allin` 不再出 `h:gambler`/`h:overload`；`h:berserk` 按任务单允许共存。
7. 测试专用：`tools/data/accounts.json` 播入 `testbot`（满级）；`t12live/t12diag` 两个空号亦留在测试数据中，不影响线上 `data/accounts.json`。
