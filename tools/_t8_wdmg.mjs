import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 种图七号（34 攻 / 376 射程 / 270 血）实测 12 把武器：
   - 专属事件（施放证据）
   - hit 事件（怪物血量下降，读 dmg）
   - 怪物 hp 下降中间帧（读 m[].h）
   - projectile kind：3=冰锥 4=回旋镖 5=血刃 0=盾 2=飞刀 */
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
  const bot = makeBot('t8wdmg');
  await auth(bot, '种图七号', '1234');
  await join(bot);
  console.log('auth ok, user=', bot.user, 'dmg=34 range=376 hp=270');

  const evidence = {};
  for (const k of ALL) evidence[k] = { got: false, events: new Set() };
  let totalHits = 0, dmgSamples = [];
  let sawHpDrop = false, prevHp = {};
  const projKinds = new Set();

  for (let round = 1; round <= 5; round++) {
    await startRound(bot);
    prevHp = {};
    const t0 = Date.now();
    while (Date.now() - t0 < 40000) {
      const p = me(bot);
      if (!p) { await wait(120); continue; }
      for (const [k, v] of Object.entries(p.wp || {})) if (v > 0) evidence[k].got = true;
      // 怪物 hp 下降中间帧
      for (const m of (bot.lastSnap.m || [])) {
        if (prevHp[m.i] === undefined) prevHp[m.i] = m.hp;
        else if (m.hp < prevHp[m.i]) { prevHp[m.i] = m.hp; sawHpDrop = true; }
      }
      // 投射物 kind
      for (const j of (bot.lastSnap.pr || [])) projKinds.add(j.k);
      // 事件
      for (const e of bot.effects) {
        if (e.k === 'hit') { totalHits++; dmgSamples.push(e.dmg); }
        for (const k of ALL) if (ev[k].includes(e.k)) evidence[k].events.add(e.k);
      }
      bot.effects.length = 0;

      if (p.im === 1 && p.up) {
        const fresh = (p.ofw || []).find(o => o.fresh && o.id.startsWith('w:'));
        const upw = (p.ofw || []).find(o => o.id.startsWith('w:'));
        const pick = fresh || upw || (p.ofw || [])[0];
        if (pick) { bot.send({ t: 'upgrade', id: pick.id }); await wait(120); continue; }
      }
      if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(120); continue; }
      await wait(60);
    }
    bot.send({ t: 'quit' });
    await wait(1000);
    console.log('第', round, '轮，累计武器:', ALL.filter(k => evidence[k].got).join(','));
  }

  console.log('=== 结果 ===');
  for (const k of ALL) {
    const e = evidence[k];
    console.log((e.got ? '✅' : '❌') + ' ' + k.padEnd(7) + ' 拿到:' + (e.got ? '是' : '否') + ' 事件:[' + [...e.events].join(',') + ']');
  }
  console.log('hit 总数:', totalHits, 'dmg 样本:', dmgSamples.slice(0, 8).join(','));
  console.log('怪物 hp 下降中间帧:', sawHpDrop);
  console.log('投射物 kind 观察(0盾2刀3冰4镖5血1弹):', [...projKinds].sort().join(','));
  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
