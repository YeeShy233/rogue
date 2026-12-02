import { makeBot, auth, join, wait, me, waitFor } from './_t7_helpers.mjs';

/* 验收 #3：选第 N 张图开局，p.stage / 小兵血 按绝对关卡 */
const MAP = Number(process.env.MAP || '1');
const a = makeBot('A');
await wait(200);
await auth(a, '种图七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'map', idx: MAP });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);

let stage = null, gruntMh = null;
await waitFor(() => {
  const p = me(a);
  if (p && p.ig && p.st) {
    stage = p.st;
    const g = (a.lastSnap.m || []).find(m => m.type === 0);
    if (g) gruntMh = g.mh;
  }
  return !!(stage && gruntMh != null);
}, 8000, 200);

console.log('MAP=' + MAP + ' stage=' + stage + ' grunt_mh=' + gruntMh + ' mp=' + (a.lastSnap && a.lastSnap.mp));
a.ws.close();
await wait(150);
process.exit(0);
