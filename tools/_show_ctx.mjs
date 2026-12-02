import fs from 'fs';
const s = fs.readFileSync('public/game.fix.js', 'utf8');
const L = s.split('\n');
const ranges = [[185, 215], [240, 275], [695, 725], [895, 925], [1000, 1030], [1045, 1065], [1085, 1110], [1395, 1410], [1445, 1460], [1495, 1510], [1, 20]];
for (const [a, b] of ranges) {
  console.log(`===== ${a}-${b} =====`);
  for (let i = a; i <= b; i++) console.log(String(i).padStart(4) + '|' + L[i - 1]);
}
