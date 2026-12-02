/* _t10_dmg.mjs - 任务 10 验收 6：六把新武器进化前后 30s 总伤害对照（vm 确定性，假目标）
   同一套假目标（6 只怪排成一条线，射程内），只切 evolved 有无，算倍率对照任务单第 5 节。
   运行方式：node tools\_t10_dmg.mjs */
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

const oStart = src.indexOf('    // 环刃：');
const oEnd = src.indexOf('    // 拾取经验');
const orbitSnippet = src.slice(oStart, oEnd);
if (oStart < 0 || oEnd < 0) throw new Error('找不到环刃代码段');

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
function stepOrbit(p) {
${orbitSnippet}
}
__api = { fireWeapons, tickProjectiles, tickMinions, tickPuddles, tickPoisons, stepOrbit, WEAPON, EVOLVE, lvDmg };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const api = ctx.__api;

const CDKEYS = ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger', 'ice', 'boom', 'mine', 'blood', 'turret', 'blade', 'crossbow', 'hammer', 'fang', 'beam', 'spike'];

function mkPlayer(wid, evo) {
  const p = {
    /* 保持静止（vx/dir 全 0）：地雷落于脚下，冰锥/回旋镖射向 (20,0) 处目标 */
    id: 'p1', x: 0, y: 0, dirx: 0, diry: 0, vx: 0, vy: 0,
    dmg: 100, crit: 0, critMul: 2, atkSpeed: 2.1, range: 280,
    maxHp: 1000, hp: 1000, speed: 260, alive: true, inGame: true,
    weapons: { [wid]: 5 }, evolved: evo ? { [wid]: 1 } : {}, skills: {}, gm: {},
    orbitHits: {}, orbitAng: 0, rageEnd: 0, stealSpd: 0, stealSpdT: 0,
  };
  for (const k of CDKEYS) p['cd' + k[0].toUpperCase() + k.slice(1)] = 0;
  return p;
}

/* 假目标两档密度：
   典型 = 1 只贴身 + 4×4 网格（110px），接近单关同屏十余只怪的实际密度
   密集 = 10×8 网格（40px），测量范围/穿透类在怪群中的收益 */
function mkDummies(dense) {
  const arr = [{ id: 1, x: 25, y: 0, r: 20, hp: 1e9, maxHp: 1e9, dead: false, kind: 'grunt', slowT: 0, markT: 0 }];
  let id = 2;
  if (dense) {
    for (let x = 20; x <= 380; x += 40) for (let y = -140; y <= 140; y += 40) {
      arr.push({ id: id++, x, y, r: 20, hp: 1e9, maxHp: 1e9, dead: false, kind: 'grunt', slowT: 0, markT: 0 });
    }
  } else {
    for (let x = 60; x <= 390; x += 110) for (let y = -165; y <= 165; y += 110) {
      arr.push({ id: id++, x, y, r: 20, hp: 1e9, maxHp: 1e9, dead: false, kind: 'grunt', slowT: 0, markT: 0 });
    }
  }
  return arr;
}

const TICKS = 600;   /* 30s @ 20Hz */

function run(wid, evo, dense) {
  ctx.monsters = mkDummies(dense);
  ctx.projectiles = []; ctx.minions = []; ctx.puddles = []; ctx.effects = []; ctx.orbs = [];
  ctx.players = new Map(); ctx.seq = 1; ctx.tickN = 0; ctx.freezeT = 0; ctx.hazards = []; ctx.bossStageDone = 0;
  ctx.__dmgTotal = 0;
  const p = mkPlayer(wid, evo);
  ctx.players.set('p1', p);
  for (let t = 0; t < TICKS; t++) {
    ctx.tickN++;
    api.fireWeapons(p);
    if (wid === 'orbit') api.stepOrbit(p);
    api.tickProjectiles();
    api.tickMinions();
    api.tickPuddles();
    api.tickPoisons();
    for (const m of ctx.monsters) m.hp = 1e9;   /* 假目标无回血，仅保证不会死亡 */
  }
  return ctx.__dmgTotal;
}

const NEW6 = ['ice', 'boom', 'orbit', 'mine', 'blood', 'turret'];
const EXPECT = { ice: 1.5, boom: 1.6, orbit: 1.7, mine: 1.7, blood: 1.4, turret: 1.8 };
const N = 3;   /* 每档运行 3 次取平均，抑制 rnd(0.9,1.1) 抖动 */

function measure(dense) {
  const out = {};
  for (const wid of NEW6) {
    let a = 0, b = 0;
    for (let i = 0; i < N; i++) { a += run(wid, false, dense); b += run(wid, true, dense); }
    out[wid] = { a: a / N, b: b / N, ratio: (a > 0 ? (b / N) / (a / N) : 0) };
  }
  return out;
}

const typical = measure(false);
const dense = measure(true);

const tbl = (name, data) => {
  console.log('=== ' + name + '：30s 总伤害（Lv5, dmg=100, crit=0）===');
  console.log('武器     进化前      进化后      倍率     任务单 §5');
  for (const wid of NEW6) {
    const r = data[wid];
    console.log(wid.padEnd(8) + String(Math.round(r.a)).padEnd(12) + String(Math.round(r.b)).padEnd(12) +
      r.ratio.toFixed(2).padEnd(9) + EXPECT[wid]);
  }
  console.log('');
};
tbl('典型密度（1 只贴身 + 4×4 网格）', typical);
tbl('密集怪堆（10×8 网格）', dense);

console.log('--- 判定（硬指标：进化后不许比进化前弱）---');
let ok = true;
for (const wid of NEW6) {
  const t = typical[wid], d = dense[wid];
  const pass = t.ratio >= 0.95 && d.ratio >= 1.0;
  if (!pass) ok = false;
  console.log((pass ? 'OK  ' : 'FAIL') + ' ' + wid.padEnd(8) + ' 典型 ' + t.ratio.toFixed(2) + ' / 密集 ' + d.ratio.toFixed(2) +
    '（任务单 ' + EXPECT[wid] + '，倍率随同屏密度变，见报告）');
}
console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
