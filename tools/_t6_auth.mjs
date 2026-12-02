import { makeBot, auth, join, wait } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
const name = '认证' + tag;
const pass = '1234';

// 1. 注册
const r1 = makeBot('r1');
await wait(200);
r1.send({ t: 'auth', mode: 'register', user: name, pass });
await wait(300);
console.log('[1] 注册成功 user =', r1.user, 'err =', r1.authErr);

// 2. 重名注册 → 拒
const r2 = makeBot('r2');
r2.send({ t: 'auth', mode: 'register', user: name, pass });
await wait(300);
console.log('[2] 重名注册 err =', r2.authErr);

// 3. 密码错 → 拒
const r3 = makeBot('r3');
r3.send({ t: 'auth', mode: 'login', user: name, pass: 'wrongpass' });
await wait(300);
console.log('[3] 密码错 err =', r3.authErr);

// 4. 正确登录 → auth:ok 带 meta
const r4 = makeBot('r4');
r4.send({ t: 'auth', mode: 'login', user: name, pass });
await wait(300);
console.log('[4] 正确登录 user =', r4.user, 'session?', !!r4.session, 'token =', JSON.stringify(r4.token), 'meta =', JSON.stringify(r4.meta));

// 5. 用 session 自动登录
const r5 = makeBot('r5');
r5.send({ t: 'auth', mode: 'session', session: r4.session });
await wait(300);
console.log('[5] session 自动登录 user =', r5.user, 'err =', r5.authErr);

// 6. 同账号两台设备：先登录的用自己的本地 token，后登录的用 lastToken 接管
const d1 = makeBot('d1');
d1.send({ t: 'auth', mode: 'login', user: name, pass });
await wait(300);
const t1 = 'dev1-' + tag;
d1.send({ t: 'join', name: d1.user, token: t1 });
await wait(300);
console.log('[6a] 设备1 入座 id =', d1.id, 'hub.hostId =', d1.hub && d1.hub.hostId);

const d2 = makeBot('d2');
d2.send({ t: 'auth', mode: 'login', user: name, pass });
await wait(300);
console.log('[6b] 设备2 登录拿到的 lastToken =', JSON.stringify(d2.token), '(应为设备1的 token:', t1, ')');
d2.send({ t: 'join', name: d2.user, token: d2.token || t1 });
await wait(400);
const players1 = d2.lastSnap ? (d2.lastSnap.p || []).length : -1;
console.log('[6c] 设备2 入座 id =', d2.id, '(应等于设备1 id', d1.id, ')  players.size =', players1, '(应 1，没变两个)');
console.log('     设备1 是否被踢(closed) =', d1.closed);
console.log('     设备2 meta =', JSON.stringify(d2.meta));
const metaEq = JSON.stringify({ c: d1.meta && d1.meta.cores, u: d1.meta && d1.meta.up }) === JSON.stringify({ c: d2.meta && d2.meta.cores, u: d2.meta && d2.meta.up });
console.log('     两台设备 cores/up 一致 =', metaEq);

r1.ws.close(); r2.ws.close(); r3.ws.close(); r4.ws.close(); r5.ws.close(); d1.ws.close(); d2.ws.close();
await wait(200);
process.exit(0);
