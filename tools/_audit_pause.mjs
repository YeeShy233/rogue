import WS from 'ws';
const WSU = 'ws://127.0.0.1:8799';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function bot(name, token) {
  const ws = new WS(WSU);
  const st = { name, id: 0, sk: 0, skn: 0, im: 0, st: 1, hd: 0, rdy: 0, up: 0, of: [], n: 0, pz: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') st.id = m.id;
    if (m.t !== 'state') return;
    st.n = m.p.length;
    const p = m.p.find((x) => x.i === st.id);
    if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, st: p.st, hd: p.hd, rdy: p.rdy, up: p.up, of: p.of || [], pz: p.pz });
    if (st.up && st.of.length) ws.send(JSON.stringify({ t: 'upgrade', id: st.of[0].id }));
  });
  st.ws = ws;
  return st;
}

const a = bot('unpA', 'tok-unp-a');
const b = bot('unpB', 'tok-unp-b');
await wait(400);
for (let i = 0; i < 10; i++) { await wait(2000); if (a.im && b.im) break; }
console.log('s1', a.sk + '/' + a.skn, a.im, b.im);

a.ws.send(JSON.stringify({ t: 'pause', on: true }));
await wait(200);
b.ws.send(JSON.stringify({ t: 'next' }));
await wait(600);
console.log('after B ready while A paused: A st', a.st, 'im', a.im, '| B st', b.st, 'im', b.im);

a.ws.send(JSON.stringify({ t: 'pause', on: false }));
await wait(1200);
console.log('A unpaused: A st', a.st, 'sk', a.sk + '/' + a.skn, 'im', a.im, '| B st', b.st);

a.ws.close(); b.ws.close();
await wait(300);
process.exit(0);
