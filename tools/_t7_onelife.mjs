import { makeBot, auth, join, wait, me, autoPlay, waitRunover } from './_t7_helpers.mjs';

/* 验收 #6：一命(onelife)第 40 关封顶，之后不再推进（推进至 40 关、清完 Boss 后点下一关 → 结算而非 41） */
const a = makeBot('A');
await wait(200);
await auth(a, '一命七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'onelife' });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);

const t0 = Date.now();
let maxStage = 0;
let over = null;
while (Date.now() - t0 < 12 * 60 * 1000) {
  const p = me(a);
  if (a.runover) { over = a.runover; break; }
  if (p && p.ig && p.st && p.st > maxStage) maxStage = p.st;
  autoPlay(a);
  await wait(100);
}
console.log('onelife 最高关 =', maxStage, ' runover =', JSON.stringify(over), ' 用时秒 =', Math.round((Date.now() - t0) / 1000));
a.ws.close();
await wait(150);
process.exit(0);
