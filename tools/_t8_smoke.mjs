import { makeBot, auth, join, me, waitFor, wait, autoPlay } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';
const user = 't8smoke' + Date.now().toString(36).slice(-6);

async function main() {
  const bot = makeBot(user);
  const ok = await auth(bot, user, 'pass1234');
  console.log('auth:', ok, 'user=', bot.user);
  await join(bot);
  console.log('joined id=', bot.id);

  // 选模式（主线）并准备开局
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(300);
  bot.send({ t: 'ready', on: true });
  await wait(300);

  // 等进入 playing
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
  console.log('进入局内');

  // 检查快照字段
  let p = me(bot);
  console.log('快照字段检查（自己）:');
  console.log('  ofw:', Array.isArray(p.ofw), 'ofs:', Array.isArray(p.ofs), 'kl:', JSON.stringify(p.kl), 'kc:', JSON.stringify(p.kc), 'wp:', JSON.stringify(p.wp));

  // 等待一关结束（fast 服 stageNeedFor=3，但这里用 8799 标准副本，额度 10）
  // 主动挂机自动攻击，等 clearT 结算
  await waitFor(() => {
    const pp = me(bot);
    return pp && pp.im === 1;
  }, 60000, 300);
  p = me(bot);
  console.log('结算面板: up=', p.up, 'pending=', p.pd, 'ofw=', JSON.stringify((p.ofw || []).map(o => o.id)), 'ofs=', JSON.stringify((p.ofs || []).map(o => o.id)));

  // 选第一张武器卡（如果有）
  if (p.up && p.ofw && p.ofw.length) {
    const c = p.ofw[0];
    bot.send({ t: 'upgrade', id: c.id });
    await wait(400);
    const p2 = me(bot);
    console.log('选了', c.id, '-> wp=', JSON.stringify(p2.wp));
  }

  // 观察是否有怪物血量下降（hit 事件）
  const hits = bot.effects.filter(e => e.k === 'hit');
  console.log('hit 事件数:', hits.length, '样本 dmg:', hits.slice(0, 3).map(e => e.dmg));

  bot.ws.close();
  console.log('DONE');
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
