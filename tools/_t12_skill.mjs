/* _t12_skill.mjs - 验收 9.6：12 个新技能各施放一次不报错；beacon 一命不触发；aegis/horn 单人只作用自己 */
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
${grabConst('rnd')}
${grabConst('d2')}
${grabConst('mapIdxOf')}
${grabConst('stageIsBoss')}
${grabConst('stageDmg')}
${grabConst('lvDmg')}
${grabConst('lvCd')}
${grabConst('STAGE_SETTLE')}
${grabConst('AURA_R')}
${grabConst('ELITE_NAME')}
${grabBlock('const SKILLS')}
${grabBlock('const SKILLS2')}
var monsters = [];
var projectiles = [];
var minions = [];
var puddles = [];
var players = new Map();
var effects = [];
var orbs = [];
var seq = 1;
var tickN = 0;
var DT = 0.05;
var freezeT = 0;
var mode = 'standard';
var curChallenges = [];
${grabFunc('hostPlayer')}
${grabFunc('avgStage')}
${grabFunc('nearestMonster')}
${grabFunc('nearestMonsters')}
${grabFunc('rollDmg')}
${grabFunc('killMonster')}
${grabFunc('spawnSplitGrunts')}
${grabFunc('damageMonster')}
${grabFunc('hurtPlayer')}
${grabFunc('castSkill')}
__api = { castSkill, SKILLS, SKILLS2, damageMonster };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { castSkill, SKILLS, SKILLS2 } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

function mkPlayer(skills, extra = {}) {
  const p = {
    id: 'p1', x: 0, y: 0, stage: 5, level: 3,
    dmg: 50, crit: 0, critMul: 2, atkSpeed: 2.1, range: 280,
    maxHp: 200, hp: 200, speed: 260, alive: true, inGame: true,
    skills, skCd: {}, gm: {}, rageEnd: 0, hotT: 0, cloneT: 0, thornsT: 0, hornT: 0, shieldT: 0,
    ...extra,
  };
  return p;
}
function resetWorld() {
  ctx.monsters = [
    { id: 1, x: 80, y: 0, r: 20, hp: 500, maxHp: 500, dead: false, kind: 'grunt', slowT: 0, markT: 0 },
    { id: 2, x: -80, y: 0, r: 20, hp: 400, maxHp: 400, dead: false, kind: 'grunt', slowT: 0, markT: 0 },
    { id: 3, x: 0, y: 80, r: 20, hp: 300, maxHp: 300, dead: false, kind: 'grunt', slowT: 0, markT: 0 },
  ];
  ctx.minions = []; ctx.puddles = []; ctx.effects = []; ctx.players = new Map(); ctx.seq = 1; ctx.freezeT = 0;
  ctx.mode = 'standard';
}

// 1. 12 个新技能各施放一次不报错（标准模式）
const NEW_SKILLS = Object.keys(SKILLS2);
check('SKILLS2 含 12 个新技能', NEW_SKILLS.length === 12);
for (const id of NEW_SKILLS) {
  resetWorld();
  const p = mkPlayer({ [id]: 3 });
  ctx.players.set('p1', p);
  let threw = false;
  try { castSkill(p, id); } catch (e) { threw = true; console.log('  ', id, '异常:', e.message); }
  check('castSkill(' + id + ') 不报错', !threw);
}

// 2. beacon 一命模式不触发
resetWorld();
ctx.mode = 'onelife';
const dead = mkPlayer({}, { id: 'p2', alive: false, inGame: true });
const alive = mkPlayer({ beacon: 3 });
ctx.players.set('p1', alive); ctx.players.set('p2', dead);
castSkill(alive, 'beacon');
const beaconMinions = ctx.minions.filter(m => m.kind === 'beacon');
check('一命模式 beacon 不插信标', beaconMinions.length === 0 && !alive.beaconUsed);

// 3. beacon 标准模式插信标 + 目标复活
resetWorld();
const alive2 = mkPlayer({ beacon: 3 });
const dead2 = mkPlayer({}, { id: 'p2', alive: false, inGame: true });
ctx.players.set('p1', alive2);
ctx.players.set('p2', dead2);
castSkill(alive2, 'beacon');
check('标准模式 beacon 插信标', ctx.minions.some(m => m.kind === 'beacon'));
check('beacon 标记 beaconUsed', alive2.beaconUsed === true);

// 4. aegis 单人只作用自己
resetWorld();
const solo = mkPlayer({ aegis: 3 });
ctx.players.set('p1', solo);
castSkill(solo, 'aegis');
check('aegis 单人给自己套盾', solo.shieldHp > 0 && solo.shieldT > 0);

// 5. horn 单人只作用自己
resetWorld();
const soloHorn = mkPlayer({ horn: 3 });
ctx.players.set('p1', soloHorn);
castSkill(soloHorn, 'horn');
check('horn 单人给自己攻速/移速', soloHorn.hornAtkMul > 0 && soloHorn.hornT > 0);

// 6. 原 6 技能仍可施放（回归）
for (const id of Object.keys(SKILLS)) {
  resetWorld();
  const p = mkPlayer({ [id]: 3 });
  ctx.players.set('p1', p);
  let threw = false;
  try { castSkill(p, id); } catch (e) { threw = true; }
  check('老技能 castSkill(' + id + ') 不报错', !threw);
}

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
