/* _t12_evo.mjs - 验收 9.5：EVOLVE_B 六条 B 分支（出卡 / 进化 / 互斥 / 旧档兼容），纯 vm 确定性 */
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
var effects = [];
${grabConst('WEAPON_SLOTS')}
${grabConst('REROLL_MAX')}
${grabConst('SKILL_SLOTS')}
${grabConst('lvDmg')}
${grabConst('lvCd')}
${grabBlock('const WEAPONS')}
${grabBlock('const WEAPONS2')}
${grabBlock('const SKILLS')}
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
${grabFunc('rollOffers')}
${grabFunc('applyUpgrade')}
__api = { rollWeaponOffers, applyUpgrade, WEAPONS, EVOLVE, EVOLVE_B };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { rollWeaponOffers, applyUpgrade, WEAPONS, EVOLVE, EVOLVE_B } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

const mk = (weapons) => ({
  id: 'p1', x: 0, y: 0, stage: 6, level: 5, weapons, evolved: {}, skills: {},
  cdShield: 0, cdChain: 0, cdBurst: 0, cdFlame: 0, cdFrost: 0, cdDagger: 0,
  dmg: 14, range: 280, crit: 0.06, critMul: 2, atkSpeed: 2.1, maxHp: 120, hp: 120,
});

// 1. EVOLVE_B 六条都定义；老 EVOLVE 六条仍在（任务 10 之后 EVOLVE 共 12 条，B 仍只有 6 条）
check('EVOLVE_B 含 6 条', Object.keys(EVOLVE_B).length === 6);
check('老 EVOLVE 六条仍在', ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger'].every(k => !!EVOLVE[k]));
check('EVOLVE_B 键全部在 EVOLVE 里（A/B 成对）', Object.keys(EVOLVE_B).every(k => !!EVOLVE[k]));

// 2. shield Lv5 满级未进化 → 应出现 A 卡 e:shield 与 B 卡 e:shield:b
const p = mk({ shield: 5 });
let sawA = false, sawB = false, sawW = false;
for (let i = 0; i < 300; i++) {
  for (const c of rollWeaponOffers(p)) {
    if (c.id === 'e:shield') sawA = true;
    if (c.id === 'e:shield:b') sawB = true;
    if (c.id === 'w:shield') sawW = true;
  }
}
check('满级 shield 出 A 卡 e:shield', sawA);
check('满级 shield 出 B 卡 e:shield:b', sawB);
check('满级后不再出普通 w:shield', !sawW);

// 3. applyUpgrade('e:shield:b') → evolved.shield===2
applyUpgrade(p, 'e:shield:b');
check('B 分支进化后 evolved.shield===2', p.evolved.shield === 2);

// 4. A/B 不能同时进化：已 B 进化，再 applyUpgrade('e:shield') 应被拒
applyUpgrade(p, 'e:shield');
check('B 进化后再选 A 被拒（仍===2）', p.evolved.shield === 2);

// 5. 进化后不再出任何该武器卡（A/B/普通）
sawA = false; sawB = false; sawW = false;
for (let i = 0; i < 300; i++) {
  for (const c of rollWeaponOffers(p)) {
    if (c.id === 'e:shield') sawA = true;
    if (c.id === 'e:shield:b') sawB = true;
    if (c.id === 'w:shield') sawW = true;
  }
}
check('进化后不再出 e:shield', !sawA);
check('进化后不再出 e:shield:b', !sawB);
check('进化后不再出 w:shield', !sawW);

// 6. 六条 B 分支都能通过 applyUpgrade 进化
for (const wid of ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger']) {
  const q = mk({ [wid]: 5 });
  applyUpgrade(q, 'e:' + wid + ':b');
  check('B 分支进化 ' + wid + ' → evolved=' + q.evolved[wid], q.evolved[wid] === 2);
}

// 7. 旧存档兼容：evolved=1（A 分支）时读得懂，不再出任何该武器卡
const old = mk({ shield: 5 });
old.evolved.shield = 1;
let sawAny = false;
for (let i = 0; i < 300; i++) {
  for (const c of rollWeaponOffers(old)) {
    if (c.id === 'w:shield' || c.id === 'e:shield' || c.id === 'e:shield:b') sawAny = true;
  }
}
check('旧存档 evolved.shield=1 不再出该武器任何卡', !sawAny);

// 8. 防伪造：武器不满 5 级 applyUpgrade('e:shield:b') 被拒
const p2 = mk({ shield: 3 });
applyUpgrade(p2, 'e:shield:b');
check('Lv3 伪造 B 进化被拒', !p2.evolved.shield);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
