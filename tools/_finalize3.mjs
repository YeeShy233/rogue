import fs from 'fs';
let s = fs.readFileSync('public/index.html', 'utf8');
s = s.replace('点一下复\uFFFD?>', '点一下复制">');
s = s.replace('">\uFFFD?/div>', '">…</div>');
fs.writeFileSync('public/index.html', s, 'utf8');
console.log('bad left', (s.match(/\uFFFD/g) || []).length);
console.log(s.split('\n').slice(72, 78).join('\n'));
