/* _t9_elite_mech.mjs - 精英机制确定性测试：spawnElite 三光环 / 分裂 / 铁壁减伤 / 疾行 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabConst(name) { const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm')); if (!m) throw new Error('const ' + name); return m[0]; }
function grabBlock(decl) { const lines = src.split('\n'); let s = -1; for (let i = 0; i < lines.length; i++) if (lines[i].startsWith(decl + ' =')) { s = i; break; } const out = []; for (let i = s; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; } return out.join('\n'); }
function grabFunc(name) { const idx = src.search(new RegExp('function ' + name + '\\b')); if (idx < 0) throw new Error('func ' + name); let i = src.indexOf('{', idx), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } } return src.slice(idx, i + 1); }

const code = `
var effects = [];
var monsters = [];
var seq = 1;
var mode = 'standard';
const players = new Map();
players.set('p1', { id: 'p1', alive: true, inGame: true, stage: 7, x: 0, y: 0 });
${grabConst('rnd')}
${grabConst('d2')}
${grabFunc('avgStage')}
${grabConst('ELITE_NAME')}
${grabConst('AURA_R')}
${grabFunc('spawnElite')}
${grabFunc('spawnSplitGrunts')}
${grabFunc('hasteMulAt')}
${grabFunc('damageMonster')}
__api = { spawnElite, spawnSplitGrunts, hasteMulAt, damageMonster, ELITE_NAME, AURA_R, monsters };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { spawnElite, spawnSplitGrunts, hasteMulAt, damageMonster, ELITE_NAME, AURA_R } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

// spawnElite 三种光环
const names = {};
for (const aura of ['haste', 'ward', 'split']) {
  ctx.monsters = [];
  spawnElite(aura);
  const m = ctx.monsters[0];
  names[aura] = m.name;
  check('elite[' + aura + '] kind=elite 且 aura/name 正确', m.kind === 'elite' && m.aura === aura && m.name === ELITE_NAME[aura] && m.r === 26);
  const expectHp = Math.round(110 * Math.pow(1.10, 7 - 1));
  check('elite[' + aura + '] 血公式复用复利(st=7)=' + expectHp, m.hp === expectHp && m.maxHp === expectHp);
}

// 分裂：死亡时生成 2 只 grunt，nokill 标记
ctx.monsters = [{ id: 1, kind: 'elite', aura: 'split', x: 0, y: 0, dead: true }];
const before = ctx.monsters.length;
spawnSplitGrunts({ x: 0, y: 0 });
const grunts = ctx.monsters.slice(before);
check('分裂刷 2 只 grunt', grunts.length === 2 && grunts.every(g => g.kind === 'grunt'));
check('分裂 grunt 带 nokill 标记', grunts.every(g => g.nokill === true));
const expectG = Math.round(32 * Math.pow(1.10, 7 - 1) * 0.4);
check('分裂 grunt 血=' + expectG, grunts.every(g => g.hp === expectG));

// 疾行：圈内 ×1.3，圈外 ×1
ctx.monsters = [{ id: 1, kind: 'elite', aura: 'haste', x: 0, y: 0, dead: false }];
check('疾行圈内 ×1.3', hasteMulAt(100, 0) === 1.3);
check('疾行圈外 ×1', hasteMulAt(1000, 0) === 1);

// 铁壁：圈内受伤 ×0.6
ctx.monsters = [{ id: 1, kind: 'elite', aura: 'ward', x: 0, y: 0, dead: false }, { id: 2, kind: 'grunt', x: 100, y: 0, hp: 1000, dead: false }];
const victim = ctx.monsters[1];
damageMonster(victim, { id: 'p1' }, 100, false);
check('铁壁圈内受伤 ×0.6 (100→60)', victim.hp === 1000 - 60);

ctx.monsters = [{ id: 2, kind: 'grunt', x: 1000, y: 0, hp: 1000, dead: false }];
const victim2 = ctx.monsters[0];
damageMonster(victim2, { id: 'p1' }, 100, false);
check('铁壁圈外受伤不变 (1000→900)', victim2.hp === 900);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
