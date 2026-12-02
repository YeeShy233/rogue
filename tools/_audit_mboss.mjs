import WS from 'ws';
const WSU = 'ws://127.0.0.1:8800';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function bot(name, token, phase) {
  const ws = new WS(WSU);
  const st = { name, id: 0, sk: 0, skn: 0, im: 0, st: 1, hd: 0, up: 0, of: [], ct: 0, boss: null, mon: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') st.id = m.id;
    if (m.t !== 'state') return;
    const p = (m.p || []).find(x => x.i === st.id);
    if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, st: p.st, hd: p.hd, up: p.up, of: p.of || [], ct: p.ct });
    const ms = m.m || [];
    st.mon = ms.length;
    const b = ms.find(x => x.type === 2);
    st.boss = b ? b.hp + '/' + b.mh : null;
    if (st.up && st.of.length) ws.send(JSON.stringify({ t: 'upgrade', id: st.of[0].id }));
    if (st.im && !st.up && !st.rs) { st.rs = 1; setTimeout(() => ws.send(JSON.stringify({ t: 'next' })), 400); }
    if (!st.im) st.rs = 0;
  });
  let t = phase || 0;
  const iv = setInterval(() => {
    t += 0.2;
    ws.send(JSON.stringify({ t: 'input', dx: Math.cos(t) * 0.8, dy: Math.sin(t) * 0.8 }));
  }, 140);
  st.stop = () => { clearInterval(iv); ws.close(); };
  return st;
}

const a = bot('bossA', 'tok-boss-a', 0);
const b = bot('bossB', 'tok-boss-b', 2.2);
for (let i = 0; i < 35; i++) {
  await wait(2000);
  console.log(`t=${(i + 1) * 2}s A st=${a.st} ${a.sk}/${a.skn} im=${a.im} boss=${a.boss} mon=${a.mon} | B st=${b.st} ${b.sk}/${b.skn} im=${b.im} boss=${b.boss}`);
  if (a.st >= 3 && b.st >= 3) break;
}
a.stop(); b.stop();
await wait(300);
process.exit(0);
