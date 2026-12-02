import { makeBot, auth, join, wait } from './_t6_helpers.mjs';

const jia = makeBot('甲');
const yi = makeBot('乙');
await wait(200);

// 购买甲：余额 30
await auth(jia, '购买甲', '1234');
await join(jia, 'tk-jia');
console.log('甲 meta =', JSON.stringify(jia.meta));

jia.send({ t: 'meta:buy', id: 'atk' });
await wait(300);
console.log('甲 买 atk(25) 后 meta =', JSON.stringify(jia.meta), 'err =', jia.metaErr);

jia.send({ t: 'meta:buy', id: 'atk' });   // 还需 40，余额 5 → 不够
await wait(300);
console.log('甲 再买 atk(40) → err =', jia.metaErr, 'cores =', jia.meta.cores, 'up.atk =', jia.meta.up.atk);

// 购买乙：余额 2000，买 atk 到满级(10)
await auth(yi, '购买乙', '1234');
await join(yi, 'tk-yi');
console.log('乙 meta =', JSON.stringify(yi.meta));
for (let i = 0; i < 11; i++) {
  yi.send({ t: 'meta:buy', id: 'atk' });
  await wait(180);
}
console.log('乙 连买 11 次 atk 后 up.atk =', yi.meta.up.atk, 'cores =', yi.meta.cores, '最后 err =', yi.metaErr);

jia.ws.close(); yi.ws.close();
await wait(200);
process.exit(0);
