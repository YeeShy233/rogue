import { makeBot, auth, join, wait, me, getEffects, autoPlay } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A');
const b = makeBot('B');
await wait(200);

await auth(a, '复活A' + tag, '1234');
await auth(b, '复活B' + tag, '1234');
await join(a, 'tkA' + tag);
await join(b, 'tkB' + tag);

a.send({ t: 'mode', mode: 'standard' });
await wait(150);
a.send({ t: 'ready', on: true });
await wait(100);
b.send({ t: 'ready', on: true });
await wait(300);
console.log('started ph =', a.lastSnap && a.lastSnap.ph);

const t0 = Date.now();
let diedAt = null;
let reviveEff = null;
let bSeAtRevive = null;
let aHpAtDeath = null;
let bDied = false;

// A 全程保持静止（承受攻击）；B 自始绕圈游走，存活并负责清关；双方均自动选卡/进入下一关
for (let i = 0; i < 800; i++) {
  const ang = (i * 0.28) % (Math.PI * 2);
  b.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) });
  autoPlay(a);
  autoPlay(b);
  await wait(120);
  const pa = me(a), pb = me(b);
  if (pa && !pa.a && diedAt === null) {
    diedAt = Date.now() - t0;
    aHpAtDeath = pa.h;
    console.log(`t=${diedAt}ms A 倒地 hp=${pa.h} stage=${pa.st}（B 继续风筝清关）`);
  }
  if (pb && !pb.a) { bDied = true; console.log(`t=${Date.now()-t0}ms B 也倒了，全灭结算`); break; }
  const rv = getEffects(a, 'revive');
  if (rv.length && reviveEff === null) {
    reviveEff = rv[0];
    bSeAtRevive = pb ? pb.se : null;
    break;
  }
}

const pa = me(a), pb = me(b);
const bSnap = b.lastSnap ? (b.lastSnap.p || []).find(x => x.id === b.id) : null;
console.log('=== 结果 ===');
console.log('A 倒地耗时(ms) =', diedAt, ' 倒地时 hp =', aHpAtDeath);
console.log('B 是否存活 =', !bDied, ' B 最终 kills =', pb && pb.k, ' stageExp =', pb && pb.se);
console.log('revive effect =', reviveEff ? JSON.stringify(reviveEff) : 'null');
console.log('B.stageExp(清关时刻) =', bSeAtRevive, '  期望 reviveExp = round(0.7*B.se) =', bSeAtRevive != null ? Math.round(0.7 * bSeAtRevive) : '?');
console.log('A 最终: alive =', pa && pa.a, ' hp =', pa && pa.h, ' exp =', pa && pa.e, ' lvl =', pa && pa.lv, ' stage =', pa && pa.st);
console.log('B 最终: alive =', pb && pb.a, ' hp =', pb && pb.h, ' lvl =', pb && pb.lv);
a.ws.close(); b.ws.close();
await wait(200);
process.exit(0);
