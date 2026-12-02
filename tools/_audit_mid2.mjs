import WS from 'ws';

const WSU = 'ws://127.0.0.1:8799';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function bot(name, token) {
  const ws = new WS(WSU);
  const st = { name, id: 0, sk: 0, skn: 0, im: 0, st: 1, hd: 0, rdy: 0, up: 0, of: [], n: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') st.id = m.id;
    if (m.t !== 'state') return;
    st.n = m.p.length;
    const p = m.p.find((x) => x.i === st.id);
    if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, st: p.st, hd: p.hd, rdy: p.rdy, up: p.up, of: p.of || [] });
    // 自动选卡：出现卡牌即选第一张
    if (st.up && st.of.length) ws.send(JSON.stringify({ t: 'upgrade', id: st.of[0].id }));
  });
  st.ws = ws;
  st.ready = () => ws.send(JSON.stringify({ t: 'next' }));
  return st;
}

const a = bot('mid2A', 'tok-m2-a');
const b = bot('mid2B', 'tok-m2-b');
await wait(500);

for (let i = 0; i < 10; i++) { await wait(2000); if (a.im && b.im && !a.up && !b.up) break; }
console.log('stage1:', a.sk + '/' + a.skn, 'im', a.im, 'up', a.up, '|', b.sk + '/' + b.skn, 'im', b.im, 'up', b.up);

const c = bot('mid2C', 'tok-m2-c');
await wait(1200);
console.log('C joins: st', c.st, 'im', c.im, 'up', c.up, 'players', c.n);

a.ready(); b.ready();
await wait(1500);
console.log('A+B ready only:', a.st + '/' + a.im, b.st + '/' + b.im, c.st + '/' + c.im);
c.ready();
await wait(2000);
console.log('all ready:', a.st + '/' + a.im, b.st + '/' + b.im, c.st + '/' + c.im, 'players', c.n);

// 再验证暂停玩家不阻塞推进
if (a.st === 2) {
  for (let i = 0; i < 10; i++) { await wait(2000); if (a.im && b.im && c.im) break; }
  console.log('stage2 done:', a.sk + '/' + a.skn, a.im, b.im, c.im);
  a.ws.send(JSON.stringify({ t: 'pause', on: true }));
  await wait(300);
  b.ready(); c.ready();
  await wait(2000);
  console.log('paused A excluded:', 'A st', a.st, 'B st', b.st, 'C st', c.st);
}

a.ws.close(); b.ws.close(); c.ws.close();
await wait(500);
process.exit(0);
