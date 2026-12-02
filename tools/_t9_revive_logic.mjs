/* _t9_revive_logic.mjs - 倒地代价 / 无敌 / 拉人逻辑 vm 测试 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabFunc(name) { const idx = src.search(new RegExp('function ' + name + '\\b')); if (idx < 0) throw new Error('func ' + name); let i = src.indexOf('{', idx), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } } return src.slice(idx, i + 1); }

const code = `
var effects = [];
var mode = 'standard';
var phase = 'playing';
var players = new Map();
var hazards = [];
function hazardDamageMul() { return 1; }
function checkRunOver() {}
${grabFunc('reviveDeadPlayers')}
${grabFunc('hurtPlayer')}
__api = { reviveDeadPlayers, hurtPlayer, players, setMode: (m) => { mode = m; } };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { reviveDeadPlayers, hurtPlayer, players, setMode } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

/* 清关复活回血量按 downs 衰减：1→50% 2→35% 3→20% 4→10% */
const testDowns = (downs, expectPct) => {
  const p = { id: 'a', alive: false, inGame: true, maxHp: 200, hp: 0, downs, stageExp: 0, revProg: 5, revBy: 'x' };
  ctx.players = new Map([['a', p]]);
  reviveDeadPlayers();
  return p.hp === Math.ceil(200 * expectPct) && p.alive === true && p.revProg === 0 && p.revBy === null;
};
check('downs=1 清关复活回 50% (200→100)', testDowns(1, 0.5));
check('downs=2 清关复活回 35% (200→70)', testDowns(2, 0.35));
check('downs=3 清关复活回 20% (200→40)', testDowns(3, 0.2));
check('downs=4 清关复活回 10% (200→20)', testDowns(4, 0.1));

/* 无敌窗口：invT>0 时 hurtPlayer 直接 return，不损失血量 */
ctx.players = new Map();
const p2 = { id: 'b', x: 0, y: 0, alive: true, invT: 3, hp: 100, maxHp: 100, downs: 0, revProg: 0, revBy: null };
hurtPlayer(p2, 50);
check('invT>0 无敌不掉血 (hp=100)', p2.hp === 100);

/* 倒地时 downs 自增 */
const p3 = { id: 'c', x: 0, y: 0, alive: true, invT: 0, hp: 10, maxHp: 100, downs: 0, revProg: 0, revBy: null, inGame: true };
ctx.players = new Map([['c', p3]]);
setMode('standard');
hurtPlayer(p3, 50);
check('倒地时 downs 0→1', p3.downs === 1 && p3.alive === false);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
