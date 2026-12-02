import WS from 'ws';
const WSU = 'ws://127.0.0.1:8800';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const st = { id: 0, sk: 0, skn: 0, im: 0, st: 1, up: 0, of: [], lv: 1, hp: 0, mhp: 1, mon: 0, boss: 0, ct: 0, pz: 0, dead: 0 };
const ws = new WS(WSU);
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'fastbot', token: 'tok-fast-1' })));
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') st.id = m.id;
  if (m.t !== 'state') return;
  const p = (m.p || []).find(x => x.i === st.id);
  if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, st: p.st, up: p.up, of: p.of || [], lv: p.lv, hp: p.hp, mhp: p.mhp, ct: p.ct, pz: p.pz, dead: p.dead || 0 });
  st.mon = (m.m || []).length;
  st.boss = (m.m || []).some(x => x.b);
  if (st.up && st.of.length) ws.send(JSON.stringify({ t: 'upgrade', id: st.of[0].id }));
  if (st.im && !st.up && !st.readySent) { st.readySent = 1; setTimeout(() => ws.send(JSON.stringify({ t: 'next' })), 300); }
  if (!st.im) st.readySent = 0;
});

// 慢慢绕圈，把怪引过来
let t = 0;
const iv = setInterval(() => {
  t += 0.15;
  ws.send(JSON.stringify({ t: 'input', dx: Math.cos(t) * 0.7, dy: Math.sin(t) * 0.7 }));
}, 150);

for (let i = 0; i < 40; i++) {
  await wait(2000);
  console.log(`t=${(i + 1) * 2}s st=${st.st} ${st.sk}/${st.skn} lv=${st.lv} hp=${st.hp}/${st.mhp} mon=${st.mon} boss=${st.boss} im=${st.im} up=${st.up} ct=${st.ct} dead=${st.dead}`);
  if (st.st >= 6) break;
}
clearInterval(iv);
ws.close();
await wait(300);
process.exit(0);
