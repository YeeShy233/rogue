/* tools/_wb_rehost_probe.mjs —— 验证 /healthz 与房主断线重连进度保留（验证工具，可删除）
 * 自己起一个临时 server（:8892），测完杀掉。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import WS from 'ws';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8892;
const URL = `ws://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra) => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`);
};

const child = spawn(process.execPath, ['server.mjs'], {
  cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore',
});

function connect(name, token) {
  return new Promise((resolve, reject) => {
    const ws = new WS(URL);
    const box = { id: 0, resumed: false, last: null };
    const t = setTimeout(() => { try { ws.terminate(); } catch {} reject(new Error(name + ' timeout')); }, 8000);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.t === 'welcome') { box.id = m.id; box.resumed = !!m.resumed; clearTimeout(t); resolve(ws); }
      else if (m.t === 'state') box.last = m;
    });
    ws.on('error', reject);
    ws.box = box;
  });
}

/* 靠近最近怪物并自动攻击，累积击杀与关卡进度 */
function hunt(ws) {
  ws.on('message', (buf) => {
    let m; try { m = JSON.parse(buf.toString()); } catch { return; }
    if (m.t !== 'state') return;
    const me = (m.p || []).find((p) => p.i === ws.box.id);
    if (!me) return;
    let bx = null, bd = Infinity;
    for (const mo of m.m || []) {
      const dx = mo.x - me.x, dy = mo.y - me.y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; bx = [dx, dy]; }
    }
    if (bx) {
      const d = Math.hypot(bx[0], bx[1]) || 1;
      ws.send(JSON.stringify({ t: 'input', dx: bx[0] / d, dy: bx[1] / d }));
    }
  });
}

async function main() {
  try {
    for (let i = 0; i < 150; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/healthz`); if (r.ok) break; } catch {}
      await sleep(200);
    }

    // 1) /healthz
    const hz = await (await fetch(`http://127.0.0.1:${PORT}/healthz`)).json();
    check('/healthz 返回 ok=true', hz.ok === true, JSON.stringify(hz));
    check('/healthz 带 players 数字', typeof hz.players === 'number', 'players=' + hz.players);
    check('/healthz 带 uptime 数字', typeof hz.uptime === 'number', 'uptime=' + hz.uptime);

    // 2) 房主 A 进场，hunt 10 秒累积进度
    const A = await connect('hostA', 'rehost-token-1');
    hunt(A);
    await sleep(400);   /* 等待第一帧 state 到达后再查 hd */
    check('A 成为房主（快照里 hd=1）', (() => { const p = A.box.last && A.box.last.p.find(x => x.i === A.box.id); return !!(p && p.hd === 1); })(), 'id=' + A.box.id);
    await sleep(10000);
    const before = (() => { const p = A.box.last && A.box.last.p.find(x => x.i === A.box.id); return p ? { st: p.st, sk: p.sk, k: p.k, lv: p.lv } : null; })();
    console.log('  A 断线前: ' + JSON.stringify(before));

    // 3) 断开 A
    A.close();
    await sleep(500);

    // 4) 同 token 重连
    const A2 = await connect('hostA', 'rehost-token-1');
    hunt(A2);
    await sleep(600);
    const after = (() => { const p = A2.box.last && A2.box.last.p.find(x => x.i === A2.box.id); return p ? { st: p.st, sk: p.sk, k: p.k, lv: p.lv } : null; })();
    check('重连带 resumed=1', A2.box.resumed === true);
    check('重连还是同一个 id（不是新角色）', A2.box.id === A.box.id, A2.box.id + ' vs ' + A.box.id);
    check('重连后 st/sk/k 与断线前一致', before && after && after.st === before.st && after.sk === before.sk && after.k === before.k,
      'before ' + JSON.stringify(before) + ' -> after ' + JSON.stringify(after));
    check('重连后仍是房主 hd=1', (() => { const p = A2.box.last && A2.box.last.p.find(x => x.i === A2.box.id); return !!(p && p.hd === 1); })());

    // 5) 对照：不带 token 的新连接是新角色（新 id、无 resumed）
    const fresh = await connect('fresh', '');
    check('不带 token 是新 id（对照成立）', fresh.box.id !== A.box.id && fresh.box.resumed === false, 'fresh id=' + fresh.box.id);

    A2.close(); fresh.close();
  } finally {
    try { child.kill(); } catch {}
  }
  console.log('');
  console.log(fails === 0 ? '全部通过' : `${fails} 项失败`);
  process.exit(fails === 0 ? 0 : 1);
}

main();
