import { makeBot, auth, join, wait, me, autoPlay } from './_t7_helpers.mjs';
const a = makeBot('A');
await wait(200);
await auth(a, '通关七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'map', idx: 1 });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);
const bossAt = {};
const t0 = Date.now();
while (Date.now() - t0 < 4 * 60 * 1000) {
  const p = me(a);
  const s = a.lastSnap;
  if (a.runover) break;
  if (p && s && p.ig) {
    const b = (s.m || []).find(m => m.type === 2);
    if (b && bossAt[p.st] === undefined) {
      bossAt[p.st] = b.mh;
      console.log('第' + p.st + '关 Boss mh=' + b.mh + ' (700+180*' + p.st + '=' + (700 + 180 * p.st) + ')');
    }
    if (Object.keys(bossAt).length >= 3) break;
  }
  autoPlay(a);
  await wait(100);
}
console.log('captured =', JSON.stringify(bossAt));
a.ws.close();
await wait(150);
process.exit(0);
