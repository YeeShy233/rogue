import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 验收 #7：刷新一次，上下两组同时换新，且 rr 只减 1。
   附带 #8：单人/多人各选一张卡都能继续（这里先测单人，多人另测）。 */
async function main() {
  const bot = makeBot('t8reroll');
  await auth(bot, '通关七号', '1234');
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);

  // 等待第一关结算
  await waitFor(() => { const p = me(bot); return p && p.im === 1 && p.up; }, 60000);
  let p = me(bot);
  const w0 = (p.ofw || []).map(o => o.id).join(',');
  const s0 = (p.ofs || []).map(o => o.id).join(',');
  const rr0 = p.rr;
  console.log('刷新前 ofw=', w0, 'ofs=', s0, 'rr=', rr0);

  // 发 reroll
  bot.send({ t: 'reroll' });
  await wait(400);
  p = me(bot);
  const w1 = (p.ofw || []).map(o => o.id).join(',');
  const s1 = (p.ofs || []).map(o => o.id).join(',');
  const rr1 = p.rr;
  console.log('刷新后 ofw=', w1, 'ofs=', s1, 'rr=', rr1);
  const wChanged = w1 !== w0, sChanged = s1 !== s0;
  console.log('上组换了:', wChanged, '下组换了:', sChanged, 'rr 减1:', rr0 - rr1 === 1, '(rr0=' + rr0 + ' rr1=' + rr1 + ')');

  // 选一张卡（继续）
  const pick = (p.ofw || []).concat(p.ofs || [])[0];
  if (pick) { bot.send({ t: 'upgrade', id: pick.id }); console.log('选了', pick.id); }
  await wait(500);
  p = me(bot);
  console.log('选卡后 pending=', p.pd, 'up=', p.up, '（单人能继续）');

  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
