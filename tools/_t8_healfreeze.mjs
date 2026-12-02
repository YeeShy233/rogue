import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 弱账号（种图七号 270 血）验证 heal / freeze 两个条件性技能的自动施放：
   - 快速获取 heal / freeze 技能
   - 原地受击触发 heal（hp<60%）与 freeze（近身 ≥5 怪或 Boss 接近） */
async function main() {
  const bot = makeBot('t8healfz');
  const ok = await auth(bot, '种图七号', '1234');
  console.log('auth:', ok, 'user=', bot.user);
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  bot.send({ t: 'ready', on: true });
  await wait(300);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
  console.log('进入局内');

  const skillEvents = { storm: 0, meteor: 0, venom: 0, freeze: 0, heal: 0, rage: 0 };
  let haveHeal = false, haveFreeze = false;
  const t0 = Date.now();

  while (Date.now() - t0 < 150000) {
    const p = me(bot);
    if (!p) { await wait(150); continue; }

    // 选技能：优先 heal / freeze
    if (p.im === 1 && p.up) {
      const want = (p.ofs || []).find(o => o.id === 's:heal' || o.id === 's:freeze');
      const anySk = (p.ofs || []).find(o => o.id.startsWith('s:'));
      const pick = want || anySk || (p.ofw || [])[0];
      if (pick) { bot.send({ t: 'upgrade', id: pick.id }); await wait(150); continue; }
    }
    if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(150); continue; }

    const kl = p.kl || {};
    if (kl.heal > 0) haveHeal = true;
    if (kl.freeze > 0) haveFreeze = true;

    for (const e of bot.effects) {
      if (e.k in skillEvents) skillEvents[e.k]++;
    }
    bot.effects.length = 0;

    // 获得 heal 与 freeze 后原地受击（不再移动），触发条件
    if (haveHeal && haveFreeze && p.im !== 1) {
      bot.send({ t: 'input', dx: 0, dy: 0 });
    }
    await wait(100);
  }

  const p = me(bot);
  console.log('=== 结果 ===');
  console.log('kl:', JSON.stringify(p && p.kl));
  console.log('hp:', p && p.h, '/', p && p.mh);
  console.log('技能施放事件:', JSON.stringify(skillEvents));
  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
