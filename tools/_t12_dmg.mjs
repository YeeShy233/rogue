/* _t12_dmg.mjs - 验收 9.4：新武器 6 把 30s 假目标 DPS 表（对照老武器，单把不超过老武器最高 1.3 倍），vm 确定性 */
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
${grabConst('atkMul')}
${grabConst('STAGE_SETTLE')}
${grabConst('AURA_R')}
${grabConst('ELITE_NAME')}
${grabBlock('const WEAPON')}
${grabBlock('const WEAPON2')}
${grabBlock('const EVOLVE')}
${grabBlock('const EVOLVE_B')}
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
var hazards = [];
var bossStageDone = 0;
var __dmgTotal = 0;
${grabFunc('hostPlayer')}
${grabFunc('avgStage')}
${grabFunc('nearestMonster')}
${grabFunc('nearestMonsters')}
${grabFunc('rollDmg')}
${grabFunc('killMonster')}
${grabFunc('spawnSplitGrunts')}
${grabFunc('damageMonster')}
const __origDmg = damageMonster;
damageMonster = function (m, p, dmg, crit) { __dmgTotal += dmg; return __origDmg(m, p, dmg, crit); };
${grabFunc('fireWeapons')}
${grabFunc('tickProjectiles')}
${grabFunc('tickMinions')}
${grabFunc('tickPuddles')}
${grabFunc('tickPoisons')}
__api = { fireWeapons, tickProjectiles, tickMinions, tickPuddles, tickPoisons, WEAPON, WEAPON2, lvDmg, rollDmg, damageMonster, d2 };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const api = ctx.__api;

const CDKEYS = ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger', 'ice', 'boom', 'mine', 'blood', 'turret', 'blade', 'crossbow', 'hammer', 'fang', 'beam', 'spike'];

function mkPlayer(wid) {
  const p = {
    id: 'p1', x: 0, y: 0, dirx: 1, diry: 0, vx: 1, vy: 0,
    dmg: 100, crit: 0, critMul: 2, atkSpeed: 2.1, range: 280,
    maxHp: 120, hp: 120, speed: 260, alive: true, inGame: true,
    weapons: { [wid]: 5 }, evolved: {}, skills: {}, gm: {},
    orbitHits: {}, orbitAng: 0, rageEnd: 0, stealSpd: 0, stealSpdT: 0,
  };
  for (const k of CDKEYS) p['cd' + k[0].toUpperCase() + k.slice(1)] = 0;
  return p;
}

function runDPS(wid, ticks = 600) {
  ctx.monsters = [{ id: 1, x: 100, y: 0, r: 20, hp: 1e9, maxHp: 1e9, dead: false, kind: 'grunt', slowT: 0, markT: 0 }];
  ctx.projectiles = []; ctx.minions = []; ctx.puddles = []; ctx.effects = []; ctx.orbs = [];
  ctx.players = new Map(); ctx.seq = 1; ctx.tickN = 0; ctx.freezeT = 0; ctx.hazards = []; ctx.bossStageDone = 0;
  ctx.__dmgTotal = 0;
  const p = mkPlayer(wid);
  ctx.players.set('p1', p);
  for (let t = 0; t < ticks; t++) {
    ctx.tickN++;
    api.fireWeapons(p);
    api.tickProjectiles();
    api.tickMinions();
    api.tickPuddles();
    api.tickPoisons();
  }
  return ctx.__dmgTotal / (ticks * 0.05);
}

const NEW = ['blade', 'crossbow', 'hammer', 'fang', 'beam', 'spike'];
const OLD = ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger', 'ice', 'boom', 'blood', 'turret'];

console.log('=== 新武器 6 把 DPS（30s 假目标，dmg=100, crit=0）===');
let newMax = 0;
for (const w of NEW) {
  const dps = runDPS(w);
  console.log(w.padEnd(9) + ' ' + dps.toFixed(1) + ' dps');
  newMax = Math.max(newMax, dps);
}

console.log('=== 老武器对照 DPS（同条件）===');
let oldMax = 0;
for (const w of OLD) {
  const dps = runDPS(w);
  console.log(w.padEnd(9) + ' ' + dps.toFixed(1) + ' dps');
  oldMax = Math.max(oldMax, dps);
}
/* orbit 手动模拟：每 0.35s 两刃各命中一次，mul 0.25 * lvDmg(5)=0.5 */
const orbitDps = (api.WEAPON.orbitMul * api.lvDmg(5) * 2) / 0.35 * 100;
console.log('orbit     ' + orbitDps.toFixed(1) + ' dps（理论，身周持续接触）');
oldMax = Math.max(oldMax, orbitDps);

console.log('--- 判定 ---');
const cap = oldMax * 1.3;
console.log('老武器最高 DPS = ' + oldMax.toFixed(1) + '，新武器上限(×1.3) = ' + cap.toFixed(1));
let ok = true;
for (const w of NEW) {
  const dps = runDPS(w);
  const pass = dps <= cap + 1e-6;
  if (!pass) ok = false;
  console.log((pass ? 'OK  ' : 'FAIL') + ' ' + w + ' DPS=' + dps.toFixed(1) + (pass ? ' <= ' + cap.toFixed(1) : ' > ' + cap.toFixed(1)));
}
console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
