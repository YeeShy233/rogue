import fs from 'fs';

/* 单元验证：从 server.mjs 源码里提取纯函数/数据段，在隔离作用域执行，
   验证 #2（12 武器可抽）、#5（槽满不出新技能）、#6（第 3 关前无技能卡）、
   #13（每组被动 ≤ 1）、#14（暴击溢出折算伤害）。 */

const src = fs.readFileSync('server.mjs', 'utf8');

const rndLine = 'const rnd = (a, b) => a + Math.random() * (b - a);';
const d2Line = 'const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };';

function sliceBetween(startMarker, endMarker) {
  const i = src.indexOf(startMarker);
  const j = src.indexOf(endMarker, i);
  if (i < 0 || j < 0) throw new Error('找不到段: ' + startMarker);
  return src.slice(i, j);
}

const dataBlock = sliceBetween('const STAT_CARDS = [', 'function applyUpgrade');
const evolveBlock = sliceBetween('const EVOLVE = {', 'function tickProjectiles');
const rollDmgBlock = sliceBetween('function rollDmg(p, mul) {', 'function killMonster');

const code = rndLine + '\n' + d2Line + '\n' + dataBlock + '\n' + evolveBlock + '\n' + rollDmgBlock + '\n' +
  'return { WEAPONS, SKILLS, SKILL_SLOTS, WEAPON_SLOTS, STAT_CARDS, HIGH_CARDS, rollWeaponOffers, rollSkillOffers, rollOffers, rollDmg, lvDmg, lvCd, ownedWeapons };';

const api = new Function(code)();

/* #13：连抽 50 组，每组（w 组 + s 组）被动卡数量 ≤ 1 */
let badPassive = 0;
let wPassiveSeen = false, sPassiveSeen = false;
for (let i = 0; i < 50; i++) {
  const p = { stage: 10, weapons: { shield: 5, chain: 5, burst: 5, flame: 5 }, skills: { storm: 2, meteor: 2 } };
  const w = api.rollWeaponOffers(p);
  const s = api.rollSkillOffers(p);
  const wPassive = w.filter(c => c.id.startsWith('u:')).length;
  const sPassive = s.filter(c => c.id.startsWith('u:')).length;
  if (wPassive > 1 || sPassive > 1) badPassive++;
  if (wPassive > 0) wPassiveSeen = true;
  if (sPassive > 0) sPassiveSeen = true;
}
console.log('[#13] 被动>1 的组数:', badPassive, '/ 50（应为 0）');
console.log('[#13] 上组出现过被动:', wPassiveSeen, '下组出现过被动:', sPassiveSeen);

/* #2：大量抽样，看 12 把武器是否都能抽到（空槽时） */
const seen = new Set();
for (let i = 0; i < 3000; i++) {
  const p = { stage: 5, weapons: {}, skills: {} };
  for (const c of api.rollWeaponOffers(p)) if (c.id.startsWith('w:')) seen.add(c.id.slice(2));
}
const allWeapons = Object.keys(api.WEAPONS);
console.log('[#2] 武器总数:', allWeapons.length, '抽样覆盖数:', seen.size);
console.log('[#2] 未覆盖:', allWeapons.filter(w => !seen.has(w)).join(',') || '（无，全覆盖）');

/* #5：槽满 6 个后不再出「新技能」卡（fresh:true） */
let sawFresh = false, sawUpgrade = false;
for (let i = 0; i < 100; i++) {
  const p = { stage: 10, weapons: {}, skills: { storm: 3, meteor: 3, venom: 3, freeze: 3, heal: 3, rage: 3 } };
  for (const c of api.rollSkillOffers(p)) {
    if (c.id.startsWith('s:')) {
      if (c.fresh) sawFresh = true;
      else sawUpgrade = true;
    }
  }
}
console.log('[#5] 槽满后出现新技能卡:', sawFresh, '（应为 false）出现升级卡:', sawUpgrade);

/* #6：第 3 关前技能池空，第 3 关后非空 */
const s1 = api.rollSkillOffers({ stage: 1, weapons: {}, skills: {} }).length;
const s2 = api.rollSkillOffers({ stage: 2, weapons: {}, skills: {} }).length;
const s3 = api.rollSkillOffers({ stage: 3, weapons: {}, skills: {} }).length;
console.log('[#6] stage1 技能卡数:', s1, 'stage2:', s2, '（应都为 0）stage3:', s3, '（应 >0）');

/* #14：暴击溢出，crit=1.25 平均伤害约为 crit=1.0 的 1.0625 倍（±5%） */
function avgDmg(crit) {
  let sum = 0; const n = 200000;
  const p = { dmg: 100, crit, critMul: 2, skills: {}, rageEnd: 0 };
  for (let i = 0; i < n; i++) sum += api.rollDmg(p, 1).dmg;
  return sum / n;
}
const d10 = avgDmg(1.0);
const d125 = avgDmg(1.25);
const ratio = d125 / d10;
console.log('[#14] crit=1.0 平均:', d10.toFixed(2), 'crit=1.25 平均:', d125.toFixed(2), '比值:', ratio.toFixed(4), '（期望 1.0625，±5%）');
console.log('[#14] crit=1 时溢出倍率应=1：', (Math.max(0, 1 - 1) * 0.25 + 1).toFixed(4));
