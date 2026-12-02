import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 验收 #4 补充：heal（回春）自动施放。
   种图七号 270 血，原地受击至 hp<60%（162）后应触发 heal。 */
async function main() {
  const bot = makeBot('t8heal');
  await auth(bot, '种图七号', '1234');
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
  console.log('进入局内');

  let haveHeal = false;
  let sawHealEvent = 0, sawFreezeEvent = 0;
  let minHp = 999;
  const t0 = Date.now();

  while (Date.now() - t0 < 120000) {
    const p = me(bot);
    if (!p) { await wait(150); continue; }
    if (p.h < minHp) minHp = p.h;

    // 选牌：优先 heal
    if (p.im === 1 && p.up) {
      const healCard = (p.ofs || []).find(o => o.id === 's:heal');
      const anySk = (p.ofs || []).find(o => o.id.startsWith('s:'));
      const pick = healCard || anySk || (p.ofw || [])[0];
      if (pick) { bot.send({ t: 'upgrade', id: pick.id }); await wait(150); continue; }
    }
    if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(150); continue; }

    if ((p.kl || {}).heal > 0) haveHeal = true;

    for (const e of bot.effects) {
      if (e.k === 'heal') sawHealEvent++;
      if (e.k === 'freeze') sawFreezeEvent++;
    }
    bot.effects.length = 0;

    if (haveHeal && (p.kl || {}).heal > 0 && sawHealEvent > 0) break;  // 已触发，结束

    await wait(100);
  }

  const p = me(bot);
  console.log('=== 结果 ===');
  console.log('kl:', JSON.stringify(p && p.kl));
  console.log('hp:', p && p.h, '/', p && p.mh, '（最低降到', minHp, '）');
  console.log('heal 触发次数:', sawHealEvent, 'freeze 触发次数:', sawFreezeEvent);
  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
