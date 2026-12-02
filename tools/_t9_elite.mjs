/* _t9_elite.mjs - 验收 9.3：精英怪刷新 / 光环 / 三选一掉落 / 分裂 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8800';
const user = 'testbot';

async function main() {
  const bot = makeBot(user);
  const ok = await auth(bot, user, 'pass1234');
  console.log('auth:', ok, 'user=', bot.user, 'PORT=', PORT);
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  bot.send({ t: 'ready', on: true });
  await wait(300);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);

  const aurasSeen = new Set();
  let eliteSightings = 0, eliteKills = 0, splitSeen = 0, upAfterElite = 0;
  let lastEliteKillTick = -1;
  const t0 = Date.now();

  while (Date.now() - t0 < 150000) {
    // 自动推进
    const p = me(bot);
    if (p && p.im === 1) {
      if (p.up && ((p.ofw || []).length || (p.ofs || []).length)) {
        const c = [...(p.ofw || []), ...(p.ofs || [])][0];
        bot.send({ t: 'upgrade', id: c.id });
      } else if (!p.up) bot.send({ t: 'next' });
    }
    // 观察快照
    const s = bot.lastSnap;
    if (s) {
      for (const m of (s.m || [])) {
        if (m.type === 7) {
          eliteSightings++;
          if (m.au) aurasSeen.add(m.au);
          if (m.au === 'split') splitSeen++;
          if (typeof m.ar !== 'number' || m.ar <= 0) console.log('WARN elite missing ar', m.i);
        }
      }
      const pp = me(bot);
      if (pp && pp.up) {
        // 有精英击杀后 pending/up 应转真
        upAfterElite++;
      }
    }
    await wait(120);
  }

  // 统计精英击杀事件（effects 里 k==='elite'）
  eliteKills = bot.effects.filter(e => e.k === 'elite').length;
  const p = me(bot);
  console.log('eliteSightings =', eliteSightings, '| eliteKills =', eliteKills, '| aurasSeen =', [...aurasSeen].join(','), '| splitSeen =', splitSeen);
  console.log('upObserved =', upAfterElite, '| stage =', p ? p.st : 0, '| stageKills =', p ? p.sk : 0);

  const pass = eliteSightings > 0 && eliteKills > 0;
  console.log(pass ? 'PASS' : 'FAIL');
  if (!pass) process.exitCode = 1;
  bot.ws.close();
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
