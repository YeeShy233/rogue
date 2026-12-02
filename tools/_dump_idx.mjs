import fs from 'fs';
const s = fs.readFileSync('public/index.html', 'utf8');
s.split('\n').forEach((l, i) => {
  if (/\uFFFD/.test(l) || /[\u4e00-\u9fff]\?/.test(l)) console.log((i + 1) + '|' + JSON.stringify(l));
});
