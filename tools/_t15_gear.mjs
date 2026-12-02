/* _t15_gear.mjs - v0.16.0 离线验收：装备词条 / 洗练 / 合成 / 强化
   词条条数按品质、老存档(无 g.a)属性不变、洗练价格封顶、合成校验、强化 0→5 倍率 */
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
${grabConst('QUAL')}
${grabConst('QUAL_CN')}
${grabConst('QUAL_COLOR')}
${grabConst('QUAL_MUL')}
${grabConst('QUAL_PRICE')}
${grabConst('GEAR_SLOTS')}
${grabConst('BAG_CAP')}
${grabConst('MOD_NAME')}
${grabBlock('const SETS')}
${grabBlock('const GEAR')}
${grabBlock('const AFFIX_POOL')}
${grabConst('AFFIX_COUNT')}
${grabFunc('emptyGm')}
${grabFunc('round3')}
${grabFunc('recalcGear')}
${grabFunc('gearDesc')}
${grabFunc('newGearUid')}
${grabFunc('gearItem')}
${grabFunc('affixText')}
${grabFunc('rollAffixes')}
${grabFunc('rerollCost')}
${grabFunc('gearReroll')}
${grabFunc('gearFuse')}
${grabFunc('gearUp')}
globalThis.__api = { QUAL, QUAL_MUL, QUAL_PRICE, GEAR, SETS, AFFIX_POOL, AFFIX_COUNT, MOD_NAME, GEAR_SLOTS, BAG_CAP,
  emptyGm, round3, recalcGear, gearItem, affixText, rollAffixes, rerollCost, gearReroll, gearFuse, gearUp };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const api = ctx.__api;
const { QUAL, QUAL_MUL, QUAL_PRICE, GEAR, AFFIX_POOL, AFFIX_COUNT, MOD_NAME, GEAR_SLOTS, BAG_CAP, recalcGear, gearItem, rollAffixes, rerollCost, gearReroll, gearFuse, gearUp } = api;

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra !== undefined ? '  (' + extra + ')' : '')); if (!c) ok = false; };

function mkPlayer() {
  return {
    crit: 0.06, critMul: 2, range: 280, maxHp: 120, hp: 120, speed: 260, dmg: 14, atkSpeed: 2.1,
    gear: { head: null, chest: null, boots: null, neck: null, gloves: null, relic: null },
    gm: null, gs: {}, _gmCrit: 0, _gmCdmg: 0, _gmRange: 0, _gmHp: 0, _gmMaxHpMul: 0,
  };
}

/* 1. 词条条数按品质对得上；AFFIX_POOL 含 leech */
check('AFFIX_POOL 有 leech', !!AFFIX_POOL.leech && AFFIX_POOL.leech.name === '击杀回血');
check('MOD_NAME 有 leech', MOD_NAME.leech === '击杀回血');
for (const q of ['white', 'green', 'blue', 'purple', 'gold', 'red']) {
  const n = AFFIX_COUNT[q];
  for (let i = 0; i < 20; i++) {
    const a = rollAffixes(q);
    if (a.length !== n) { check(`rollAffixes(${q}) = ${n} 条`, false, a.length); break; }
    if (i === 19) check(`rollAffixes(${q}) = ${n} 条`, true);
  }
}

/* 2. 老存档无 g.a：属性与 v0.14.2 一致（无词条、无强化） */
{
  const p = mkPlayer();
  p.gear.gloves = { uid: 'g1', gid: 'g_gloves_lava', q: 'green' };   // dmg 0.08 ×1.2 = 0.096
  recalcGear(p);
  check('无词条绿熔拳 dmg=0.096', p.gm.dmg === 0.096, p.gm.dmg);
  check('无词条无 leech', p.gm.leech === 0);
  const p2 = mkPlayer();
  p2.gear.gloves = { uid: 'g1', gid: 'g_gloves_lava', q: 'green', a: [], lv: 0 };
  recalcGear(p2);
  check('g.a=[]/lv=0 与无词条一致', p2.gm.dmg === 0.096 && p2.gm.dmg === p.gm.dmg);
}

/* 3. 词条与强化倍率进 recalcGear */
{
  const p = mkPlayer();
  p.gear.gloves = { uid: 'g1', gid: 'g_gloves_lava', q: 'green', a: [{ k: 'dmg', v: 0.05 }] };
  recalcGear(p);
  check('词条 dmg 叠加 (0.096+0.05=0.146)', p.gm.dmg === 0.146, p.gm.dmg);
}
{
  const p = mkPlayer();
  p.gear.gloves = { uid: 'g1', gid: 'g_gloves_lava', q: 'green', lv: 5 };   // 0.08×1.2×1.25=0.12
  recalcGear(p);
  check('强化满级 dmg ×1.25 = 0.12', p.gm.dmg === 0.12, p.gm.dmg);
}
{
  const p = mkPlayer();
  p.gear.gloves = { uid: 'g1', gid: 'g_gloves_lava', q: 'green', lv: 5, a: [{ k: 'dmg', v: 0.05 }] };  // 0.12 + 0.05×1.25 = 0.1825
  recalcGear(p);
  check('词条也吃强化倍率 (0.12+0.0625→round3=0.183)', Math.abs(p.gm.dmg - 0.183) < 1e-9, p.gm.dmg);
}

/* 4. 洗练价格公式 + 白装拒绝 + 晶核不够 */
check('rerollCost rr=0 = 0.5×', rerollCost({ q: 'blue', rr: 0 }) === Math.round(30 * 0.5), rerollCost({ q: 'blue', rr: 0 }));
check('rerollCost rr=1 = 1.0×', rerollCost({ q: 'blue', rr: 1 }) === 30);
check('rerollCost rr=9 = 5.0×', rerollCost({ q: 'blue', rr: 9 }) === 150);
check('rerollCost rr=99 封顶 9', rerollCost({ q: 'blue', rr: 99 }) === 150);
check('白装拒绝', !!gearReroll({ bag: [{ uid: 'w', gid: 'g_gloves_lava', q: 'white' }], cores: 999 }, 'w').err);
check('晶核不够拒绝', !!gearReroll({ bag: [{ uid: 'g1', gid: 'g_gloves_lava', q: 'blue' }], cores: 0 }, 'g1').err);
{
  const u = { bag: [{ uid: 'g1', gid: 'g_gloves_lava', q: 'blue', a: [] }], cores: 100 };
  const r = gearReroll(u, 'g1');
  check('洗练成功扣晶核 rr=1', r.ok && u.cores === 85 && u.bag[0].rr === 1, 'cores=' + u.cores + ' rr=' + u.bag[0].rr);
  const a0 = u.bag[0].a;
  const r2 = gearReroll(u, 'g1');
  check('二次洗练扣晶核 rr=2', r2.ok && u.cores === 85 - 30 && u.bag[0].rr === 2);
}

/* 5. 合成：3 同部位同品质成功、异部位/异品质/红装/数量错 拒绝 */
check('数量不是 3 拒绝', !!gearFuse({ bag: [], gearSeq: 0 }, ['a', 'b']).err);
check('异部位拒绝', !!gearFuse({ bag: [{ uid: 'a', gid: 'g_gloves_lava', q: 'green' }, { uid: 'b', gid: 'g_head_lava', q: 'green' }, { uid: 'c', gid: 'g_gloves_wild', q: 'green' }], gearSeq: 0 }, ['a', 'b', 'c']).err);
check('异品质拒绝', !!gearFuse({ bag: [{ uid: 'a', gid: 'g_gloves_lava', q: 'green' }, { uid: 'b', gid: 'g_gloves_frost', q: 'blue' }, { uid: 'c', gid: 'g_gloves_wild', q: 'green' }], gearSeq: 0 }, ['a', 'b', 'c']).err);
check('红装拒绝', !!gearFuse({ bag: [{ uid: 'a', gid: 'g_gloves_lava', q: 'red' }, { uid: 'b', gid: 'g_gloves_frost', q: 'red' }, { uid: 'c', gid: 'g_gloves_wild', q: 'red' }], gearSeq: 0 }, ['a', 'b', 'c']).err);
{
  const u = { bag: [{ uid: 'a', gid: 'g_gloves_lava', q: 'green' }, { uid: 'b', gid: 'g_gloves_frost', q: 'green' }, { uid: 'c', gid: 'g_gloves_wild', q: 'green' }], cores: 0, gearSeq: 0 };
  const r = gearFuse(u, ['a', 'b', 'c']);
  check('合成成功 3→1', r.ok && u.bag.length === 1, 'len=' + u.bag.length);
  check('产出蓝色', u.bag[0].q === 'blue', u.bag[0].q);
  check('产出同部位(手套)', GEAR[u.bag[0].gid].slot === 'gloves', GEAR[u.bag[0].gid].slot);
  check('产出带 src=fuse', u.bag[0].src === 'fuse');
  check('产出词条已 roll', Array.isArray(u.bag[0].a) && u.bag[0].a.length === AFFIX_COUNT.blue);
}

/* 6. 强化：0→5 费用与倍率、晶核不够、+5 拒绝 */
{
  const u = { bag: [{ uid: 'g1', gid: 'g_gloves_lava', q: 'green' }], cores: 1000 };
  let cost = 0;
  for (let i = 1; i <= 5; i++) { const r = gearUp(u, 'g1'); cost += r.cost; }
  check('强化 5 次到 +5', u.bag[0].lv === 5, 'lv=' + u.bag[0].lv);
  check('累计费用 10+20+30+40+50=150', cost === 150 && u.cores === 850, 'cost=' + cost + ' cores=' + u.cores);
  check('+5 再点拒绝', !!gearUp(u, 'g1').err);
  check('晶核不够拒绝', !!gearUp({ bag: [{ uid: 'g1', gid: 'g_gloves_lava', q: 'green' }], cores: 0 }, 'g1').err);
}

/* 7. gearItem 输出 lv / affix / +N 名字 */
{
  const gi = gearItem({ uid: 'g1', gid: 'g_gloves_lava', q: 'green', lv: 2, a: [{ k: 'dmg', v: 0.05 }] });
  check('名字带 +2', gi.name === '熔拳 +2', gi.name);
  check('affix 输出 {k,v,cn}', gi.affix.length === 1 && gi.affix[0].k === 'dmg' && gi.affix[0].cn === '伤害');
  check('desc 含词条', gi.desc.includes('词条'), gi.desc);
  check('lv 输出', gi.lv === 2);
  check('rr 输出', gi.rr === 0);
}

console.log(ok ? 'ALL PASS' : 'HAS FAIL');
process.exit(ok ? 0 : 1);
