import WS from 'ws';

const ws = new WS('ws://127.0.0.1:8731');
let me = null;
const t0 = Date.now();
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'botprobe' })));
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t !== 'state') return;
  const self = (m.p || []).find((p) => p.n === 'botprobe');
  if (!self) return;
  me = self;
  const alive = (m.m || []).filter((x) => !x.dead);
  let near = 9999;
  for (const x of alive) near = Math.min(near, Math.hypot(x.x - self.x, x.y - self.y));
  if ((Date.now() - t0) % 2000 < 60) {
    console.log(
      `t=${((Date.now() - t0) / 1000).toFixed(0)}s sk=${self.sk}/${self.skn} ct=${self.ct} im=${self.im} mon=${alive.length} near=${near.toFixed(0)} hp=${self.hp}`
    );
  }
});
setTimeout(() => { console.log('bye'); ws.close(); process.exit(0); }, 45000);
