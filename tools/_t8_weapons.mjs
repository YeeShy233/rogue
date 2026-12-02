import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

const ALL = ['shield', 'chain', 'burst', 'flame', 'frost', 'dagger', 'ice', 'boom', 'orbit', 'mine', 'blood', 'turret'];
const ev = {
  shield: ['throw'], chain: ['chain'], burst: ['shoot'], flame: ['flame'],
  frost: ['frost'], dagger: ['shoot'], ice: ['shoot'], boom: ['throw'],
  orbit: [], mine: ['mine', 'mineboom'], blood: ['blood'], turret: ['turret', 'turretshoot'],
};

async function startRound(bot) {
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 0, 8000);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
}

async function main() {
  const bot = makeBot('t8weapon');
  await auth(bot, '通关七号', '1234');
  await join(bot);
  console.log('auth ok, user=', bot.user);

  const evidence = {};
  for (const k of ALL) evidence[k] = { got: false, events: new Set(), hpDrop: false };
  let prevHp = {};   // 本轮 monster id -> hp

  for (let round = 1; round <= 5; round++) {
    await startRound(bot);
    prevHp = {};
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      const p = me(bot);
      if (!p) { await wait(150); continue; }
      for (const [k, v] of Object.entries(p.wp || {})) if (v > 0) evidence[k].got = true;
      // 怪物 hp 下降 = 有伤害
      for (const m of (bot.lastSnap.m || [])) {
        if (prevHp[m.i] === undefined) prevHp[m.i] = m.hp;
        else if (m.hp < prevHp[m.i]) { prevHp[m.i] = m.hp; if (Object.keys(p.wp || {}).length) for (const k of Object.keys(p.wp)) evidence[k].hpDrop = true; }
      }
      for (const e of bot.effects) for (const k of ALL) if (ev[k].includes(e.k)) evidence[k].events.add(e.k);
      bot.effects.length = 0;

      if (p.im === 1 && p.up) {
        const fresh = (p.ofw || []).find(o => o.fresh && o.id.startsWith('w:'));
        const upw = (p.ofw || []).find(o => o.id.startsWith('w:'));
        const pick = fresh || upw || (p.ofw || [])[0];
        if (pick) { bot.send({ t: 'upgrade', id: pick.id }); await wait(150); continue; }
      }
      if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(150); continue; }
      await wait(80);
    }
    bot.send({ t: 'quit' });
    const got = ALL.filter(k => evidence[k].got);
    console.log('第', round, '轮，累计武器:', got.join(','));
    await wait(1000);
  }

  console.log('=== 12 把武器实测 ===');
  for (const k of ALL) {
    const e = evidence[k];
    console.log((e.got ? '✅' : '❌') + ' ' + k.padEnd(7) + ' 拿到:' + (e.got ? '是' : '否') + ' 专属事件:[' + [...e.events].join(',') + '] 掉血:' + (e.hpDrop ? '是' : '否'));
  }
  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
