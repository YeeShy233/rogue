/* _t12_live.mjs - 真机 smoke（8799 副本）：开局运行 45s 自动选卡推进，检查新武器/新技能/新卡能否被抽出、服务不崩溃、快照正常 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';

async function startRound(bot) {
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 0, 8000);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
}

async function main() {
  const bot = makeBot('t12live');
  await auth(bot, 'testbot', 'pass1234');
  await join(bot);
  console.log('auth ok user=', bot.user, 'id=', bot.id);

  const seenCards = new Set();
  let newWeapon = new Set();
  let newSkill = new Set();
  let newPassive = new Set();
  let snapCount = 0;
  let lastTick = -1;
  let stalled = false;
  let maxStage = 1;
  let ang = 0;

  await startRound(bot);
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    // 绕圈移动，主动牵引并击杀怪物
    ang += 0.4;
    bot.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) });
    const p = me(bot);
    if (p) {
      if (p.st > maxStage) maxStage = p.st;
      // 收集见过的卡 id
      for (const c of [...(p.ofw || []), ...(p.ofs || []), ...(p.ofp || [])]) {
        if (c && c.id) {
          seenCards.add(c.id);
          if (c.id.startsWith('w:')) {
            const wid = c.id.slice(2);
            if (['blade', 'crossbow', 'hammer', 'fang', 'beam', 'spike'].includes(wid)) newWeapon.add(wid);
          } else if (c.id.startsWith('s:') && ['quake', 'fireball', 'blackhole', 'judge', 'slowmo', 'shockwave', 'web', 'clone', 'aegis', 'thorns', 'horn', 'beacon'].includes(c.id.slice(2))) {
            newSkill.add(c.id.slice(2));
          } else if (['u:armor', 'u:leech', 'u:cdr', 'u:greed', 't:chain', 't:melt', 't:bloom', 't:aftershock', 't:guardian', 't:wind', 's:blade', 's:crossbow', 's:hammer', 's:shield', 's:spell', 'h:allin', 'h:berserk', 'h:gambler', 'h:overload', 'h:lastword'].includes(c.id)) {
            newPassive.add(c.id);
          }
        }
      }
      // 自动选卡：优先选新武器/新技能/新被动，推进关卡
      if (p.im === 1 && p.up) {
        const all = [...(p.ofw || []), ...(p.ofs || []), ...(p.ofp || [])];
        const prefer = all.find(c => c && c.id && (c.id.startsWith('w:') || c.id.startsWith('s:') || c.id.startsWith('h:') || c.id.startsWith('t:')));
        const pick = prefer || all[0];
        if (pick && pick.id) { bot.send({ t: 'upgrade', id: pick.id }); await wait(120); continue; }
      }
      if (p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(120); continue; }
      // 快照连续性
      if (bot.lastSnap && bot.lastSnap.tick !== lastTick) { lastTick = bot.lastSnap.tick; snapCount++; }
    }
    await wait(60);
  }

  // 判断是否 stall（快照停止）
  const before = bot.lastSnap && bot.lastSnap.tick;
  await wait(1500);
  if (bot.lastSnap && bot.lastSnap.tick === before) stalled = true;

  console.log('--- 结果 ---');
  console.log('连接存活:', !bot.closed);
  console.log('快照更新数:', snapCount, '最终 tick:', lastTick);
  console.log('最高关卡:', maxStage);
  console.log('卡面 id 出现总数:', seenCards.size);
  console.log('新武器出现过:', [...newWeapon].join(',') || '（无）');
  console.log('新技能出现过:', [...newSkill].join(',') || '（无）');
  console.log('新被动卡出现过:', [...newPassive].join(',') || '（无）');
  console.log('服务 stall:', stalled ? '是' : '否');

  const ok = !bot.closed && !stalled && snapCount > 0;
  console.log(ok ? 'PASS' : 'FAIL');
  bot.ws.close();
  if (!ok) process.exitCode = 1;
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
