import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 验收 #8：多人各自选一张卡都能继续（不会互相卡住） */
async function main() {
  const A = makeBot('t8mA');
  const B = makeBot('t8mB');
  await auth(A, '通关七号', '1234');
  await auth(B, '种图七号', '1234');
  await join(A);
  await join(B);
  console.log('A id=', A.id, 'B id=', B.id);

  A.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  A.send({ t: 'ready', on: true });
  B.send({ t: 'ready', on: true });
  await wait(300);
  await waitFor(() => A.lastSnap && A.lastSnap.ph === 1, 10000);
  console.log('两人进入局内');

  // 等待双方进入结算面板
  await waitFor(() => { const a = me(A), b = me(B); return a && b && a.im === 1 && b.im === 1; }, 90000);
  let a = me(A), b = me(B);
  console.log('A 结算: up=', a.up, 'pending=', a.pd, 'ofw=', JSON.stringify((a.ofw || []).map(o => o.id)));
  console.log('B 结算: up=', b.up, 'pending=', b.pd, 'ofw=', JSON.stringify((b.ofw || []).map(o => o.id)));

  // 各自选第一张卡
  if (a.up && (a.ofw || []).length) A.send({ t: 'upgrade', id: a.ofw[0].id });
  if (b.up && (b.ofw || []).length) B.send({ t: 'upgrade', id: b.ofw[0].id });
  await wait(600);

  a = me(A); b = me(B);
  console.log('A 选卡后: up=', a.up, 'pending=', a.pd, 'wp=', JSON.stringify(a.wp));
  console.log('B 选卡后: up=', b.up, 'pending=', b.pd, 'wp=', JSON.stringify(b.wp));

  // 两人都点下一关
  A.send({ t: 'next' });
  B.send({ t: 'next' });
  await wait(600);
  a = me(A); b = me(B);
  console.log('A next 后: ready=', a.rdy, 'st=', a.st, 'B next 后: ready=', b.rdy, 'st=', b.st);

  // 看是否推进到下一关（两人都 ready）
  await waitFor(() => { const aa = me(A); return aa && aa.im === 0 && aa.st >= 2; }, 15000);
  a = me(A); b = me(B);
  console.log('推进后 A.st=', a.st, 'B.st=', b.st, '（应都 >=2，说明两人选卡都能继续）');

  A.ws.close(); B.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
