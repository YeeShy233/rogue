/* _t11_drop.mjs - 验收 12.5：掉落件数分布 / Boss 加成 / 同部位权重减半 / 同轮不重复 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabConst(name) { const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm')); if (!m) throw new Error('const ' + name); return m[0]; }
function grabBlock(decl) { const lines = src.split('\n'); let s = -1; for (let i = 0; i < lines.length; i++) if (lines[i].startsWith(decl + ' =')) { s = i; break; } const out = []; for (let i = s; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; } return out.join('\n'); }
function grabFunc(name) { const idx = src.search(new RegExp('function ' + name + '\\b')); if (idx < 0) throw new Error('func ' + name); let i = src.indexOf('{', idx), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } } return src.slice(idx, i + 1); }

const code = `
${grabConst('QUAL')}
${grabConst('QUAL_MUL')}
${grabBlock('const GEAR')}
${grabConst('stageIsBoss')}
${grabFunc('newGearUid')}
${grabFunc('rollQual')}
${grabFunc('weightedPick')}
${grabFunc('rollGearDrops')}
let bossEvery = 10;
var accounts = { users: { u1: { gearSeq: 0 } } };
function stageNeedFor(s) { return 1; }
__api = { rollGearDrops, rollQual, weightedPick, GEAR, setBossEvery: (v) => { bossEvery = v; }, accounts };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { rollGearDrops, weightedPick, GEAR, setBossEvery, accounts } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

function mkPlayer(st, gear) {
  return { stage: st, gear: gear || { head: null, chest: null, boots: null, neck: null, gloves: null, relic: null }, gd: [], gearTaken: false, user: 'u1' };
}

// 1. 5000 次 st=5 件数分布（45/40/13/2 附近，±2 个百分点）
const dist = [0, 0, 0, 0];
for (let i = 0; i < 5000; i++) {
  const p = mkPlayer(5);
  rollGearDrops(p);
  dist[Math.min(3, p.gd.length)]++;
}
const pct = dist.map(n => n / 5000 * 100);
console.log('  件数分布 0/1/2/3 = ' + pct.map(x => x.toFixed(1) + '%').join(' / '));
check('0 件 ≈ 45%', Math.abs(pct[0] - 45) <= 2);
check('1 件 ≈ 40%', Math.abs(pct[1] - 40) <= 2);
check('2 件 ≈ 13%', Math.abs(pct[2] - 13) <= 2);
check('3 件 ≈ 2%', Math.abs(pct[3] - 2) <= 2);

// 2. Boss 关件数明显偏高
let nonBossAvg = 0, bossAvg = 0;
for (let i = 0; i < 5000; i++) { const p = mkPlayer(5); rollGearDrops(p); nonBossAvg += p.gd.length; }
for (let i = 0; i < 5000; i++) { const p = mkPlayer(10); rollGearDrops(p); bossAvg += p.gd.length; }
nonBossAvg /= 5000; bossAvg /= 5000;
console.log('  非 Boss 平均=' + nonBossAvg.toFixed(2) + ' Boss 平均=' + bossAvg.toFixed(2));
check('Boss 关件数偏高(+1)', bossAvg > nonBossAvg + 0.5);

// 3. 同部位已穿的 id 出现次数约为其他的一半
const headWorn = { head: { uid: 'g0', gid: 'g_head_lava', q: 'white' }, chest: null, boots: null, neck: null, gloves: null, relic: null };
let headHit = 0, otherHit = 0, total = 0;
for (let i = 0; i < 8000; i++) {
  const p = mkPlayer(15, headWorn);
  rollGearDrops(p);
  for (const g of p.gd) {
    total++;
    if (GEAR[g.gid].slot === 'head') headHit++;
    else otherHit++;
  }
}
// 理论上 head（已穿）权重 0.5，其余 5 部位权重 1，所以 head 占比 ≈ 3/(3+30) ≈ 9.1%
const headPct = total ? headHit / total * 100 : 0;
console.log('  已穿 head 命中=' + headHit + ' 其他=' + otherHit + '（head 占比 ' + headPct.toFixed(1) + '%，理论 9.1%）');
check('同部位已穿权重减半（head 占比 9.1%±2pp）', Math.abs(headPct - 9.1) <= 2, headPct.toFixed(1) + '%');

// 4. 同一轮掉落不重复 id
let dup = 0;
for (let i = 0; i < 5000; i++) {
  const p = mkPlayer(15);
  rollGearDrops(p);
  const ids = p.gd.map(g => g.gid);
  if (new Set(ids).size !== ids.length) dup++;
}
check('同一轮不重复 id', dup === 0);

// 5. uid 全局唯一（gearSeq 递增）
const seen = new Set();
let uidUnique = true;
for (let i = 0; i < 2000; i++) {
  const p = mkPlayer(15);
  rollGearDrops(p);
  for (const g of p.gd) { if (seen.has(g.uid)) uidUnique = false; seen.add(g.uid); }
}
check('uid 全局唯一', uidUnique);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
