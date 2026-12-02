/* _t11_soak.mjs - 验收 12.8：连续跑 3 分钟不掉线、不报错、关卡有推进 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';
const DUR = Number(process.env.SOAK_SEC || 180);

const bot = makeBot('testbot');
const okAuth = await auth(bot, 'testbot', 'pass1234');
console.log('auth=' + okAuth + ' PORT=' + PORT);
await join(bot);
bot.send({ t: 'mode', mode: 'standard' });
await wait(300);
bot.send({ t: 'ready', on: true });
await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 15000);

const t0 = Date.now();
let maxStage = 0, drops = 0, picks = 0, errs = 0, snaps = 0, runovers = 0, lastRunover = null;
while (Date.now() - t0 < DUR * 1000) {
  const p = me(bot);
  const s = bot.lastSnap;
  if (s) snaps++;
  if (bot.closed) { errs++; break; }
  if (bot.runover && bot.runover !== lastRunover) {
    lastRunover = bot.runover;
    runovers++;
    await wait(400);
    bot.send({ t: 'restart' });
    await wait(400);
    bot.send({ t: 'ready', on: true });
    await wait(600);
    continue;
  }
  if (p) {
    maxStage = Math.max(maxStage, p.st || 0);
    if (p.im === 1) {
      const gd = p.gd || [];
      if (gd.length) { drops = Math.max(drops, gd.length); bot.send({ t: 'gearpick', uid: gd[0].uid }); picks++; }
      else if (p.up) {
        const off = [...(p.ofw || []), ...(p.ofs || [])];
        if (off.length) bot.send({ t: 'upgrade', id: off[0].id });
        else bot.send({ t: 'next' });
      } else bot.send({ t: 'next' });
    }
  }
  await wait(150);
}

const p = me(bot);
const alive = !bot.closed;
console.log('运行 ' + DUR + 's | 快照 ' + snaps + ' | 最高关 ' + maxStage + ' | 掉落最多 ' + drops + ' 件 | 拿装备 ' + picks + ' 次 | 结算 ' + runovers + ' 次');
console.log('连接存活=' + alive + ' | 当前关 ' + (p ? p.st : '-') + ' | 当前血 ' + (p ? p.h : '-'));
const pass = alive && maxStage >= 3 && snaps > 100;
console.log(pass ? 'PASS' : 'FAIL');
bot.ws.close();
process.exit(pass ? 0 : 1);
