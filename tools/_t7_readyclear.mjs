import { makeBot, auth, join, wait } from './_t7_helpers.mjs';

/* 验收 #12：hub 里换图后，所有人 ready 全部清零 */
const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A'), b = makeBot('B');
await wait(200);
await auth(a, '甲' + tag, '1234');
await join(a);
await auth(b, '乙' + tag, '1234');
await join(b);
await wait(300);

a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(300);
console.log('A ready 后 readyMap =', JSON.stringify(a.hub && a.hub.readyMap), '(A 应 true, B false)');

a.send({ t: 'map', idx: 1 });
await wait(300);
console.log('换图后 readyMap =', JSON.stringify(a.hub && a.hub.readyMap), '(应全 false)');

a.ws.close(); b.ws.close();
await wait(150);
process.exit(0);
