import { makeBot, auth, join, wait, me } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
// 购买乙 up.atk=10（种子账号），新号无加成
const x = makeBot('X');
const y = makeBot('Y');
await wait(200);
await auth(x, '购买乙', '1234');
await auth(y, '新号' + tag, '1234');
await join(x, 'tkX' + tag);
await join(y, 'tkY' + tag);
await wait(200);

console.log('X(购买乙) meta.up =', JSON.stringify(x.meta && x.meta.up));
console.log('Y(新号) meta.up =', JSON.stringify(y.meta && y.meta.up));

x.send({ t: 'mode', mode: 'standard' });
await wait(150);
x.send({ t: 'ready', on: true });
await wait(100);
y.send({ t: 'ready', on: true });
await wait(400);

const px = me(x), py = me(y);
console.log('=== 局外加成只作用各自角色 ===');
console.log('X dmg =', px && px.d, ' maxHp =', px && px.mh, '(atk=10 → 攻击应 = 14+20 = 34)');
console.log('Y dmg =', py && py.d, ' maxHp =', py && py.mh, '(无加成 → 攻击应 = 14)');
console.log('X 攻击是否 +20 =', px && px.d === 34, ' Y 攻击是否 14 =', py && py.d === 14);
x.ws.close(); y.ws.close();
await wait(200);
process.exit(0);
