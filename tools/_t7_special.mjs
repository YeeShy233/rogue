import { makeBot, auth, join, wait, waitFor } from './_t7_helpers.mjs';

/* 验收 #7 + #8：第 2/3/4 张图开局 snapshot.mp 正确，且能刷出专属怪 type 4/5/6 */
const MAP = Number(process.env.MAP || '2');
const WANT = { 2: 4, 3: 5, 4: 6 }[MAP];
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

let mp = null;
const seen = new Set();
await waitFor(() => {
  const s = a.lastSnap;
  if (!s) return false;
  mp = s.mp;
  for (const m of (s.m || [])) seen.add(m.type);
  return !!(mp === MAP && seen.has(WANT));
}, 15000, 200);

console.log('MAP=' + MAP + ' mp=' + mp + ' 观察到的怪 type=' + JSON.stringify([...seen].sort()) + ' 专属(' + WANT + ')出现=' + seen.has(WANT));
a.ws.close();
await wait(150);
process.exit(0);
