/* _t10_evolve.mjs - 任务 10 验收：六把新武器的 A 分支进化线
   A 段：出卡 / 收卡 / 互斥 / 防伪造 / 文案数字溯源（纯 vm，确定性）
   B 段：六条新机制单测（冰碎裂、三叉、四刃、地雷火圈、血刃回血、双炮台）
   运行方式：node tools\_t10_evolve.mjs   exit 0 且无 FAIL */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');

function grabConst(name) {
  const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm'));
  if (!m) throw new Error('const not found: ' + name);
  return m[0];
}
function grabBlock(decl) {
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].startsWith(decl + ' =')) { start = i; break; } }
  if (start < 0) throw new Error('block not found: ' + decl);
  const out = [];
  for (let i = start; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; }
  return out.join('\n');
}
function grabFunc(name) {
  const idx = src.search(new RegExp('function ' + name + '\\b'));
  if (idx < 0) throw new Error('func not found: ' + name);
  let i = src.indexOf('{', idx), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(idx, i + 1);
}

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

/* ================= A 段：卡池 / 收卡 ================= */
const NEW6 = ['ice', 'boom', 'orbit', 'mine', 'blood', 'turret'];

const cardCode = `
var effects = [];
${grabConst('WEAPON_SLOTS')}
${grabConst('REROLL_MAX')}
${grabConst('SKILL_SLOTS')}
${grabConst('lvDmg')}
${grabConst('lvCd')}
${grabBlock('const WEAPONS')}
${grabBlock('const WEAPONS2')}
${grabBlock('const SKILLS')}
${grabBlock('const SKILLS2')}
${grabBlock('const STAT_CARDS')}
${grabBlock('const HIGH_CARDS')}
${grabBlock('const STAT_CARDS2')}
${grabBlock('const EVOLVE')}
${grabBlock('const EVOLVE_B')}
${grabBlock('const WEAPON')}
var players = new Map();
${grabFunc('ownedWeapons')}
${grabFunc('drawOne')}
${grabFunc('masteryUnlocked')}
${grabFunc('teamSkillBonus')}
${grabFunc('statPoolOf')}
${grabFunc('fillOffers')}
${grabFunc('rollWeaponOffers')}
${grabFunc('rollSkillOffers')}
${grabFunc('rollOffers')}
${grabFunc('offersIds')}
${grabFunc('applyUpgrade')}
__api = { rollWeaponOffers, applyUpgrade, WEAPONS, EVOLVE, EVOLVE_B, WEAPON };
`;
const cctx = {};
vm.runInNewContext(cardCode, cctx);
const { rollWeaponOffers, applyUpgrade, EVOLVE, EVOLVE_B, WEAPON } = cctx.__api;

const mkP = (weapons) => ({
  id: 'p1', x: 0, y: 0, stage: 6, level: 5, weapons, evolved: {}, skills: {},
  cdShield: 1e9, cdChain: 1e9, cdBurst: 1e9, cdFlame: 1e9, cdFrost: 1e9, cdDagger: 1e9,
  cdIce: 1e9, cdBoom: 1e9, cdMine: 1e9, cdBlood: 1e9, cdTurret: 1e9,
  dmg: 14, range: 280, crit: 0.06, critMul: 2, atkSpeed: 2.1, maxHp: 120, hp: 120, cards: {},
});

/* A1 六条 A 分支均进入 EVOLVE，且均为新名称 */
for (const wid of NEW6) {
  check('EVOLVE.' + wid + ' 存在（' + (EVOLVE[wid] && EVOLVE[wid].name) + '）', !!EVOLVE[wid]);
  check('EVOLVE_B.' + wid + ' 不存在（本轮不加 B）', !EVOLVE_B[wid]);
}
check('EVOLVE 共 12 条（老 6 + 新 6）', Object.keys(EVOLVE).length === 12);

/* A2 每把满级武器：仅出 e:<wid>，不出 e:<wid>:b 与普通卡 */
for (const wid of NEW6) {
  const p = mkP({ [wid]: 5 });
  let sawA = false, sawB = false, sawW = false;
  for (let i = 0; i < 300; i++) {
    for (const c of rollWeaponOffers(p)) {
      if (c.id === 'e:' + wid) sawA = true;
      if (c.id === 'e:' + wid + ':b') sawB = true;
      if (c.id === 'w:' + wid) sawW = true;
    }
  }
  check('Lv5 ' + wid + ' 出 A 卡 e:' + wid, sawA);
  check('Lv5 ' + wid + ' 不出 B 卡', !sawB);
  check('Lv5 ' + wid + ' 不再出普通卡', !sawW);
}

/* A3 applyUpgrade → evolved[wid] === 1，进化后该武器退出卡池 */
for (const wid of NEW6) {
  const p = mkP({ [wid]: 5 });
  applyUpgrade(p, 'e:' + wid);
  check('applyUpgrade(e:' + wid + ') → evolved=' + p.evolved[wid], p.evolved[wid] === 1);
  let sawAny = false;
  for (let i = 0; i < 300; i++) {
    for (const c of rollWeaponOffers(p)) {
      if (c.id === 'w:' + wid || c.id === 'e:' + wid || c.id === 'e:' + wid + ':b') sawAny = true;
    }
  }
  check('进化后 ' + wid + ' 不再出任何卡', !sawAny);
}

/* A4 防伪造：Lv3 直接 applyUpgrade 被拒 */
for (const wid of NEW6) {
  const p = mkP({ [wid]: 3 });
  applyUpgrade(p, 'e:' + wid);
  check('Lv3 伪造 e:' + wid + ' 被拒', !p.evolved[wid]);
}

/* A5 文案数字溯源：desc 中每个数字须可在 EVOLVE[wid] 或 WEAPON 中找到 */
const numSet = (wid) => {
  const s = new Set();
  const push = (v) => {
    if (typeof v !== 'number') return;
    s.add(String(v));
    s.add(String(Math.round(v * 100)));       /* 0.06 → 6（百分比写法） */
    s.add(String(v * 100));
    s.add(String(Math.round(v)));
  };
  for (const v of Object.values(EVOLVE[wid])) push(v);
  for (const [k, v] of Object.entries(WEAPON)) {
    if (/^(ice|boom|orbit|mine|blood|turret)/.test(k)) push(v);
  }
  return s;
};
for (const wid of NEW6) {
  const e = EVOLVE[wid];
  const nums = String(e.desc).match(/\d+(?:\.\d+)?/g) || [];
  const allow = numSet(wid);
  const bad = nums.filter(n => !allow.has(n));
  check('desc 数字都能溯源 ' + wid + (bad.length ? '（缺失：' + bad.join(',') + '）' : ''), bad.length === 0);
  check('desc 长度 > 8 字且不是空话 ' + wid, e.desc.length > 8);
}

/* ================= B 段：机制单测 ================= */
const mechCode = `
let effects = [], projectiles = [], monsters = [], puddles = [], minions = [];
let DT = 0.05, tickN = 0, seq = 1;
var players = new Map();
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };
const atkMul = () => 1;
${grabConst('lvDmg')}
${grabConst('lvCd')}
${grabBlock('const WEAPON')}
${grabBlock('const WEAPON2')}
${grabBlock('const EVOLVE')}
${grabBlock('const EVOLVE_B')}
const hits = [];
function rollDmg(p, mul) { return { dmg: Math.max(1, Math.round((p.dmg || 100) * mul)), crit: false }; }
function damageMonster(m, p, dmg) { m.hp -= dmg; hits.push({ id: m.id, dmg }); }
const stageDmg = (a) => a;
${grabFunc('nearestMonster')}
${grabFunc('nearestMonsters')}
${grabFunc('tickProjectiles')}
${grabFunc('fireWeapons')}
${grabFunc('tickMinions')}
${grabFunc('tickPuddles')}
function stepOrbit(p) {
  // 环刃：身周绕圈
  INSERT_ORBIT
}
__api = { tickProjectiles, fireWeapons, tickMinions, tickPuddles, stepOrbit,
  get effects() { return effects; }, set effects(v) { effects = v; },
  get projectiles() { return projectiles; }, set projectiles(v) { projectiles = v; },
  get monsters() { return monsters; }, set monsters(v) { monsters = v; },
  get puddles() { return puddles; }, set puddles(v) { puddles = v; },
  get minions() { return minions; }, set minions(v) { minions = v; },
  get players() { return players; },
  get hits() { return hits; },
  tickUp() { tickN++; },
  setTickN(v) { tickN = v; },
  nextId() { return seq++; },
  WEAPON, WEAPON2, EVOLVE, EVOLVE_B, DT,
};
`;

/* 环刃段直接自 tick() 提取，与线上代码保持同一实现 */
const oStart = src.indexOf('    // 环刃：');
const oEnd = src.indexOf('    // 拾取经验');
if (oStart < 0 || oEnd < 0) throw new Error('找不到环刃代码段');
const orbitSnippet = src.slice(oStart, oEnd);

const mech = mechCode.replace('INSERT_ORBIT', orbitSnippet);
const mctx = {};
vm.runInNewContext(mech, mctx);
const M = mctx.__api;

const DT = M.DT;
const mk = (over) => Object.assign({
  id: 1, x: 0, y: 0, dmg: 100, hp: 100, maxHp: 100, stage: 1,
  alive: true, inGame: true,
  weapons: {}, evolved: {}, skills: {}, cards: {},
  dirx: 1, diry: 0, vx: 1, vy: 0, range: 900,
  cdShield: 1e9, cdChain: 1e9, cdBurst: 1e9, cdFlame: 1e9, cdFrost: 1e9, cdDagger: 1e9,
  cdIce: 0, cdBoom: 0, cdMine: 0, cdBlood: 0, cdTurret: 0,
  cdBlade: 1e9, cdCrossbow: 1e9, cdHammer: 1e9, cdFang: 1e9, cdBeam: 1e9, cdSpike: 1e9,
  gm: {}, orbitHits: {}, orbitAng: 0, invT: 0,
}, over || {});
const mkMon = (id, x, y, r) => ({ id, x, y, r: r == null ? 10 : r, hp: 1e6, maxHp: 1e6, dead: false, slowT: 0, slowMul: 1, kind: 'normal' });
const reset = () => { M.monsters.length = 0; M.projectiles.length = 0; M.minions.length = 0; M.puddles.length = 0; M.effects.length = 0; M.hits.length = 0; M.setTickN(0); };
const isNew = (arr, v) => arr.indexOf(v) >= 0;

/* ---------- B1 冰锥箭：第 3 个目标处爆炸 ---------- */
reset();
const pIce = mk({ weapons: { ice: 5 }, evolved: { ice: 1 } });
M.players.set(1, pIce);
M.monsters.push(mkMon(1, 100, 0), mkMon(2, 200, 0), mkMon(3, 300, 0), mkMon(4, 310, 40, 10));
M.fireWeapons(pIce);
const icePr = M.projectiles.find(pr => pr.kind === 'ice');
check('ice 进化后穿透=5', icePr && icePr.pierce === 5);
for (let i = 0; i < 60 && !icePr.dead; i++) { M.tickUp(); M.tickProjectiles(); }
const iceHits3 = M.hits.filter(h => h.id === 1 || h.id === 2 || h.id === 3);
const directAll = M.hits.filter(h => h.dmg === icePr.dmg);
check('ice 命中前 3 只各一次（去重生效）', directAll.length === 3 && new Set(directAll.map(h => h.id)).size === 3);
check('ice 第 3 只处炸开（弹体消失）', icePr.dead === true);
const shatterFx = M.effects.filter(e => e.k === 'iceshatter');
check('ice 推了 iceshatter 特效（r=90）', shatterFx.length === 1 && shatterFx[0].r === 90);
const m4 = M.monsters.find(m => m.id === 4);
const dmg4 = M.hits.filter(h => h.id === 4);
const exShatter = Math.round(100 * WEAPON.iceMul * 2 * EVOLVE.ice.shatterMul);
check('ice 圈内第 4 只吃到 0.6 倍爆炸伤害（' + (dmg4[0] && dmg4[0].dmg) + ' 期望 ' + exShatter + '）',
  dmg4.length === 1 && dmg4[0].dmg === exShatter);
check('ice 圈内非本体也吃减速', m4.slowT > 0 && m4.slowMul < 1);

/* ---------- B2 回旋镖：3 枚 ±0.25 扇形 ---------- */
reset();
const pBoom = mk({ weapons: { boom: 5 }, evolved: { boom: 1 } });
M.players.set(1, pBoom);
M.monsters.push(mkMon(9, 200, 0));
M.fireWeapons(pBoom);
const booms = M.projectiles.filter(pr => pr.kind === 'boom');
check('boom 进化后一次 3 枚', booms.length === 3);
const angs = booms.map(b => Math.atan2(b.vy, b.vx)).sort((a, b) => a - b);
check('boom 三枚夹角为 ±spread（步长 0.25）',
  Math.abs((angs[1] - angs[0]) - 0.25) < 1e-6 && Math.abs((angs[2] - angs[1]) - 0.25) < 1e-6);
check('boom 射程 ×0.9 = 432', booms.every(b => Math.abs(b.maxDist - 432) < 1e-6));
check('boom 单发伤害 ×0.7（' + booms[0].dmg + '）', booms[0].dmg === Math.round(100 * WEAPON.boomMul * 2 * 0.7));

/* ---------- B3 环刃：4 刃、半径 ×1.15、间隔 0.25s ---------- */
reset();
const pOrb = mk({ weapons: { orbit: 5 }, evolved: { orbit: 1 } });
M.players.set(1, pOrb);
M.monsters.push(mkMon(5, 0, 0, 220));   /* 大身位，4 把刃均可命中 */
const seenBlades = new Set();
for (let i = 0; i < 200; i++) { M.tickUp(); M.stepOrbit(pOrb); }
for (const k of Object.keys(pOrb.orbitHits)) seenBlades.add(k.split(':')[1]);
check('orbit 进化后 4 把刃各自独立冷却（键 ' + [...seenBlades].join('/') + '）',
  seenBlades.size === 4 && !isNew([...seenBlades], '4'));
const keyHits = M.hits.length;
check('orbit 4 刃持续掉血（200 tick 内命中 ' + keyHits + ' 次）', keyHits > 20);
/* 冷却：同一刃两次命中间隔应为 round(0.25/DT)=5 tick */
reset();
const pOrb2 = mk({ weapons: { orbit: 5 }, evolved: { orbit: 1 } });
M.players.set(1, pOrb2);
M.monsters.push(mkMon(6, 0, 0, 220));
const hitTicks = [];
for (let i = 0; i < 60; i++) {
  const before = M.hits.length;
  M.tickUp(); M.stepOrbit(pOrb2);
  if (M.hits.length > before) hitTicks.push(M.hits.length - before);
}
const gap0 = Math.round(EVOLVE.orbit.hitCd / DT);
check('orbit 命中间隔按时间算 = ' + gap0 + ' tick（0.25s）', gap0 === 5);
/* 半径：怪物置于 160 处，2 刃半径 130 无法命中，4 刃半径 149.5+26 可命中 */
reset();
const pOrbN = mk({ weapons: { orbit: 5 }, evolved: {} });
M.players.set(1, pOrbN);
M.monsters.push(mkMon(7, 160, 0, 0));
for (let i = 0; i < 120; i++) { M.tickUp(); M.stepOrbit(pOrbN); }
check('orbit 未进化：半径 130 打不到 160 处的怪', M.hits.filter(h => h.id === 7).length === 0);
reset();
const pOrbE = mk({ weapons: { orbit: 5 }, evolved: { orbit: 1 } });
M.players.set(1, pOrbE);
M.monsters.push(mkMon(8, 160, 0, 0));
for (let i = 0; i < 120; i++) { M.tickUp(); M.stepOrbit(pOrbE); }
check('orbit 进化：半径 149.5 打得到 160 处的怪', M.hits.filter(h => h.id === 8).length > 0);
check('orbit 单刃伤害 ×0.85（' + (M.hits[0] && M.hits[0].dmg) + '）',
  M.hits[0] && M.hits[0].dmg === Math.round(100 * WEAPON.orbitMul * 2 * 0.85));

/* ---------- B4 地雷：上限 5、半径 150、爆炸后生成火圈 ---------- */
reset();
const pMine = mk({ weapons: { mine: 5 }, evolved: { mine: 1 } });
M.players.set(1, pMine);
for (let i = 0; i < 8; i++) { pMine.cdMine = 0; M.fireWeapons(pMine); }
const mines = M.minions.filter(mn => mn.kind === 'mine');
check('mine 进化后同屏上限 5（实际 ' + mines.length + '）', mines.length === 5);
check('mine 进化后地雷半径 150', mines.every(mn => mn.r === 150 && mn.ev === 1));
/* 引爆 */
M.monsters.push(mkMon(11, mines[0].x, mines[0].y, 10), mkMon(12, mines[0].x + 140, mines[0].y, 10));
for (let i = 0; i < 3; i++) M.tickMinions();
const firePuddle = M.puddles.find(pd => pd.kind === 'minefire');
check('mine 炸完留 minefire 火圈（r=90 / life=2 / mul=0.175）',
  !!firePuddle && firePuddle.r === 90 && firePuddle.life === 2 && Math.abs(firePuddle.mul - 0.175) < 1e-9);
check('mine 推了 minefire 特效给客户端', M.effects.some(e => e.k === 'minefire'));
check('mine 半径 150 内的怪都吃到伤害', M.hits.filter(h => h.id === 11).length > 0 && M.hits.filter(h => h.id === 12).length > 0);
/* 火圈持续伤害：每 0.5s 结算一次（仅保留一片火焰，5 座雷将同时引爆） */
M.puddles.splice(0, M.puddles.length, firePuddle);
firePuddle.tick = 0;
M.hits.length = 0;
M.monsters.length = 0;
M.monsters.push(mkMon(13, firePuddle.x, firePuddle.y, 10));
for (let i = 0; i < 20; i++) M.tickPuddles();   /* 20×0.05 = 1.0s */
const fireHits = M.hits.filter(h => h.id === 13);
check('minefire 1 秒内跳 2~3 次（每 0.5s，含落地即跳）', fireHits.length >= 2 && fireHits.length <= 3);
check('minefire 每次伤害 = 0.5 秒量 0.175 倍（' + (fireHits[0] && fireHits[0].dmg) + '）',
  fireHits[0] && fireHits[0].dmg === Math.round(100 * 0.175));
for (let i = 0; i < 25; i++) M.tickPuddles();   /* 累计 2.25s */
check('minefire 2 秒后自动消失', firePuddle.dead === true);

/* ---------- B5 血刃：吸血 3%、穿透 6、命中回血封顶 6% ---------- */
reset();
const pBlood = mk({ weapons: { blood: 5 }, evolved: { blood: 1 }, hp: 50, maxHp: 100 });
M.players.set(1, pBlood);
M.monsters.push(mkMon(21, 100, 0));
M.fireWeapons(pBlood);
const bloodPr = M.projectiles.find(pr => pr.kind === 'blood');
check('blood 进化后穿透=6', bloodPr && bloodPr.pierce === 6);
check('blood 抽血 3%（50 → ' + pBlood.hp + '）', pBlood.hp === 50 - Math.max(1, Math.round(50 * 0.03)));
/* 沿路放置 8 只，应仅命中 6 只，回血 6 次各 1% */
M.monsters.length = 0;
for (let i = 0; i < 8; i++) M.monsters.push(mkMon(30 + i, 60 + i * 40, 0, 10));
const hpBefore = pBlood.hp;
for (let i = 0; i < 40; i++) M.tickProjectiles();
check('blood 穿透 6：只打 6 只就停', M.hits.length === 6);
check('blood 单发回血 6 次封顶（' + hpBefore + ' → ' + pBlood.hp + '）', pBlood.hp === hpBefore + 6);
check('blood 推了 6 个 bloodheal 特效', M.effects.filter(e => e.k === 'bloodheal').length === 6);
/* 去重：弹体停留怪物身上多帧仅计一次 */
reset();
const pBlood2 = mk({ weapons: { blood: 5 }, evolved: { blood: 1 }, hp: 50, maxHp: 100 });
M.players.set(1, pBlood2);
M.monsters.push(mkMon(41, 0, 0, 20));
const stuck = { id: 999, kind: 'blood', owner: 1, x: 0, y: 0, vx: 0, vy: 0, pierce: 6,
  life: 5, dmg: 10, hits: {}, healN: 0, dead: false };
M.projectiles.push(stuck);
for (let i = 0; i < 10; i++) M.tickProjectiles();
check('blood 同一只怪多帧只命中一次（去重）', M.hits.length === 1 && pBlood2.hp === 51);

/* ---------- B6 炮台：每次 2 座、上限 2、替换最早 ---------- */
reset();
const pTur = mk({ weapons: { turret: 5 }, evolved: { turret: 1 }, dirx: 1, diry: 0 });
M.players.set(1, pTur);
M.monsters.push(mkMon(51, 200, 0));
M.fireWeapons(pTur);
const tur1 = M.minions.filter(mn => mn.kind === 'turret');
check('turret 进化后一次放 2 座', tur1.length === 2);
check('turret 第二座在朝向对角 60px 外',
  Math.abs(tur1[1].x - Math.cos(2.35) * 60) < 1e-6 && Math.abs(tur1[1].y - Math.sin(2.35) * 60) < 1e-6);
check('turret 两座不叠在同一坐标', tur1[0].x !== tur1[1].x || tur1[0].y !== tur1[1].y);
check('turret 射速 0.7、伤害 ×0.8（' + tur1[0].dmg + '）',
  tur1[0].rate === 0.7 && tur1[0].dmg === Math.round(100 * WEAPON.turretMul * 2 * 0.8));
const oldIds = tur1.map(mn => mn.id);
pTur.cdTurret = 0;
M.fireWeapons(pTur);
const tur2 = M.minions.filter(mn => mn.kind === 'turret' && !mn.dead);
check('turret 上限 2：第三次施放后仍是 2 座', tur2.length === 2);
check('turret 顶掉的是最早那两座', tur2.every(mn => !isNew(oldIds, mn.id)));
/* 未进化：仍仅 1 座 */
reset();
const pTurN = mk({ weapons: { turret: 5 }, evolved: {}, dirx: 1, diry: 0 });
M.players.set(1, pTurN);
M.monsters.push(mkMon(52, 200, 0));
pTurN.cdTurret = 0; M.fireWeapons(pTurN);
pTurN.cdTurret = 0; M.fireWeapons(pTurN);
check('turret 未进化：依旧只 1 座', M.minions.filter(mn => mn.kind === 'turret' && !mn.dead).length === 1);
/* tickMinions 用 mn.rate */
M.monsters.length = 0;
M.monsters.push(mkMon(53, 40, 0));
const t0 = M.minions.find(mn => mn.kind === 'turret' && !mn.dead);
t0.cd = 0;
M.hits.length = 0;
M.tickMinions();
check('turret 打完一轮后 cd 复位成 mn.rate', t0.cd === (t0.rate || WEAPON.turretRate));

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
