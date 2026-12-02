/* _t9_cards.mjs - 把 server.mjs 里全部卡面文案打印一遍（id | name | desc） */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');

/* 每个表都是一行一行写的、以独立成行的 };/]; 结尾，按行抓取最稳 */
function grab(decl) {
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith(decl + ' =')) { start = i; break; }
  }
  if (start < 0) throw new Error('not found: ' + decl);
  const out = [];
  for (let i = start; i < lines.length; i++) {
    out.push(lines[i]);
    if (/^\s*[}\]];\s*$/.test(lines[i])) break;
  }
  return out.join('\n');
}

const code = `
  const lvDmg = (lv) => 1 + (lv - 1) * 0.25;
  const lvCd = (lv) => Math.pow(0.9, lv - 1);
  ${grab('const META_UP')}
  ${grab('const STAT_CARDS')}
  ${grab('const HIGH_CARDS')}
  ${grab('const WEAPONS')}
  ${grab('const SKILLS')}
  ${grab('const EVOLVE')}
  __result = { META_UP, STAT_CARDS, HIGH_CARDS, WEAPONS, SKILLS, EVOLVE };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { META_UP, STAT_CARDS, HIGH_CARDS, WEAPONS, SKILLS, EVOLVE } = ctx.__result;

console.log('=== 武器卡（新武器 + Lv.2~5）===');
for (const [id, def] of Object.entries(WEAPONS)) {
  console.log(`w:${id} | ${def.name} | 新武器 · ${def.desc(1)}`);
  for (let lv = 2; lv <= def.maxLv; lv++) {
    console.log(`w:${id} | ${def.name} Lv.${lv} | ${def.desc(lv)}`);
  }
}

console.log('\n=== 技能卡（新技能 + Lv.2~3）===');
for (const [id, def] of Object.entries(SKILLS)) {
  console.log(`s:${id} | ${def.name} | 新技能 · ${def.desc(1)}`);
  for (let lv = 2; lv <= def.maxLv; lv++) {
    console.log(`s:${id} | ${def.name} Lv.${lv} | ${def.desc(lv)}`);
  }
}

console.log('\n=== 被动卡 ===');
for (const c of STAT_CARDS) console.log(`${c.id} | ${c.name} | ${c.desc}`);
for (const c of HIGH_CARDS) console.log(`${c.id} | ${c.name} | ${c.desc}`);

console.log('\n=== 局外基地卡 ===');
for (const [id, def] of Object.entries(META_UP)) console.log(`${id} | ${def.name} | ${def.desc}`);

console.log('\n=== 进化卡 ===');
for (const [id, def] of Object.entries(EVOLVE)) console.log(`e:${id} | 进化 · ${def.name} | ${def.desc}`);
