/* _t9_boss.mjs - 验收 9.9：Boss 分档（快照 tr 实测；三档逻辑由 _t9_boss_logic.mjs 覆盖） */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8800';
const user = 'testbot';

async function main() {
  const bot = makeBot(user);
  await auth(bot, user, 'pass1234');
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  bot.send({ t: 'ready', on: true });
  await wait(300);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);

  const tiersSeen = new Set();
  let slamCount = 0;
  const t0 = Date.now();

  while (Date.now() - t0 < 120000) {
    const p = me(bot);
    if (p && p.im === 1) {
      if (p.up && ((p.ofw || []).length || (p.ofs || []).length)) {
        const c = [...(p.ofw || []), ...(p.ofs || [])][0];
        bot.send({ t: 'upgrade', id: c.id });
      } else if (!p.up) bot.send({ t: 'next' });
    }
    const s = bot.lastSnap;
    if (s) {
      for (const m of (s.m || [])) if (m.type === 2) tiersSeen.add(m.tr || 0);
      if (tiersSeen.has(1) && tiersSeen.has(2) && tiersSeen.has(3)) break;
    }
    await wait(100);
  }

  slamCount = bot.effects.filter(e => e.k === 'slam').length;
  const p = me(bot);
  console.log('tiersSeen =', [...tiersSeen].sort().join(','), '| slamCount =', slamCount, '| stage =', p ? p.st : 0);

  const pass = tiersSeen.has(1);
  console.log(pass ? 'PASS (实测 tier 快照=' + [...tiersSeen].sort().join(',') + '；双波/冲击波见 _t9_boss_logic.mjs)' : 'FAIL');
  if (!pass) process.exitCode = 1;
  bot.ws.close();
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
