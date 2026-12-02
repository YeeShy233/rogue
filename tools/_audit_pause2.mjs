import WS from 'ws';
const WSU = 'ws://127.0.0.1:8800';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function bot(name, token) {
  const ws = new WS(WSU);
  const st = { name, id: 0, sk: 0, skn: 0, im: 0, st: 1, hd: 0, rdy: 0, up: 0, of: [], pz: 0, ct: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') st.id = m.id;
    if (m.t !== 'state') return;
    const p = (m.p || []).find(x => x.i === st.id);
    if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, st: p.st, hd: p.hd, rdy: p.rdy, up: p.up, of: p.of || [], pz: p.pz, ct: p.ct });
    if (st.up && st.of.length) ws.send(JSON.stringify({ t: 'upgrade', id: st.of[0].id }));
  });
  st.ws = ws;
  return st;
}

const a = bot('pzA', 'tok-pz-a');
const b = bot('pzB', 'tok-pz-b');
await wait(500);
console.log('host A?', a.hd, 'B', b.hd);
a.ws.send(JSON.stringify({ t: 'pause', on: true }));
await wait(300);
console.log('A paused at', a.sk + '/' + a.skn, 'st', a.st);
b.ws.send(JSON.stringify({ t: 'input', dx: 0.8, dy: 0.5 }));
for (let i = 0; i < 12; i++) {
  await wait(2000);
  console.log(`t=${(i + 1) * 2}s A(paused) ${a.st} ${a.sk}/${a.skn} im=${a.im} | B ${b.st} ${b.sk}/${b.skn} im=${b.im} ct=${b.ct}`);
  if (b.im) break;
}
a.ws.close(); b.ws.close();
await wait(300);
process.exit(0);
