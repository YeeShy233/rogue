import { makeBot, auth, join, wait, me } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A');   // 房主（先入座）
const b = makeBot('B');
await wait(200);
await auth(a, '准备A' + tag, '1234');
await auth(b, '准备B' + tag, '1234');
await join(a, 'tkA' + tag);
await join(b, 'tkB' + tag);
await wait(300);
console.log('[0] 初始 hub =', JSON.stringify(a.hub));

// 1. 非房主改模式 → 应被拒（B 是房主吗？A 先入座是房主）
b.send({ t: 'mode', mode: 'horde' });
await wait(300);
console.log('[1] 非房主(B)改模式后 hub.mode =', a.hub.mode, '(应仍为 null)');

// 2. 房主选模式 standard
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
console.log('[2] 房主选模式后 mode =', a.hub.mode, 'readyMap =', JSON.stringify(a.hub.readyMap));

// 3. 只有 A 准备 → 不开局
a.send({ t: 'ready', on: true });
await wait(400);
console.log('[3] 只有 A 准备 → phase =', a.hub.phase, '(应仍 hub)');

// 4. 房主换模式 → 两人 ready 都清
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
console.log('[4] 房主换模式后 readyMap =', JSON.stringify(a.hub.readyMap), '(应都是 false)');

// 5. 两人都准备 → 自动开局
a.send({ t: 'ready', on: true });
await wait(100);
b.send({ t: 'ready', on: true });
await wait(400);
console.log('[5] 两人都准备 → phase =', a.hub.phase, '(应 playing)');

// 6. 局中发 ready/mode → 忽略
b.send({ t: 'ready', on: false });
await wait(150);
a.send({ t: 'mode', mode: 'horde' });
await wait(150);
console.log('[6] 局中 mode =', a.hub.mode, '(应仍 standard，被忽略)');

a.ws.close(); b.ws.close();
await wait(200);
process.exit(0);
