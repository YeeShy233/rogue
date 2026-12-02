import { makeBot, auth, join, wait, me, waitFor } from './_t7_helpers.mjs';
const a = makeBot('A');
await wait(200);
await auth(a, '种图七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'map', idx: 4 });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);
const prev = new Map();
let count = 0;
await waitFor(() => {
  const p = me(a);
  const s = a.lastSnap;
  if (!p || !s || !p.ig) return false;
  for (const m of (s.m || [])) {
    if (m.type !== 6) continue;
    const pp = prev.get(m.i);
    if (pp) {
      const jump = Math.hypot(m.x - pp.x, m.y - pp.y);
      const gap = Math.hypot(m.x - p.x, m.y - p.y);
      if (jump > 60) { console.log('blink? id=' + m.i + ' jump=' + jump.toFixed(0) + ' 落地gap=' + gap.toFixed(0)); count++; }
    }
    prev.set(m.i, { x: m.x, y: m.y });
  }
  return count >= 3;
}, 25000, 200);
console.log('done, count=', count);
a.ws.close();
await wait(150);
process.exit(0);
