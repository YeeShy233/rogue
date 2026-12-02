import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 血刃扣血 + 地雷爆炸专项：
   - blood：每次 blood 事件后玩家 hp 应下降（扣 6% 当前血）
   - mine：mine 施放后，怪物踩雷触发 mineboom */
async function main() {
  const bot = makeBot('t8bm');
  await auth(bot, '种图七号', '1234');
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
  console.log('进入局内');

  let lastHp = 0;
  let bloodEvents = 0, bloodHpDrops = 0;
  let mineEvents = 0, mineBoomEvents = 0;
  let haveBlood = false, haveMine = false;
  const t0 = Date.now();

  while (Date.now() - t0 < 90000) {
    const p = me(bot);
    if (!p) { await wait(120); continue; }
    if (lastHp === 0) lastHp = p.h;

    if ((p.wp || {}).blood > 0) haveBlood = true;
    if ((p.wp || {}).mine > 0) haveMine = true;

    // 血刃扣血检测：blood 事件后 hp 下降
    for (const e of bot.effects) {
      if (e.k === 'blood') {
        bloodEvents++;
        if (p.h < lastHp - 1) bloodHpDrops++;
      }
      if (e.k === 'mine') mineEvents++;
      if (e.k === 'mineboom') mineBoomEvents++;
    }
    bot.effects.length = 0;
    lastHp = p.h;

    // 选牌：优先 blood / mine
    if (p.im === 1 && p.up) {
      const want = (p.ofw || []).find(o => o.id === 'w:blood' || o.id === 'w:mine');
      const fresh = (p.ofw || []).find(o => o.fresh && o.id.startsWith('w:'));
      const pick = want || fresh || (p.ofw || []).find(o => o.id.startsWith('w:')) || (p.ofw || [])[0];
      if (pick) { bot.send({ t: 'upgrade', id: pick.id }); await wait(120); continue; }
    }
    if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(120); continue; }

    if (haveBlood && bloodEvents >= 3 && mineBoomEvents >= 1) break;
    await wait(80);
  }

  const p = me(bot);
  console.log('=== 结果 ===');
  console.log('wp:', JSON.stringify(p && p.wp));
  console.log('hp:', p && p.h, '/', p && p.mh);
  console.log('blood 事件:', bloodEvents, '其中扣血:', bloodHpDrops);
  console.log('mine 事件:', mineEvents, 'mineboom 爆炸:', mineBoomEvents);
  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
