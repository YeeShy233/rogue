import WS from 'ws';

const URL = process.env.URL || 'ws://127.0.0.1:8731';
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function bot(nm) {
  const ws = new WS(URL);
  const b = { nm, ws, id: null, state: null, ready: false };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: nm })));
  ws.on('message', (d) => {
    const o = JSON.parse(d);
    if (o.t === 'welcome') b.id = o.id;
    if (o.t === 'state') b.state = o;
  });
  ws.on('error', e => log(nm, 'err', e.message));
  return b;
}

const me = (b) => b.state && b.state.p.find(p => p.i === b.id);

const A = bot('A'), B = bot('B');
await sleep(800);

/* 等待双方进入结算，再各自完成选卡 */
let round = 0;
for (let i = 0; i < 900; i++) {
  await sleep(100);
  const a = me(A), b2 = me(B);
  if (!a || !b2) continue;
  for (const [bot, p] of [[A, a], [B, b2]]) {
    if (p.up && p.of && p.of.length) bot.ws.send(JSON.stringify({ t: 'upgrade', id: p.of[0].id }));
  }
  if (a.im === 1 && b2.im === 1 && !a.up && !b2.up) break;
  if (a.im !== (b2.im)) log('MISMATCH intermission', a.im, b2.im);
}
{
  const a = me(A), b2 = me(B);
  log(`both settled: A st=${a.st} sk=${a.sk}/${a.skn} im=${a.im} | B st=${b2.st} sk=${b2.sk}/${b2.skn} im=${b2.im}`);
  log(`host flag: A hd=${a.hd} B hd=${b2.hd}`);
  log(`monsters on field: ${A.state.m.length}`);
  if (A.state.m.length !== 0) log('!! 结算时场上还有怪');
}

/* 仅 A 点击「下一关」，应不推进 */
A.ws.send(JSON.stringify({ t: 'next' }));
await sleep(1500);
{
  const a = me(A), b2 = me(B);
  log(`after A ready only: A st=${a.st} im=${a.im} rdy=${a.rdy} | B st=${b2.st} im=${b2.im} rdy=${b2.rdy}`);
  if (a.st !== 1 || b2.st !== 1) log('!! 一个人点就推进了');
}

/* B 同样点击后，应共同进入第 2 关 */
B.ws.send(JSON.stringify({ t: 'next' }));
await sleep(1500);
{
  const a = me(A), b2 = me(B);
  log(`after both ready: A st=${a.st} im=${a.im} sk=${a.sk}/${a.skn} | B st=${b2.st} im=${b2.im} sk=${b2.sk}/${b2.skn}`);
  log(`monsters now: ${A.state.m.length}`);
  console.log((a.st === 2 && b2.st === 2 && a.im === 0 && b2.im === 0) ? 'PASS' : 'FAIL');
}
A.ws.close(); B.ws.close();
process.exit(0);
