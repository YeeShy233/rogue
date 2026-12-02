/* _t16_pd.mjs - 真机探针（8799 副本）：开局战斗一段时间，选择技能卡使地面圈生成，
   统计快照 pd 数组里出现过的 kind，确认存活圈确实进入快照 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

async function main() {
  const bot = makeBot('t16pd');
  await auth(bot, 'testbot', 'pass1234');
  await join(bot);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 0, 8000);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);

  const kinds = new Set();
  let maxLen = 0;
  let ang = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    ang += 0.4;
    bot.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) });
    const s = bot.lastSnap;
    if (s && Array.isArray(s.pd)) {
      if (s.pd.length > maxLen) maxLen = s.pd.length;
      for (const q of s.pd) kinds.add(q.k);
    }
    const p = me(bot);
    if (p && p.up) {
      const pick = (p.ofs || []).find(c => c.id) || (p.ofp || []).find(c => c.id) || (p.ofw || [])[0];
      if (pick) { bot.send({ t: 'upgrade', id: pick.id }); await wait(150); continue; }
    }
    if (p && p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(120); continue; }
    await wait(80);
  }
  console.log('pd 最大条数:', maxLen);
  console.log('见过的 kind:', [...kinds].join(',') || '（一个都没出现）');
  console.log('连接存活:', !bot.closed);
  bot.ws.close();
  if (!kinds.size) process.exitCode = 1;
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
