import { makeBot, auth, join, wait, me, autoPlay } from './_t7_helpers.mjs';

/* 验收 #2 + #4：主线(标准)从第 1 张图一路打到第 40 关通关。
   - 沿途用探针 bot 触发 broadcastHub，读回通关账号的 maps 解锁进度（10→2 / 20→3 / 30→4）
   - 到 40 关清完 Boss 后 runover 应带 win:1（晶核公式结果 +50，账号 clears+1） */
const a = makeBot('A');
await wait(200);
await auth(a, '通关七号', '1234');
await join(a);
await wait(300);
console.log('登录后 hub.maps =', a.hub && a.hub.maps);
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
a.send({ t: 'map', idx: 1 });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(400);
console.log('开局 stage =', me(a) && me(a).st);

async function probeMaps() {
  try {
    const pr = makeBot('P');
    await wait(150);
    await auth(pr, '探针' + Date.now().toString(36), '1234');
    await join(pr);
    await wait(400);
    const m = a.hub && a.hub.maps;
    pr.ws.close();
    return m;
  } catch (e) { return 'probe失败'; }
}

const mapsAt = {};
let d11 = false, d21 = false, d31 = false;
const t0 = Date.now();
while (Date.now() - t0 < 12 * 60 * 1000) {
  if (a.runover) break;
  const p = me(a);
  if (p && p.ig && p.st) {
    if (p.st >= 11 && !d11) { d11 = true; mapsAt['到11关'] = await probeMaps(); }
    if (p.st >= 21 && !d21) { d21 = true; mapsAt['到21关'] = await probeMaps(); }
    if (p.st >= 31 && !d31) { d31 = true; mapsAt['到31关'] = await probeMaps(); }
  }
  autoPlay(a);
  await wait(100);
}
console.log('沿途 maps 解锁 =', JSON.stringify(mapsAt));
console.log('runover =', JSON.stringify(a.runover));
const p = me(a);
console.log('最终 stage =', p && p.st, '用时秒 =', Math.round((Date.now() - t0) / 1000));
a.ws.close();
await wait(150);
process.exit(0);
