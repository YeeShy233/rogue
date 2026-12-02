import { makeBot, auth, join, wait, waitRunover, me } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A');
await wait(200);
await auth(a, '一命' + tag, '1234');
await join(a, 'tk' + tag);
a.send({ t: 'mode', mode: 'onelife' });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(300);
console.log('started ph =', a.lastSnap && a.lastSnap.ph, 'md =', a.lastSnap && a.lastSnap.md);

// 保持静止等待死亡，观察 runover 与倍率
const ro = await waitRunover(a, 45000);
console.log('runover =', JSON.stringify(ro));
const p = me(a);
console.log('期望 cores = round((1*4 + 0 + floor(kills/5)) * 1.5)');
console.log('原始 cores(标准) =', ro ? ro.stage * 4 + Math.floor(ro.kills / 5) : '?', '→ ×1.5 =', ro ? Math.round((ro.stage * 4 + Math.floor(ro.kills / 5)) * 1.5) : '?');
console.log('实际 cores =', ro && ro.cores);
a.ws.close();
await wait(200);
process.exit(0);
