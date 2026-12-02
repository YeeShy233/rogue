/* _t15_stacks.mjs - 被动卡叠层：cards 记层数、卡面 desc 加「已叠 N 层」，
   且不能改到所有房间共用的静态表 */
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
${grabConst('lvDmg')}
${grabConst('lvCd')}
${grabBlock('const WEAPONS')}
${grabBlock('const WEAPONS2')}
${grabBlock('const SKILLS')}
${grabBlock('const SKILLS2')}
${grabBlock('const STAT_CARDS')}
${grabBlock('const STAT_CARDS2')}
${grabFunc('decorateOffers')}
;({ decorateOffers, STAT_CARDS2, STAT_CARDS })
`;
const ctx = vm.createContext({ Math, Object, String, Number, Array, JSON });
const { decorateOffers, STAT_CARDS2, STAT_CARDS } = vm.runInContext(code, ctx);

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra ? '  ' + extra : '')); if (!c) ok = false; };

/* 1. 叠过两层的玩家：被动卡带 st=2，desc 追加「已叠 2 层」 */
const def = STAT_CARDS.find(x => x.id === 'u:dmg');
const p = { weapons: {}, skills: {}, cards: { 'u:dmg': 2 } };
const raw = { id: 'u:dmg', name: def.name, desc: def.desc };
const offers = { w: [], s: [], p: [raw] };
decorateOffers(p, offers);
const c = offers.p[0];
check('被动卡 st 记为已有层数', c.st === 2, 'st=' + c.st);
check('卡面 desc 追加层数', String(c.desc).includes('已叠 2 层'), c.desc);
check('生成的是副本不是静态表对象', c !== raw);
check('静态表 desc 没被改写', STAT_CARDS.find(x => x.id === 'u:dmg').desc === def.desc);
check('玩家 cards 层数没被改', p.cards['u:dmg'] === 2);

/* 2. 首次拿：st=0，不加层数文案 */
const p2 = { weapons: {}, skills: {}, cards: {} };
const o2 = { w: [], s: [], p: [{ id: 'u:dmg', name: def.name, desc: def.desc }] };
decorateOffers(p2, o2);
check('首次获得 st=0', o2.p[0].st === 0, 'st=' + o2.p[0].st);
check('首次获得不写已叠', !String(o2.p[0].desc).includes('已叠'));

/* 3. 反复选卡：每次都用干净的静态卡对象喂进去，静态表始终不被写脏 */
const o3a = { w: [], s: [], p: [{ id: 'u:dmg', name: def.name, desc: def.desc }] };
const o3b = { w: [], s: [], p: [{ id: 'u:dmg', name: def.name, desc: def.desc }] };
decorateOffers(p, o3a);
decorateOffers(Object.assign({}, p, { cards: { 'u:dmg': 3 } }), o3b);
check('重复 decorate 每次只挂一条层数', (String(o3a.p[0].desc).match(/已叠/g) || []).length === 1);
check('第二次看到第 3 层', o3b.p[0].st === 3 && String(o3b.p[0].desc).includes('已叠 3 层'));
check('静态表 desc 一直没变', STAT_CARDS.find(x => x.id === 'u:dmg').desc === def.desc);
check('原始卡对象没被改', raw.desc === def.desc);

/* 4. 层数按卡分别记，互不串味 */
const p4 = { weapons: {}, skills: {}, cards: { 'u:dmg': 2, 'u:armor': 1 } };
const o4 = { w: [], s: [], p: [
  { id: 'u:dmg', name: 'x', desc: 'a' },
  { id: 'u:armor', name: 'y', desc: 'b' },
] };
decorateOffers(p4, o4);
check('两张卡的层数各自独立', o4.p[0].st === 2 && o4.p[1].st === 1);

/* 5. 高阶卡 cost 仍然带红字标记 */
const high = STAT_CARDS2.find(x => x.cost);
if (high) {
  const o5 = { w: [], s: [], p: [{ id: high.id, name: high.name, desc: high.desc }] };
  decorateOffers({ weapons: {}, skills: {}, cards: {} }, o5);
  check('高阶卡代价行保留', o5.p[0].cost === high.cost, high.id + ' cost=' + high.cost);
}

console.log(ok ? 'PASS' : 'FAIL');
process.exitCode = ok ? 0 : 1;
