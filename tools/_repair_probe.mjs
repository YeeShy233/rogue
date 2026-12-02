import fs from 'fs';

const cur = fs.readFileSync('public/game.fix.js', 'utf8');
const cache = fs.readFileSync('C:/Users/ysTsl/AppData/Local/Microsoft/Edge/User Data/Default/Cache/Cache_Data/f_0025aa', 'utf8');

const curLines = cur.split('\n');
const cacheLines = cache.split('\n').map(l => l.replace(/\r$/, ''));

const dmg = (l) => /\uFFFD/.test(l) || /[\u4e00-\u9fff]\?/.test(l);

function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 25) return 999;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[m][n];
}

const out = [];
curLines.forEach((l, i) => {
  if (!dmg(l)) return;
  const k = l.indexOf('?');
  const prefix = l.slice(0, Math.max(0, k - 1)).trimEnd();
  let best = null, bestD = 999;
  for (const c of cacheLines) {
    if (prefix.length > 6 && !c.startsWith(prefix)) continue;
    const d = lev(l, c);
    if (d < bestD) { bestD = d; best = c; }
  }
  out.push({ ln: i + 1, cur: l, cand: best, dist: bestD });
});

for (const o of out) {
  if (o.cand && o.dist <= 6) console.log(`OK ${o.ln}|${o.cand}`);
  else console.log(`?? ${o.ln}|${o.cur}\n   BEST(${o.dist})|${o.cand}`);
}
