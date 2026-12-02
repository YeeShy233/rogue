import { makeBot, auth, join, wait, me, waitFor } from './_t7_helpers.mjs';

/* 验收 #9：被霜噬(rime)打中后，玩家速度降到约 ×0.6，之后恢复 */
const a = makeBot('A');
await wait(200);
await auth(a, '种图七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'map', idx: 2 });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);

let baseSpeed = null, minSpeed = Infinity, recovered = false;
await waitFor(() => {
  const p = me(a);
  if (!p || !p.ig) return false;
  const spd = p.s;
  if (baseSpeed === null) baseSpeed = spd;
  if (spd < minSpeed) minSpeed = spd;
  if (minSpeed < baseSpeed * 0.75 && spd >= baseSpeed * 0.95) recovered = true;
  return recovered;
}, 40000, 200);

console.log('base_speed=' + baseSpeed + ' min_speed=' + minSpeed + ' recovered=' + recovered + ' 期望 min≈' + Math.round((baseSpeed || 0) * 0.6));
a.ws.close();
await wait(150);
process.exit(0);
