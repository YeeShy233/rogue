/* _t10_live.mjs - 真机（8801 专用加速副本）：将一把新武器升至 Lv5 再选进化卡，
   断言快照 ev 含该武器的 1，且全程未出现 B 分支卡 e:<wid>:b
   运行方式：node tools\_mk_t10.mjs → PORT=8801 DATA_DIR=tools/data node tools\_t10_server.mjs（后台）
        再 PORT=8801 node tools\_t10_live.mjs（helpers 在 import 时读 PORT） */
import { makeBot, auth, join, me, waitFor, wait, PORT } from './_t8_helpers.mjs';

const NEW6 = ['ice', 'boom', 'orbit', 'mine', 'blood', 'turret'];

async function startRound(bot) {
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 0, 8000);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
}

async function main() {
  const bot = makeBot('t10live');
  await auth(bot, 'testbot', 'pass1234');
  await join(bot);
  console.log('auth ok user=', bot.user, 'id=', bot.id, 'port=', PORT);

  let target = '';
  let evoPicked = false;
  let sawB = '';
  let maxStage = 1;
  let ang = 0;
  let evAtEnd = null;

  await startRound(bot);
  const t0 = Date.now();
  let drift = 0;
  while (Date.now() - t0 < 300000 && !evoPicked) {
    /* 躲避：朝最近怪物的反方向移动，存活越久升级越快 */
    const snap = bot.lastSnap;
    /* 中途死亡会被移回基地：重新 ready 再开一局，否则将一直等待 */
    if (snap && snap.ph === 0) {
      target = '';
      bot.send({ t: 'mode', mode: 'standard' });
      await wait(120);
      bot.send({ t: 'ready', on: true });
      await wait(600);
      continue;
    }
    let dx = Math.cos(drift), dy = Math.sin(drift);
    const pp = me(bot);
    if (snap && pp && snap.m) {
      let best = null, bd = 1e9;
      for (const m of snap.m) {
        const dd = (m.x - pp.x) * (m.x - pp.x) + (m.y - pp.y) * (m.y - pp.y);
        if (dd < bd) { bd = dd; best = m; }
      }
      if (best && bd < 420 * 420) {
        const l = Math.hypot(pp.x - best.x, pp.y - best.y) || 1;
        dx = (pp.x - best.x) / l; dy = (pp.y - best.y) / l;
        drift = Math.atan2(dy, dx);
      }
    }
    bot.send({ t: 'input', dx, dy });
    const p = me(bot);
    if (!p) { await wait(60); continue; }
    if (p.st > maxStage) maxStage = p.st;
    const w = p.wp || {};
    /* 每次重开重新计算目标：持有等级最高的新武器（均已丢失则等待新卡） */
    if (Object.keys(w).length === 0) target = '';
    if (!target) {
      let bestLv = 0;
      for (const id of NEW6) if ((w[id] || 0) > bestLv) { bestLv = w[id]; target = id; }
    }
    const offers = p.ofw || [];
    for (const c of offers) {
      if (c.id && c.id.endsWith(':b') && NEW6.includes(c.id.slice(2).replace(':b', ''))) sawB = c.id;
    }
    if (p.im === 1 && p.up) {
      const evoCard = target ? offers.find(c => c.id === 'e:' + target) : null;
      const upCard = target && (w[target] || 0) < 5 ? offers.find(c => c.id === 'w:' + target) : null;
      const newCard = offers.find(c => {
        const id = String(c.id || '');
        if (!id.startsWith('w:')) return false;
        const wid = id.slice(2);
        return NEW6.includes(wid) && (w[wid] || 0) === 0 && !target;
      });
      const pick = evoCard || upCard || newCard;
      if (pick) {
        bot.send({ t: 'upgrade', id: pick.id });
        if (pick.id.startsWith('e:')) evoPicked = true;
        await wait(150);
        continue;
      }
      if (p.rr > 0) { bot.send({ t: 'reroll' }); await wait(150); continue; }
      /* 未刷出目标时选择技能/被动，避免武器槽被其他武器占满 */
      const other = (p.ofs || []).find(c => c.id) || (p.ofp || []).find(c => c.id) || offers[0];
      if (other && other.id) { bot.send({ t: 'upgrade', id: other.id }); await wait(150); continue; }
    }
    if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(120); continue; }
    await wait(60);
  }

  await wait(600);
  const p = me(bot);
  evAtEnd = p ? (p.ev || null) : null;
  const evVal = evAtEnd && target ? evAtEnd[target] : undefined;

  console.log('--- 结果 ---');
  console.log('目标武器:', target || '（没拿到新武器）');
  console.log('最高关卡:', maxStage);
  console.log('吃完进化卡:', evoPicked);
  console.log('快照 ev =', JSON.stringify(evAtEnd));
  console.log('目标武器 ev 值:', evVal, '(期望 1)');
  console.log('见过的 B 分支卡:', sawB || '（无）');
  console.log('连接存活:', !bot.closed);

  const ok = !bot.closed && evoPicked && evVal === 1 && !sawB;
  console.log(ok ? 'PASS' : 'FAIL');
  bot.ws.close();
  if (!ok) process.exitCode = 1;
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
