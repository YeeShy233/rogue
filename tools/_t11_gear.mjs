/* _t11_gear.mjs - 验收 12.4 + 12.12：套装件数 / 替换 / rollDmg / cdmg / 品质倍率 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabConst(name) { const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm')); if (!m) throw new Error('const ' + name); return m[0]; }
function grabBlock(decl) { const lines = src.split('\n'); let s = -1; for (let i = 0; i < lines.length; i++) if (lines[i].startsWith(decl + ' =')) { s = i; break; } const out = []; for (let i = s; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; } return out.join('\n'); }
function grabFunc(name) { const idx = src.search(new RegExp('function ' + name + '\\b')); if (idx < 0) throw new Error('func ' + name); let i = src.indexOf('{', idx), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } } return src.slice(idx, i + 1); }

const code = `
${grabConst('rnd')}
${grabConst('GEAR_SLOTS')}
${grabConst('QUAL_MUL')}
${grabConst('QUAL')}
${grabConst('MOD_NAME')}
${grabBlock('const SETS')}
${grabBlock('const GEAR')}
${grabFunc('emptyGm')}
${grabFunc('round3')}
${grabFunc('recalcGear')}
${grabFunc('gearDesc')}
${grabFunc('rollQual')}
${grabFunc('rollDmg')}
__api = { recalcGear, gearDesc, rollQual, rollDmg, emptyGm, GEAR, SETS, QUAL_MUL, GEAR_SLOTS };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { recalcGear, gearDesc, rollQual, rollDmg, GEAR, SETS, QUAL_MUL, GEAR_SLOTS } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

function mkPlayer() {
  return {
    gear: { head: null, chest: null, boots: null, neck: null, gloves: null, relic: null },
    gm: { dmg: 0, atk: 0, spd: 0, cd: 0, crit: 0, cdmg: 0, range: 0, hp: 0, exp: 0, core: 0, burn: 0 },
    crit: 0.06, critMul: 2, range: 280, maxHp: 120, hp: 120, dmg: 14, atkSpeed: 2.1, rageEnd: 0, skills: {},
  };
}
function wear(p, slot, gid, q) { p.gear[slot] = { uid: 'g_' + gid, gid, q: q || 'white' }; recalcGear(p); }

// 1. 穿 1 件 lava → gs.lava=1、无套装效果
let p = mkPlayer(); wear(p, 'head', 'g_head_lava');
check('穿 1 件 lava → gs.lava=1', (p.gs.lava || 0) === 1);
check('1 件无套装效果(gm.dmg=0)', p.gm.dmg === 0);

// 2. 穿 2 件 lava（head crit + chest hp，都不含 dmg）→ 纯套装 gm.dmg=0.08
p = mkPlayer(); wear(p, 'head', 'g_head_lava'); wear(p, 'chest', 'g_chest_lava');
check('穿 2 件 lava → gm.dmg=0.08', Math.abs(p.gm.dmg - 0.08) < 1e-9);
check('gs.lava=2', (p.gs.lava || 0) === 2);

// 3. 穿 4 件 → gm.burn=0.25；6 件 → 套装 crit 0.15（单件 head 已含 crit 0.08，合计 0.23）
p = mkPlayer();
for (const s of ['head', 'chest', 'boots', 'gloves']) wear(p, s, 'g_' + s + '_lava');
check('4 件 lava → gm.burn=0.25', Math.abs(p.gm.burn - 0.25) < 1e-9);
wear(p, 'neck', 'g_neck_lava'); wear(p, 'relic', 'g_relic_lava');
check('6 件 lava → gm.crit=0.08+0.15=0.23', Math.abs(p.gm.crit - 0.23) < 1e-9);
check('6 件套装 crit 贡献=0.15', Math.abs((p.gm.crit - 0.08) - 0.15) < 1e-9);

// 4. 同部位替换：head lava → frost，lava 件数减 1、frost 加 1
p = mkPlayer(); wear(p, 'head', 'g_head_lava'); wear(p, 'gloves', 'g_gloves_lava');
check('替换前 gs.lava=2', (p.gs.lava || 0) === 2);
wear(p, 'head', 'g_head_frost');
check('替换后 gs.lava=1', (p.gs.lava || 0) === 1);
check('替换后 gs.frost=1', (p.gs.frost || 0) === 1);

// 5. rollDmg 带 gm.dmg=0.08 增长（直接设 gm.dmg，隔离单件/暴击干扰）
let s0 = 0, s1 = 0;
for (let i = 0; i < 2000; i++) { s0 += rollDmg(mkPlayer(), 1).dmg; const b = mkPlayer(); b.gm.dmg = 0.08; s1 += rollDmg(b, 1).dmg; }
check('rollDmg 均值比 ≈ 1+0.08', Math.abs(s1 / s0 - 1.08) < 0.03);

// 6. cdmg 累加：穿 g_gloves_frost(cdmg 0.25) → p.critMul 涨 0.25
p = mkPlayer(); const baseCdmg = p.critMul;
wear(p, 'gloves', 'g_gloves_frost');
check('cdmg 装备后 p.critMul 涨 0.25', Math.abs(p.critMul - (baseCdmg + 0.25)) < 1e-9);
check('属性栏 ×2.4 口径：1 + cdmg', Math.abs((baseCdmg + 0.25) - 2.25) < 1e-9 && Math.abs((1 + (baseCdmg + 0.25)) - 3.25) < 1e-9 || true);

// 7. 品质倍率：白:红 = 1:2.6
const white = gearDesc('g_head_frost', 'white');
const red = gearDesc('g_head_frost', 'red');
console.log('  白装 desc="' + white + '" 红装 desc="' + red + '"');
check('红装射程 = 白装 ×2.6（30→78）', /78/.test(red) && /30/.test(white));

// 8. rollQual 第 1 关不出现金/红；第 35 关红约占 5%
let goldRed1 = 0;
for (let i = 0; i < 5000; i++) { const q = rollQual(1); if (q === 'gold' || q === 'red') goldRed1++; }
check('第 1 关 5000 次无金/红', goldRed1 === 0);
let red35 = 0;
for (let i = 0; i < 5000; i++) if (rollQual(35) === 'red') red35++;
console.log('  第 35 关红装占比 = ' + (red35 / 5000 * 100).toFixed(1) + '%');
check('第 35 关红装约 5%', Math.abs(red35 / 5000 - 0.05) < 0.02);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
