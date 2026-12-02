/* tools/_perf.mjs —— 服务器压测（临时验证工具，可删除）
 * 启动 N 个机器人清怪，使怪物密度达到服务端刷怪上限，运行 30 秒，
 * 测服务端每 tick 实际耗时（服务端 PERF=1 自计时）p50/p99、每秒广播字节、掉帧次数。
 * 用法：node tools/_perf.mjs [bots=8] [seconds=30] [port=8891]
 * 会自行启动临时 server（测完终止），不影响正在运行的 8731。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import WS from 'ws';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BOTS = Number(process.argv[2] || 8);
const SECONDS = Number(process.argv[3] || 30);
const PORT = Number(process.argv[4] || 8891);
const URL = `ws://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(process.execPath, ['server.mjs'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), PERF: '1' },
  stdio: 'ignore',
});

async function waitServer() {
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/healthz`);
      if (r.ok) return;
    } catch { /* 尚未启动 */ }
    await sleep(200);
  }
  throw new Error('临时 server 没起来');
}

function connect(name, token) {
  return new Promise((resolve, reject) => {
    const ws = new WS(URL);
    ws.box = { id: 0 };
    const t = setTimeout(() => { try { ws.terminate(); } catch {} reject(new Error(name + ' connect timeout')); }, 8000);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.t === 'welcome') { ws.box.id = m.id; clearTimeout(t); resolve(ws); }
    });
    ws.on('error', reject);
  });
}

/* 自动清怪：结算面板先选卡、再投「进入下一关」，否则无法推进；其余时间追击最近怪物 */
function autopilot(ws, m) {
  const me = (m.p || []).find((p) => p.i === ws.box.id);
  if (!me) return;
  if (me.up && me.of && me.of.length) {
    ws.send(JSON.stringify({ t: 'upgrade', id: me.of[0].id }));
    return;
  }
  if (me.im && !me.up) {
    if (!me.rdy) ws.send(JSON.stringify({ t: 'next' }));
    return;
  }
  let bx = null, bd = Infinity;
  for (const mo of m.m || []) {
    const dx = mo.x - me.x, dy = mo.y - me.y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; bx = [dx, dy]; }
  }
  if (bx) {
    const d = Math.hypot(bx[0], bx[1]) || 1;
    ws.send(JSON.stringify({ t: 'input', dx: bx[0] / d, dy: bx[1] / d }));
  }
}

function makeBot(i) {
  return connect('bot' + i, 'perf-token-' + i).then((ws) => {
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.t === 'state') autopilot(ws, m);
    });
    return ws;
  });
}

async function main() {
  try {
    console.log(`起临时 server 于 :${PORT} …`);
    await waitServer();
    console.log(`连 ${BOTS} 个机器人 …`);
    const bots = await Promise.all(Array.from({ length: BOTS }, (_, i) => makeBot(i)));
    console.log('机器人就位，开测（跑 ' + SECONDS + ' 秒）…');

    /* 探针：随同自动清怪（否则阻塞全员投票），并记录 timing / 字节 / 最大怪物数 */
    const probe = await connect('probe', 'perf-token-probe');
    let lastAt = 0, totalBytes = 0, maxMonsters = 0, dropped = 0;
    const gaps = [];
    probe.on('message', (buf) => {
      const now = Date.now();
      totalBytes += buf.length;
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.t === 'state') {
        if (lastAt) { const g = now - lastAt; gaps.push(g); if (g > 75) dropped++; }
        lastAt = now;
        const n = (m.m || []).length;
        if (n > maxMonsters) maxMonsters = n;
        autopilot(probe, m);
      }
    });

    await sleep(SECONDS * 1000);

    // 真实每 tick 计算耗时（服务端 PERF=1 自己计时，跟定时器粒度无关）
    let perf = null;
    try { perf = await (await fetch(`http://127.0.0.1:${PORT}/perf`)).json(); } catch { perf = null; }

    const byps = totalBytes / SECONDS;
    const sorted = gaps.slice().sort((a, b) => a - b);
    const pct = (p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p / 100))] : 0;

    console.log('');
    console.log('========== 压测结果 ==========');
    console.log('机器人数(含探针)     : ' + (BOTS + 1));
    console.log('采样 state 帧数      : ' + gaps.length);
    console.log('最大同屏怪物数       : ' + maxMonsters);
    if (perf && perf.enabled) {
      console.log('tick 实际耗时 p50   : ' + perf.p50 + ' ms   (服务端自计时，含 tick+broadcast)');
      console.log('tick 实际耗时 p99   : ' + perf.p99 + ' ms');
      console.log('tick 实际耗时 max   : ' + perf.max + ' ms');
    }
    console.log('state 到达间隔 p50   : ' + pct(50) + ' ms   (Windows 定时器粒度≈62ms，不代表耗时)');
    console.log('state 到达间隔 p99   : ' + pct(99) + ' ms');
    console.log('掉帧次数(间隔>75ms) : ' + dropped);
    console.log('每秒广播字节(单客户端): ' + Math.round(byps) + ' B/s = ' + (byps / 1024).toFixed(1) + ' KB/s');
    console.log('每秒广播字节(全房间估): ' + Math.round(byps * (BOTS + 1)) + ' B/s = ' + (byps * (BOTS + 1) / 1024).toFixed(1) + ' KB/s');
    console.log('==============================');

    for (const ws of bots) { try { ws.terminate(); } catch {} }
    probe.terminate();
  } finally {
    try { child.kill(); } catch {}
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('压测失败：' + (e && e.message ? e.message : e));
  process.exit(1);
});
