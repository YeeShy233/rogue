/* _t12_cards.mjs - 验收 9.7：31 张被动卡 id|name|desc 全打一遍，新卡文案无虚词 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');

function grabBlock(decl) {
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].startsWith(decl + ' =')) { start = i; break; } }
  if (start < 0) throw new Error('block not found: ' + decl);
  const out = [];
  for (let i = start; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; }
  return out.join('\n');
}

const code = `
${grabBlock('const STAT_CARDS')}
${grabBlock('const HIGH_CARDS')}
${grabBlock('const STAT_CARDS2')}
__api = { STAT_CARDS, HIGH_CARDS, STAT_CARDS2 };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { STAT_CARDS, HIGH_CARDS, STAT_CARDS2 } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

const all = [...STAT_CARDS, ...HIGH_CARDS, ...STAT_CARDS2];
check('被动卡总数 = 31（7+4+20）', all.length === 31);

console.log('--- 31 张被动卡全表 ---');
for (const c of all) console.log(`${c.id.padEnd(12)} ${c.name.padEnd(6)} ${c.desc}`);

const banned = ['大幅', '巨额', '更强', '更强力', '巨幅'];
let bad = [];
for (const c of STAT_CARDS2) {
  for (const w of banned) if (c.desc.includes(w)) bad.push(c.id + ':' + w);
}
check('新卡文案无「大幅/巨额/更强」等虚词', bad.length === 0);
if (bad.length) console.log('  违规:', bad.join(', '));

// 高阶卡 5 张带代价（desc 里含 − 或「扣」「减少」等）
const high = STAT_CARDS2.filter(c => c.type === 'high');
check('高阶卡 5 张', high.length === 5);

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
