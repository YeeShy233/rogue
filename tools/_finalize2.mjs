import fs from 'fs';
let s = fs.readFileSync('public/index.html', 'utf8');
const pairs = [
  ['房间 1 \uFFFD?', '房间 1 人'],
  ['(ESC \uFFFD?P)">\uFFFD?', '(ESC 或 P)">⏸'],
  ['>进入下一\uFFFD?', '>进入下一关'],
  ['class="pausetxt">暂停\uFFFD?', 'class="pausetxt">暂停中'],
  ['title="点一下复\uFFFD?">\uFFFD?', 'title="点一下复制">…'],
];
for (const [a, b] of pairs) {
  if (!s.includes(a)) { console.log('MISS', JSON.stringify(a)); continue; }
  s = s.split(a).join(b);
}
fs.writeFileSync('public/index.html', s, 'utf8');
console.log('bad left', (s.match(/\uFFFD/g) || []).length, 'len', s.length);
