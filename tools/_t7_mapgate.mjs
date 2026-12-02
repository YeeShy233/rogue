import { makeBot, auth, join, wait } from './_t7_helpers.mjs';

/* 验收 #1：新账号 hub.maps === 1；选第 2 张图回 map:err「这张图还没解锁」 */
const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A');
await wait(200);
await auth(a, '新号' + tag, '1234');
await join(a);
await wait(300);

console.log('hub.maps =', a.hub && a.hub.maps, '(应 1)');
console.log('hub.mapIdx =', a.hub && a.hub.mapIdx, '(应 1)');

a.mapErr = null;
a.send({ t: 'map', idx: 2 });
await wait(300);
console.log('选图2 → map:err =', a.mapErr, '(应「这张图还没解锁」)');

a.mapErr = null;
a.send({ t: 'map', idx: 1 });
await wait(300);
console.log('选图1 → map:err =', a.mapErr, '(应 null)');
console.log('选图1 后 hub.mapIdx =', a.hub && a.hub.mapIdx, '(应 1)');

a.ws.close();
await wait(150);
process.exit(0);
