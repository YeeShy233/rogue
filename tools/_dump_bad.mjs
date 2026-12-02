import fs from 'fs';
const s = fs.readFileSync('public/game.fix.js', 'utf8');
const lines = s.split('\n');
lines.forEach((l, i) => {
  if (/\uFFFD/.test(l) || /[\u4e00-\u9fff]\?/.test(l)) console.log((i + 1) + '|' + l);
});
