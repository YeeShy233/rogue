import { makeBot, auth, join, wait, me, waitFor, getEffects } from './_t7_helpers.mjs';

/* 验收 #11：虚空行者(phase)约每 4 秒短距闪现，落地不与玩家重叠（保留 40 单位间距）。
   用 phase 特效的落地坐标来量「闪现落点与玩家间距」，避开落地后继续追打的干扰。 */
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

let sawType6 = false;
await waitFor(() => {
  const p = me(a);
  const s = a.lastSnap;
  if (!p || !s || !p.ig) return false;
  if ((s.m || []).some(m => m.type === 6)) sawType6 = true;
  return !!(sawType6 && getEffects(a, 'phase').length >= 2);
}, 20000, 200);

const p = me(a);
const px = p ? p.x : 0, py = p ? p.y : 0;
const effs = getEffects(a, 'phase');
const gaps = effs.map(e => Math.hypot(e.x - px, e.y - py));
const minGap = gaps.length ? Math.min(...gaps) : Infinity;
console.log('sawType6=' + sawType6 + ' 闪现特效次数=' + effs.length + ' 落点间距样本=' + JSON.stringify(gaps.map(g => Math.round(g))) + ' 最小=' + (minGap === Infinity ? 'n/a' : Math.round(minGap)));
a.ws.close();
await wait(150);
process.exit(0);
