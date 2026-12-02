import fs from 'fs';

const FILE = 'public/game.fix.js';
const CACHE = 'C:/Users/ysTsl/AppData/Local/Microsoft/Edge/User Data/Default/Cache/Cache_Data/f_0025aa';

const cur = fs.readFileSync(FILE, 'utf8');
const cache = fs.readFileSync(CACHE, 'utf8').split('\n').map(l => l.replace(/\r$/, ''));
const L = cur.split('\n');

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

// 手工补的几处：缓存里没有（记录榜文案）或整行连换行一起丢了
const manual = new Map([
  [13, "  const YS = 0.8;          // y 轴压缩，做出 2.5D 的斜度\n  const cam = { x: 0, y: 0 };"],
  [158, "  /* 1s / 2s / 4s / 8s，封顶 8s。重连后还是用原昵称 join。\n     服务端会发新 id，等级清空——这个可以接受。*/"],
  [170, "  /* ================= 顶部横幅（断线 / 卡住）================= */"],
  [171, "  /* 掉线了就在顶上挂一条，别用居中遮罩挡视野——隧道掉的时候人还在跑图 */"],
  [198, "    showBanner('retry', who + '，正在重连…（第' + n + ' 次，' + Math.round(wait / 1000) + ' 秒后重试）');"],
  [253, "      '<span>最高关卡</span><b>' + (rec.bestStage ? '第' + rec.bestStage + ' 关' : '—') + '</b>' +"],
  [254, "      '<span>本局用时</span><b>' + (runStartAt ? fmtDuration(runMs) : '—') + '</b>' +"],
  [256, "      '<span>单局最长</span><b>' + (rec.bestRun ? '第' + rec.bestRun + ' 关' : '—') + '</b>';"],
  [259, "    if (jr) jr.textContent = rec.bestStage ? '历史最高：第' + rec.bestStage + ' 关' : '';"],
  [714, "    const R = 46;           // 摇杆最大位置\n    const DEAD = R * 0.15;  // 死区＝半径的15%，手抖不算输入\n    const active = { on: false, id: -1, ox: 0, oy: 0 };"],
  [901, "    // 腿\n    ctx.fillStyle = '#141428';"],
  [916, "    // 头\n    ctx.fillStyle = bodyCol;"],
  [955, "    // 血条\n    const bw = 44, bh = 6, bx = sx - bw / 2, by = sy - bodyH - 30;"],
  [1008, "      // 眼\n      ctx.fillStyle = '#ffe94d';"],
  [1018, "      // 嘴\n      ctx.strokeStyle = '#0b0b14';"],
  [1023, "      // 犄角\n      ctx.fillStyle = white ? '#fff' : '#e8e3d3';"],
  [1054, "      // 背上的疙瘩\n      ctx.fillStyle = white ? '#fff' : '#2f8a4d';"],
  [1059, "      // 大嘴一张一合\n      ctx.fillStyle = '#20102a';"],
  [1094, "      // 牙齿\n      ctx.fillStyle = '#fff';"],
  [1103, "      // 犄角\n      ctx.beginPath();"],
  [1402, "    /* interpTau 平时是 1/16，ping 超过 200ms 会放宽到 0.08~0.35，\n       高延迟下快照不会一跳一跳地修正位置 */"],
  [1453, "    // 自己的攻击范围提示\n    const my = P.get(myId);"],
  [1503, "      showBanner('stall', '服务器好像卡住了：十秒没收到消息了');"],
]);

let cacheFixed = 0, manualFixed = 0, left = [];
for (let i = 0; i < L.length; i++) {
  const ln = i + 1;
  if (!dmg(L[i])) continue;
  if (manual.has(ln)) { L[i] = manual.get(ln); manualFixed++; continue; }
  const k = L[i].indexOf('?');
  const prefix = L[i].slice(0, Math.max(0, k - 1)).trimEnd();
  let best = null, bestD = 999;
  for (const c of cache) {
    if (prefix.length > 6 && !c.startsWith(prefix)) continue;
    const d = lev(L[i], c);
    if (d < bestD) { bestD = d; best = c; }
  }
  if (best && bestD <= 6) { L[i] = best; cacheFixed++; }
  else left.push(ln + ': ' + L[i]);
}

fs.writeFileSync(FILE, L.join('\n'), 'utf8');
console.log('cache fixed', cacheFixed, 'manual fixed', manualFixed, 'left', left.length);
left.forEach(l => console.log('LEFT', l));
