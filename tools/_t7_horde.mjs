import { makeBot, auth, join, wait, me, autoPlay } from './_t7_helpers.mjs';

/* 验收 #5：狂潮(horde)不封顶，第 40 关后还能继续到 41+ */
const a = makeBot('A');
await wait(200);
await auth(a, '狂潮七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'horde' });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);

const t0 = Date.now();
let maxStage = 0;
while (Date.now() - t0 < 12 * 60 * 1000) {
  if (a.runover) break;
  const p = me(a);
  if (p && p.ig && p.st && p.st > maxStage) maxStage = p.st;
  autoPlay(a);
  await wait(100);
  if (maxStage >= 42) break;
}
console.log('horde 到达最高关 =', maxStage, '(>40 即封顶无效) runover =', JSON.stringify(a.runover));
a.ws.close();
await wait(150);
process.exit(0);
