import { makeBot, auth, wait } from './_t7_helpers.mjs';
for (const u of ['通关七号', '狂潮七号', '一命七号']) {
  const a = makeBot('A');
  await wait(150);
  const ok = await auth(a, u, '1234');
  console.log(u, ok ? 'ok' : 'FAIL');
  a.ws.close();
  await wait(150);
}
process.exit(0);
