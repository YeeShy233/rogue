import { makeBot, auth, wait } from './_t7_helpers.mjs';
const a = makeBot('A');
await wait(200);
const ok = await auth(a, '种图七号', '1234');
console.log('注册/登录 种图七号:', ok ? 'ok user=' + a.user : 'fail');
a.ws.close();
await wait(150);
process.exit(0);
