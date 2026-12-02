import { makeBot, auth, join, wait, me, autoPlay } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A');
await wait(200);
await auth(a, '局中A' + tag, '1234');
await join(a, 'tkA' + tag);
a.send({ t: 'mode', mode: 'standard' });
await wait(150);
a.send({ t: 'ready', on: true });
await wait(300);

// A 保持距离游走并自动推进，存活至第 3 关以上
let aStage = 1;
for (let i = 0; i < 800; i++) {
  const ang = (i * 0.3) % (Math.PI * 2);
  a.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) });
  autoPlay(a);
  const p = me(a);
  if (p) aStage = p.st;
  if (aStage >= 3) break;
  await wait(120);
}
console.log('A 打到第', aStage, '关，此时局中进新人 C');

// C 在对局进行中登录进房
const c = makeBot('C');
await auth(c, '局中C' + tag, '1234');
await join(c, 'tkC' + tag);
await wait(500);
const pc = me(c);
const pa = me(a);
console.log('=== 局中新人 C 状态 ===');
console.log('C.id =', c.id, ' C.ig =', pc && pc.ig, '(应 0，观战位不下场)');
console.log('C.alive =', pc && pc.a, ' C.hp =', pc && pc.h, '(应满血不挨打)');
console.log('C.stage =', pc && pc.st, '(应仍 1，没跟着 A 进度)');
console.log('players.size =', a.lastSnap && (a.lastSnap.p || []).length, '(应 2)');
console.log('A.ig =', pa && pa.ig, '(应 1，A 仍在打)  A.stage =', pa && pa.st);
console.log('phase =', a.lastSnap && a.lastSnap.ph, '(应 1，仍在局中)');

// 验证 C 随后数秒仍不受击、不影响进度
let cHpStable = true;
let cStageStable = true;
for (let i = 0; i < 40; i++) {
  await wait(150);
  const pp = me(c);
  if (pp && pp.h < 120) cHpStable = false;
  if (pp && pp.st !== 1) cStageStable = false;
}
console.log('C 持续满血(不挨打) =', cHpStable, ' C 进度不动 =', cStageStable);

a.ws.close(); c.ws.close();
await wait(200);
process.exit(0);
