import fs from 'fs';
const cur = fs.readFileSync('public/game.fix.js', 'utf8');
const cache = fs.readFileSync('C:/Users/ysTsl/AppData/Local/Microsoft/Edge/User Data/Default/Cache/Cache_Data/f_0025aa', 'utf8');
const curLines = cur.split('\n');
const cl = cache.split('\n').map(l => l.replace(/\r$/, ''));

const targets = [13, 158, 170, 171, 198, 253, 254, 256, 259, 714, 901, 916, 955, 1008, 1018, 1023, 1054, 1059, 1094, 1103, 1402, 1453, 1503];

for (const ln of targets) {
  const l = curLines[ln - 1];
  const k = l.lastIndexOf('?');
  const tail = l.slice(k + 1).trimStart();
  let found = [];
  if (tail) {
    for (let i = 0; i < cl.length - 1; i++) {
      if (cl[i + 1].trim() === tail.split(/\s{2,}/).pop() || cl[i + 1].trim() === tail) {
        found.push(cl[i] + ' ⟂ ' + cl[i + 1]);
      }
    }
  }
  console.log(`--- ${ln}: ${l}`);
  console.log(`    tail: ${JSON.stringify(tail)}`);
  found.slice(0, 3).forEach(f => console.log('    cand:', f));
}
