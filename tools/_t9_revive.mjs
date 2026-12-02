/* _t9_revive.mjs - 验收 9.11：拉人复活 + 倒地代价 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

async function main() {
  const ua = 'testbot';
  const ub = 'testbot2';
  const A = makeBot(ua), B = makeBot(ub);
  await auth(A, ua, 'pass1234');
  await auth(B, ub, 'pass1234');
  await join(A); await join(B);
  A.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  A.send({ t: 'ready', on: true });
  B.send({ t: 'ready', on: true });
  await wait(300);
  await waitFor(() => A.lastSnap && A.lastSnap.ph === 1, 10000);

  let ok = true;
  const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

  // A 主动退出（按阵亡算 → 倒地）
  A.send({ t: 'quit' });
  await wait(500);
  let pa = me(A);
  check('A 倒地(dn=1)', pa && pa.dn === 1);

  // B 靠近 A 并保持在 70 内，观察 revProg 增长
  let sawProg = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 6000) {
    pa = me(A); const pb = me(B);
    if (pa && pb) {
      const dx = pa.x - pb.x, dy = pa.y - pb.y;
      const d = Math.hypot(dx, dy) || 1;
      B.send({ t: 'input', dx: dx / d, dy: dy / d });
      if (pa.rp > 0) sawProg = Math.max(sawProg, pa.rp);
      if (pa.a && pa.dn === 0) break;   // 已复活
    }
    await wait(100);
  }
  check('B 靠近出现救援进度(rp>0)', sawProg > 0);

  pa = me(A);
  const expectHp = pa ? Math.ceil(pa.mh * 0.5) : 0;
  check('A 复活且 hp=ceil(mh*0.5)=' + expectHp, !!pa && pa.a === true && pa.dn === 0 && pa.h === expectHp);

  // 倒地代价：A 再倒一次（quit）
  A.send({ t: 'quit' });
  await wait(400);
  const downs2 = me(A);
  console.log('A 第二次倒地 dn=', downs2 && downs2.dn, 'h=', downs2 && downs2.h);

  A.ws.close(); B.ws.close();
  console.log(ok ? 'PASS' : 'FAIL');
  if (!ok) process.exitCode = 1;
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
