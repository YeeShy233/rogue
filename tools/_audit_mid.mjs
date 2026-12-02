import WS from 'ws';

const WSU = 'ws://127.0.0.1:8799';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function bot(name, token) {
  const ws = new WS(WSU);
  const st = { name, id: 0, sk: 0, skn: 0, im: 0, st: 1, hd: 0, rdy: 0, n: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') st.id = m.id;
    if (m.t !== 'state') return;
    st.n = m.p.length;
    const p = m.p.find((x) => x.i === st.id);
    if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, st: p.st, hd: p.hd, rdy: p.rdy });
  });
  st.ws = ws;
  st.ready = () => ws.send(JSON.stringify({ t: 'next' }));
  return st;
}

const a = bot('midA', 'tok-mid-a');
const b = bot('midB', 'tok-mid-b');
await wait(500);
console.log('A host=', a.hd, 'B host=', b.hd);

for (let i = 0; i < 8; i++) { await wait(2500); if (a.im && b.im) break; }
console.log('stage1 done?', a.st, a.sk + '/' + a.skn, 'im', a.im, '|', b.sk + '/' + b.skn, 'im', b.im);

if (a.im && b.im) {
  const c = bot('midC', 'tok-mid-c');
  await wait(1200);
  console.log('C joins mid-intermission: st', c.st, 'im', c.im, 'players', c.n);

  a.ready(); b.ready();
  await wait(1500);
  console.log('after A+B ready (C not): A st', a.st, 'im', a.im, '| B st', b.st, 'im', b.im, '| C st', c.st, 'im', c.im);
  c.ready();
  await wait(1500);
  console.log('after C ready: A st', a.st, 'im', a.im, '| B st', b.st, 'im', b.im, '| C st', c.st, 'im', c.im);
  c.ws.close();
}
a.ws.close(); b.ws.close();
await wait(500);
process.exit(0);
