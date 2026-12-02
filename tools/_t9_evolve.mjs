/* _t9_evolve.mjs - 验收 9.4：武器进化触发与 applyUpgrade（直接 vm 提取函数，确定性） */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');

/* 提取单行 const */
function grabConst(name) {
  const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm'));
  if (!m) throw new Error('const not found: ' + name);
  return m[0];
}
/* 提取多行对象/数组字面量（以独立成行 };/]; 结尾） */
function grabBlock(decl) {
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].startsWith(decl + ' =')) { start = i; break; } }
  if (start < 0) throw new Error('block not found: ' + decl);
  const out = [];
  for (let i = start; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; }
  return out.join('\n');
}
/* 提取函数（花括号配对） */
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
${grabBlock('const SKILLS2')}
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
${grabFunc('offersIds')}
${grabFunc('applyUpgrade')}
__api = { rollWeaponOffers, applyUpgrade, WEAPONS, EVOLVE };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { rollWeaponOffers, applyUpgrade, WEAPONS, EVOLVE } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

/* 构造玩家：shield 满级 Lv5，未进化 */
const mk = () => ({
  id: 'p1', x: 0, y: 0, stage: 6, level: 5, weapons: { shield: 5 }, evolved: {}, skills: {},
  cdShield: 0, cdChain: 0, cdBurst: 0, cdFlame: 0, cdFrost: 0, cdDagger: 0,
  dmg: 14, range: 280, crit: 0.06, critMul: 2, atkSpeed: 2.1, maxHp: 120, hp: 120,
});

// 1. 满级 shield 未进化 → 多次 roll 应出现 e:shield
const p = mk();
let sawEvo = false, sawWShield = false;
for (let i = 0; i < 200; i++) {
  const offers = rollWeaponOffers(p);
  for (const c of offers) {
    if (c.id === 'e:shield') sawEvo = true;
    if (c.id === 'w:shield') sawWShield = true;
  }
}
check('满级 shield 出现进化卡 e:shield', sawEvo);
check('满级后不再出普通 w:shield', !sawWShield);

// 2. applyUpgrade('e:shield') → evolved.shield=1, weapons.shield=5
applyUpgrade(p, 'e:shield');
check('applyUpgrade 后 evolved.shield===1', p.evolved.shield === 1);
check('applyUpgrade 后 weapons.shield===5', p.weapons.shield === 5);

// 3. 进化后再 roll，不再出 w:shield 也不再出 e:shield
sawEvo = false; sawWShield = false;
for (let i = 0; i < 200; i++) {
  for (const c of rollWeaponOffers(p)) {
    if (c.id === 'e:shield') sawEvo = true;
    if (c.id === 'w:shield') sawWShield = true;
  }
}
check('进化后不再出 e:shield', !sawEvo);
check('进化后不再出 w:shield', !sawWShield);

// 4. 防伪造：武器不满 5 级直接 applyUpgrade('e:shield') 应被拒
const p2 = mk(); p2.weapons.shield = 3;
applyUpgrade(p2, 'e:shield');
check('Lv3 伪造进化被拒(evolved 未写)', !p2.evolved.shield);

// 5. 原有六条进化线均保留（任务 10 又追加 6 条，总数变为 12）
check('EVOLVE 老六条齐全', ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger'].every(k => !!EVOLVE[k]));
check('EVOLVE 总数 12（任务 10 追加 6 条）', Object.keys(EVOLVE).length === 12);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
