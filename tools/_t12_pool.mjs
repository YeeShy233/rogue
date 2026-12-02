/* _t12_pool.mjs - 验收 9.3：18 武器/18 技能可抽、槽满不出新卡、第 3 关前无技能卡、
   三组结构（武器/技能/被动并列，前两组不混被动，被动组固定 3 张）、代价类互斥 */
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

const code = `
${grabConst('WEAPON_SLOTS')}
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
var players = new Map();
${grabFunc('ownedWeapons')}
${grabFunc('drawOne')}
${grabFunc('masteryUnlocked')}
${grabFunc('teamSkillBonus')}
${grabFunc('statPoolOf')}
${grabFunc('fillOffers')}
${grabFunc('rollWeaponOffers')}
${grabFunc('rollSkillOffers')}
${grabFunc('rollPassiveOffers')}
${grabFunc('rollOffers')}
__api = { rollWeaponOffers, rollSkillOffers, rollPassiveOffers, statPoolOf, WEAPONS, WEAPONS2, SKILLS, SKILLS2, STAT_CARDS2 };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const api = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

function mk(stage, weapons, skills, cards, extra = {}) {
  return {
    id: 'p1', x: 0, y: 0, stage, weapons: weapons || {}, skills: skills || {}, cards: cards || {},
    evolved: {}, pending: 1, pendingTotal: 1, ...extra,
  };
}

// 1. 18 武器 / 18 技能都能抽到（空槽，大量抽样）
const seenW = new Set();
const seenS = new Set();
for (let i = 0; i < 5000; i++) {
  const p = mk(5, {}, {}, {});
  for (const c of api.rollWeaponOffers(p)) if (c.id.startsWith('w:')) seenW.add(c.id.slice(2));
  for (const c of api.rollSkillOffers(p)) if (c.id.startsWith('s:')) seenS.add(c.id.slice(2));
}
const allW = Object.keys({ ...api.WEAPONS, ...api.WEAPONS2 });
const allS = Object.keys({ ...api.SKILLS, ...api.SKILLS2 });
check('武器总数 18', allW.length === 18);
check('技能总数 18', allS.length === 18);
check('18 把武器都能抽到', allW.every(w => seenW.has(w)));
check('18 个技能都能抽到', allS.every(s => seenS.has(s)));
if (allW.some(w => !seenW.has(w))) console.log('  未抽到武器:', allW.filter(w => !seenW.has(w)).join(','));
if (allS.some(s => !seenS.has(s))) console.log('  未抽到技能:', allS.filter(s => !seenS.has(s)).join(','));

// 2. 槽满后不出新卡
let sawFreshW = false, sawFreshS = false;
for (let i = 0; i < 500; i++) {
  const pw = mk(5, { shield: 5, chain: 5, burst: 5, flame: 5 }, {}, {});
  for (const c of api.rollWeaponOffers(pw)) if (c.fresh) sawFreshW = true;
  const ps = mk(5, {}, { storm: 3, meteor: 3, venom: 3, freeze: 3, heal: 3, rage: 3 }, {});
  for (const c of api.rollSkillOffers(ps)) if (c.fresh) sawFreshS = true;
}
check('武器槽满后不出新武器卡', !sawFreshW);
check('技能槽满后不出新技能卡', !sawFreshS);

// 3. 第 3 关前无技能卡
const s1 = api.rollSkillOffers(mk(1, {}, {}, {})).length;
const s2 = api.rollSkillOffers(mk(2, {}, {}, {})).length;
check('第 1/2 关技能卡为空', s1 === 0 && s2 === 0);

// 4. 三组结构：武器组/技能组不混被动，被动组固定 3 张且全是被动
let badGroup = 0, badLen = 0, badPassive = 0;
const passiveIds = new Set();
for (const st of [1, 3, 5, 8, 12]) {
  for (const it of api.statPoolOf(mk(st, { shield: 2 }, { storm: 2 }, {}))) passiveIds.add(it.card.id);
}
for (let i = 0; i < 2000; i++) {
  const p = mk(10, { shield: 2 }, { storm: 2 }, {});
  const w = api.rollWeaponOffers(p);
  const s = api.rollSkillOffers(p);
  const g = api.rollPassiveOffers(p);
  if (w.some(c => passiveIds.has(c.id)) || s.some(c => passiveIds.has(c.id))) badGroup++;
  if (g.length !== 3) badLen++;
  if (g.some(c => !passiveIds.has(c.id))) badPassive++;
}
check('武器组/技能组不混被动（2000 组）', badGroup === 0);
check('被动组固定 3 张', badLen === 0);
check('被动组全是被动卡', badPassive === 0);

// 5. 代价类互斥：获得 h:allin 后不再出现 h:gambler / h:overload
let sawGambler = false, sawOverload = false;
for (let i = 0; i < 3000; i++) {
  const p = mk(10, { shield: 2 }, {}, { 'h:allin': 1 });
  const pool = api.statPoolOf(p);
  for (const it of pool) {
    if (it.card.id === 'h:gambler') sawGambler = true;
    if (it.card.id === 'h:overload') sawOverload = true;
  }
}
check('h:allin 后不出 h:gambler', !sawGambler);
check('h:allin 后不出 h:overload', !sawOverload);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
