import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

/* 技能自动施放观察脚本：
   - 使用「通关七号」强账号快速推进获取技能
   - 验证第 3 关前 ofs 空、第 3 关后有技能卡（#6）
   - 集齐 6 个技能，观察自动施放事件（#4）
   - 槽满后不再出「新技能」卡（#5） */
async function main() {
  const bot = makeBot('t8skill');
  const ok = await auth(bot, '通关七号', '1234');
  console.log('auth:', ok, 'user=', bot.user);
  await join(bot);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  bot.send({ t: 'ready', on: true });
  await wait(300);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
  console.log('进入局内');

  // 记录每关观察到的 ofs
  let seenStage1ofs = null, seenStage2ofs = null, seenStage3ofs = null;
  let lastStage = 0;
  let pickedSkills = {};   // id -> lv

  const skillEvents = { storm: 0, meteor: 0, venom: 0, freeze: 0, heal: 0, rage: 0 };

  const t0 = Date.now();
  // 主循环：推进 + 优先选技能卡
  while (Date.now() - t0 < 180000) {
    const p = me(bot);
    if (!p) { await wait(200); continue; }

    // 记录各关 ofs
    if (p.st !== lastStage && p.im === 1) {
      lastStage = p.st;
      const ids = (p.ofs || []).map(o => o.id);
      if (p.st === 1) seenStage1ofs = ids;
      if (p.st === 2) seenStage2ofs = ids;
      if (p.st === 3) seenStage3ofs = ids;
      console.log('第', p.st, '关 ofs =', JSON.stringify(ids));
    }

    // 结算选牌
    if (p.im === 1 && p.up) {
      const sk = (p.ofs || []).find(o => o.id.startsWith('s:'));
      const we = (p.ofw || []).find(o => o.id.startsWith('w:') && (p.wp || {})[o.id.slice(2)] === undefined);
      // 优先：没集齐 6 个技能时选新技能；否则选技能升级
      const curSkills = Object.keys(p.kl || {}).length;
      let pick = null;
      if (curSkills < 6 && sk) pick = sk;                    // 获取新技能
      else if (sk) pick = sk;                                 // 升级技能
      else if (we) pick = we;                                 // 无技能卡则补充武器
      else pick = (p.ofw || []).concat(p.ofs || [])[0];       // 兜底
      if (pick) {
        bot.send({ t: 'upgrade', id: pick.id });
        if (pick.id.startsWith('s:')) {
          const sid = pick.id.slice(2);
          pickedSkills[sid] = (pickedSkills[sid] || 0) + 1;
          console.log('选技能', sid, '累计等级', pickedSkills[sid]);
        }
        await wait(150);
        continue;
      }
    }
    // 无卡则进入下一关
    if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(150); continue; }

    // 统计技能施放事件
    for (const e of bot.effects) {
      if (e.k in skillEvents) skillEvents[e.k]++;
    }
    bot.effects.length = 0;

    await wait(100);
  }

  const p = me(bot);
  console.log('=== 结果 ===');
  console.log('第1关 ofs:', JSON.stringify(seenStage1ofs));
  console.log('第2关 ofs:', JSON.stringify(seenStage2ofs));
  console.log('第3关 ofs:', JSON.stringify(seenStage3ofs));
  console.log('最终 kl:', JSON.stringify(p && p.kl));
  console.log('技能施放事件统计:', JSON.stringify(skillEvents));
  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
