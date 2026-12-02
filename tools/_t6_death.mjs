import { makeBot, auth, join, wait, waitRunover, me } from './_t6_helpers.mjs';

const u = '死测' + Date.now().toString(36).slice(-6);
const a = makeBot('A');
await wait(200);
const ok = await auth(a, u, '1234');
console.log('auth =', ok, 'err =', a.authErr);
const id = await join(a, 'tk-' + u);
console.log('join id =', id, 'hub =', JSON.stringify(a.hub));

a.send({ t: 'mode', mode: 'standard' });
await wait(150);
a.send({ t: 'ready', on: true });
await wait(300);
console.log('started ph =', a.lastSnap && a.lastSnap.ph);

// 保持静止等待死亡，最长 45 秒
const ro = await waitRunover(a, 45000);
console.log('runover =', JSON.stringify(ro));
await wait(600);   // 等待结算后的快照广播到达
const p = me(a);
console.log('after settle: ph =', a.lastSnap && a.lastSnap.ph, 'alive =', p && p.a, 'hp =', p && p.h, 'lvl =', p && p.lv, 'kills =', p && p.k, 'hub.phase =', a.hub && a.hub.phase, 'hub.mode =', a.hub && a.hub.mode);
a.ws.close();
await wait(200);
process.exit(0);
