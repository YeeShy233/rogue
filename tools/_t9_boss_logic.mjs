/* _t9_boss_logic.mjs - Boss 分档确定性测试：tier 计算 + 双波弹数 + 冲击波判定 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabConst(name) { const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm')); if (!m) throw new Error('const ' + name); return m[0]; }
function grabBlock(decl) { const lines = src.split('\n'); let s = -1; for (let i = 0; i < lines.length; i++) if (lines[i].startsWith(decl + ' =')) { s = i; break; } const out = []; for (let i = s; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; } return out.join('\n'); }
function grabFunc(name) { const idx = src.search(new RegExp('function ' + name + '\\b')); if (idx < 0) throw new Error('func ' + name); let i = src.indexOf('{', idx), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } } return src.slice(idx, i + 1); }

const code = `
var effects = [];
var monsters = [];
var mbullets = [];
var seq = 1;
var mode = 'standard';
var freezeT = 0;
var BOSS_HP_MUL = 1;
let bossEvery = 10;
const players = new Map();
players.set('p1', { id: 'p1', alive: true, inGame: true, stage: 10, x: 0, y: 0, hp: 9999, maxHp: 9999 });
${grabConst('rnd')}
${grabConst('d2')}
${grabConst('stageDmg')}
${grabConst('BOSS_NAMES')}
${grabFunc('spawnBoss')}
${grabFunc('fireBossWave')}
__api = { spawnBoss, fireBossWave, monsters, mbullets, players, setBossEvery: (v) => { bossEvery = v; } };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { spawnBoss, fireBossWave, monsters, mbullets, setBossEvery } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

// 标准服 bossEvery=10：第1个Boss(st10)=tier1、第3个(st30)=tier2、第5个(st50)=tier3
setBossEvery(10);
ctx.monsters = [];
spawnBoss(10); check('st10 第1个Boss tier=1', ctx.monsters[0].tier === 1);
ctx.monsters = []; spawnBoss(30); check('st30 第3个Boss tier=2', ctx.monsters[0].tier === 2);
ctx.monsters = []; spawnBoss(50); check('st50 第5个Boss tier=3', ctx.monsters[0].tier === 3);

// 加速服 bossEvery=2：st2=tier1、st6=tier2、st10=tier3
setBossEvery(2);
ctx.monsters = []; spawnBoss(2); check('st2 (bossEvery=2) tier=1', ctx.monsters[0].tier === 1);
ctx.monsters = []; spawnBoss(6); check('st6 tier=2', ctx.monsters[0].tier === 2);
ctx.monsters = []; spawnBoss(10); check('st10 tier=3', ctx.monsters[0].tier === 3);

// fireBossWave 弹数
ctx.mbullets = [];
fireBossWave({ x: 0, y: 0, stage: 6 }, 0, 5, 0);
check('fireBossWave(5发) 弹数=5', ctx.mbullets.length === 5);
ctx.mbullets = [];
fireBossWave({ x: 0, y: 0, stage: 6 }, 0, 4, 0.11);
check('fireBossWave(4发+0.11偏移) 弹数=4', ctx.mbullets.length === 4);

// bossTick 中双波/召唤/狂暴阈值常量以代码审查方式核对：下方仅做文本断言，确认关键常量未被改动
const has60 = /m\.tier >= 2 \? 0\.6 : 0\.5/.test(src);
const has85 = /m\.tier >= 2 \? 8\.5 : 11/.test(src);
const hasWave2 = /m\.cdWave2 = 0\.45/.test(src);
const hasSlam = /m\.tier >= 3/.test(src) && /k: 'slam'/.test(src);
const hasBase = /m\.cdShot = 3\.4 \* rate/.test(src) && /m\.cdSummon = \(m\.tier >= 2 \? 8\.5 : 11\)/.test(src);
check('狂暴线 50%→60% (tier>=2)', has60);
check('召唤 11s→8.5s (tier>=2)', has85);
check('双波 cdWave2=0.45', hasWave2);
check('三阶冲击波(slam)', hasSlam);
check('基准 cdShot=3.4 / cdSummon 分档保留', hasBase);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
