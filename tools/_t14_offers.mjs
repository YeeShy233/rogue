/* _t14_offers.mjs - 真机 smoke（8799 副本）：三组并列（武器 3 / 技能 3 / 被动 3 共 9 张）、
   被动组 id 全是被动卡、三组之间不重复、快照带暴击伤害 cm、选一张后 pending 递减 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PASSIVE_PREFIX = ['u:', 't:', 'h:', 's:blade', 's:crossbow', 's:hammer', 's:shield', 's:spell'];
const isPassive = (id) => PASSIVE_PREFIX.some(p => id === p || id.startsWith(p));

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra ? '  ' + extra : '')); if (!c) ok = false; };

async function main() {
  const bot = makeBot('t14offers');
  await auth(bot, 'testbot', 'pass1234');
  await join(bot);

  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 0, 8000);
  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'ready', on: true });
  await wait(200);
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);

  let shot = null;
  let ang = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 55000) {
    ang += 0.5;
    bot.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) });
    const p = me(bot);
    if (p && p.up && p.ofp && p.ofp.length) {
      /* 技能组第 3 关才解锁：等到第 3 关以后的三选一再验三组 */
      if ((p.st || 1) >= 3) { shot = p; break; }
      const pick = (p.ofw || [])[0] || (p.ofp || [])[0];
      if (pick && pick.id) bot.send({ t: 'upgrade', id: pick.id });
      await wait(150);
      continue;
    }
    if (p && p.im === 1 && !p.up) { bot.send({ t: 'next' }); await wait(150); continue; }
    await wait(80);
  }
  if (!shot) { check('抓到一次三选一', false); console.log('FAIL'); bot.ws.close(); process.exitCode = 1; return; }

  const w = shot.ofw || [], s = shot.ofs || [], g = shot.ofp || [];
  check('武器组 3 张', w.length === 3, 'got ' + w.length);
  check('技能组 3 张', s.length === 3, 'got ' + s.length);
  check('被动组 3 张', g.length === 3, 'got ' + g.length);
  const all = [...w, ...s, ...g].map(c => c.id);
  check('9 张 id 互不重复', new Set(all).size === all.length);
  check('被动组全是被动卡', g.every(c => isPassive(c.id)), g.map(c => c.id).join(','));
  check('被动组没有武器/进化卡', !g.some(c => c.id.startsWith('w:') || c.id.startsWith('e:')));
  check('武器组不含被动卡', !w.some(c => isPassive(c.id)), w.map(c => c.id).join(','));
  check('技能组不含被动卡', !s.some(c => isPassive(c.id)), s.map(c => c.id).join(','));
  check('快照带暴击伤害 cm', typeof shot.cm === 'number' && shot.cm >= 2, 'cm=' + shot.cm);

  /* 选一张，pending 应该减 1 */
  const before = shot.pd;
  bot.send({ t: 'upgrade', id: g[0].id });
  await wait(700);
  const p2 = me(bot);
  check('选被动组一张后生效', !p2 || (p2.pd < before) || !p2.up, 'pd ' + before + ' -> ' + (p2 && p2.pd));
  check('快照带减伤系数 dm', p2 && typeof p2.dm === 'number', 'dm=' + (p2 && p2.dm));
  check('快照带冷却系数 cd', p2 && typeof p2.cd === 'number', 'cd=' + (p2 && p2.cd));
  const snapNow = bot.lastSnap || {};
  check('快照带地面圈 pd 数组', Array.isArray(snapNow.pd), 'pd len=' + ((snapNow.pd || []).length));

  console.log(ok ? 'PASS' : 'FAIL');
  bot.ws.close();
  if (!ok) process.exitCode = 1;
}

main().catch(e => { console.error('ERR', e); process.exit(1); });
