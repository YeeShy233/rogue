/* _t9_art.mjs - 统计 drawPlayer 与 drawMonster 各分支的 ctx.beginPath() 数量（≤14 上限） */
import fs from 'fs';

const src = fs.readFileSync('public/game.js', 'utf8');

function countPaths(seg) {
  return (seg.match(/ctx\.beginPath\(\)/g) || []).length;
}

/* 提取函数体范围 */
function funcRange(name) {
  const idx = src.search(new RegExp('function ' + name + '\\b'));
  if (idx < 0) throw new Error('func not found ' + name);
  const i = src.indexOf('{', idx);
  let d = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}') { d--; if (d === 0) return { start: idx, end: j + 1 }; }
  }
  throw new Error('unbalanced ' + name);
}

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

/* drawPlayer 整体 path 数 */
const dp = funcRange('drawPlayer');
const dpPaths = countPaths(src.slice(dp.start, dp.end));
console.log('drawPlayer path 数 =', dpPaths);
check('drawPlayer ≤14 path', dpPaths <= 14);

/* drawMonster 各分支（type 0=grunt else, 1~7） */
const dm = funcRange('drawMonster');
const body = src.slice(dm.start, dm.end);
const markers = [
  { type: 2, pat: 'if (m.type === 2)' },
  { type: 3, pat: 'if (m.type === 3)' },
  { type: 1, pat: 'else if (m.type === 1)' },
  { type: 4, pat: 'else if (m.type === 4)' },
  { type: 5, pat: 'else if (m.type === 5)' },
  { type: 6, pat: 'else if (m.type === 6)' },
  { type: 7, pat: 'else if (m.type === 7)' },
  { type: 0, pat: '} else {' },   // grunt（type 7 return 之后）
];
const positions = markers.map((m) => ({ type: m.type, start: body.indexOf(m.pat) })).filter((p) => p.start >= 0);
positions.sort((a, b) => a.start - b.start);

for (let i = 0; i < positions.length; i++) {
  const end = i + 1 < positions.length ? positions[i + 1].start : body.length;
  const cnt = countPaths(body.slice(positions[i].start, end));
  console.log('drawMonster type=' + positions[i].type + ' path 数 =', cnt);
  check('type=' + positions[i].type + ' ≤14 path', cnt <= 14);
}

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
