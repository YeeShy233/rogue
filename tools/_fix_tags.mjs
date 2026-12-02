import fs from 'fs';
let s = fs.readFileSync('public/index.html', 'utf8');
const pairs = [
  ['房间 1 人/span>', '房间 1 人</span>'],
  ['">⏸/button>', '">⏸</button>'],
  ['进入下一关/button>', '进入下一关</button>'],
  ['class="pausetxt">暂停中/div>', 'class="pausetxt">暂停中</div>'],
];
for (const [a, b] of pairs) {
  if (!s.includes(a)) { console.log('MISS', a); continue; }
  s = s.split(a).join(b);
}
fs.writeFileSync('public/index.html', s, 'utf8');
// 粗略校验：开闭标签数量
const cnt = (re) => (s.match(re) || []).length;
console.log('button', cnt(/<button/g), cnt(/<\/button>/g));
console.log('span', cnt(/<span/g), cnt(/<\/span>/g));
const opens = cnt(/<div/g), closes = cnt(/<\/div>/g);
console.log('div', opens, closes);
