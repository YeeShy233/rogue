import { makeBot, auth, join, wait, me, waitFor, getEffects } from './_t7_helpers.mjs';

/* 验收 #10：自爆虫(bomber)进入 70 范围内停止并启动引信(fu=1)，约 0.6s 后爆炸：造成伤害 + 橙红 boom + 击杀 +1 */
const a = makeBot('A');
await wait(200);
await auth(a, '种图七号', '1234');
await join(a);
await wait(300);
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'map', idx: 3 });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);

let sawFuse = false, sawBoom = false, hpDrop = false, killUp = false;
let baseHp = null, baseKills = null;
await waitFor(() => {
  const p = me(a);
  const s = a.lastSnap;
  if (!p || !s || !p.ig) return false;
  if (baseHp === null) baseHp = p.h;
  if (baseKills === null) baseKills = p.k;
  for (const m of (s.m || [])) if (m.type === 5 && m.fu === 1) sawFuse = true;
  if (getEffects(a, 'boom').some(e => e.orange)) sawBoom = true;
  if (p.h < baseHp - 20) hpDrop = true;
  if (p.k > baseKills) killUp = true;
  return !!(sawFuse && sawBoom && hpDrop && killUp);
}, 30000, 200);

console.log('sawFuse=' + sawFuse + ' sawBoom(orange)=' + sawBoom + ' hpDrop=' + hpDrop + ' killUp=' + killUp + ' baseHp=' + baseHp);
a.ws.close();
await wait(150);
process.exit(0);
