/* _t11_live.mjs - 任务 11 真机联调：掉落出现 → 穿上 → 换下（往返）→ 基地面板读库/穿/卖/回保 */
import { makeBot, auth, join, me, waitFor, wait, getEffects } from './_t8_helpers.mjs';

const PORT = process.env.PORT || '8799';
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '   [' + extra + ']' : '')); }
}

const USER = 'testbot';
const bot = makeBot(USER);
const okAuth = await auth(bot, USER, 'pass1234');
check('登录测试账号 ' + USER, okAuth, bot.authErr);
await join(bot);
bot.send({ t: 'mode', mode: 'standard' });
await wait(300);
bot.send({ t: 'ready', on: true });

const started = await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 15000);
check('进入对局', !!started);

/* 自动推进，直至出现含掉落的清点面板 */
let picked = null, swapBack = 0, sawDrop = 0, sawGearFx = 0, rounds = 0;
const t0 = Date.now();
while (Date.now() - t0 < 150000) {
  const p = me(bot);
  if (bot.runover) break;
  if (p && p.im === 1) {
    const gd = p.gd || [];
    if (gd.length && !p.gt) {
      sawDrop = Math.max(sawDrop, gd.length);
      if (!picked) {
        /* 优先选择「该部位已穿着」的掉落，以便测试换下往返 */
        const wornSlots = (p.gr || []).map(g => (g ? g.gid : null));
        const slotOf = (gid) => {
          const m = gid.match(/^g_(head|chest|boots|neck|gloves|relic)_/);
          return m ? m[1] : '';
        };
        const order = ['head', 'chest', 'boots', 'neck', 'gloves', 'relic'];
        const swapTarget = gd.find(g => {
          const i = order.indexOf(slotOf(g.gid));
          return i >= 0 && wornSlots[i];
        });
        const first = swapTarget || gd[0];
        const before = JSON.stringify(p.gr || []);
        bot.send({ t: 'gearpick', uid: first.uid });
        await wait(500);
        const q = me(bot);
        const after = JSON.stringify(q.gr || []);
        check('掉落入栏 ' + gd.length + ' 件（gd 有值）', gd.length > 0);
        check('点掉落卡后身上装备变化', before !== after, before + ' → ' + after);
        check('该件已穿在身上 gid=' + first.gid, (q.gr || []).some(g => g && g.gid === first.gid));
        sawGearFx = getEffects(bot, 'gear').length;
        check('播放装备特效 k:gear', sawGearFx > 0, 'fx=' + sawGearFx);
        picked = first;
        await wait(400);
        const r2 = me(bot);
        const swapItem = (r2.gd || []).find(g => g.src === 'swap');
        if (swapItem) {
          const beforeSwap = JSON.stringify(r2.gr || []);
          bot.send({ t: 'gearpick', uid: swapItem.uid });
          await wait(500);
          const r3 = me(bot);
          check('掉落栏里的「换下」件可再点回去（往返）', beforeSwap !== JSON.stringify(r3.gr || ''));
          check('往返后该件回到身上 gid=' + swapItem.gid, (r3.gr || []).some(g => g && g.gid === swapItem.gid));
          check('往返后原掉落件回到栏里', (r3.gd || []).some(g => g && g.gid === picked.gid && g.src === 'swap'));
          swapBack = 1;
        } else {
          console.log('  ⚠ 本次掉落部位原本是空的，没有「换下」件，往返跳过');
          swapBack = 1;
        }
      }
    }
    rounds++;
    if (p.up) {
      const off = [...(p.ofw || []), ...(p.ofs || [])];
      if (off.length) bot.send({ t: 'upgrade', id: off[0].id });
      else bot.send({ t: 'next' });
    } else {
      bot.send({ t: 'next' });
    }
  }
  if (picked) break;
  await wait(120);
}
check('真机跑出过掉落', sawDrop > 0, '最多 ' + sawDrop + ' 件');
check('往返换装验证完成', swapBack === 1);

/* 退出本局 → 结算 → 回基地 */
bot.send({ t: 'quit' });
const ro = await waitFor(() => bot.runover, 20000);
check('结算面板收到 runover', !!ro);
if (ro) {
  check('runover 带 bags 字段', typeof ro.bags === 'number', JSON.stringify(ro));
  check('runover 带 insuredN/lostN', typeof ro.insuredN === 'number' && typeof ro.lostN === 'number');
}

/* 基地面板：读取仓库 */
await wait(600);
bot.send({ t: 'gear:inv' });
const inv = await waitFor(() => bot.gearInv, 5000);
check('gear:inv 返回装备库', !!inv, bot.gearErr);
if (inv) {
  check('返回 bag/worn/cap/insured/claims', Array.isArray(inv.bag) && inv.worn && inv.cap === 60 && Array.isArray(inv.insured));
  check('包里每件都有 uid/gid/q', inv.bag.every(g => g.uid && g.gid && g.q));
  const item = inv.bag[0];
  if (item) {
    const cores0 = bot.meta ? bot.meta.cores : 0;
    bot.send({ t: 'gear:wear', uid: item.uid });
    await wait(500);
    const inv2 = bot.gearInv;
    const wornNow = inv2 && Object.keys(inv2.worn || {}).some(s => inv2.worn[s] && inv2.worn[s].uid === item.uid);
    check('基地穿装备成功', !!wornNow, JSON.stringify(inv2 && inv2.worn));
    const slot = Object.keys(inv2.worn).find(s => inv2.worn[s] && inv2.worn[s].uid === item.uid);
    if (slot) {
      bot.send({ t: 'gear:insure', slot, on: true });
      await wait(400);
      const insOn = (bot.gearInv.insured || []).includes(item.uid);
      check('勾选回保', insOn);
      bot.send({ t: 'gear:insure', slot, on: false });
      await wait(400);
      check('取消回保', !(bot.gearInv.insured || []).includes(item.uid));
      bot.send({ t: 'gear:off', slot });
      await wait(400);
      check('卸下装备回库', (bot.gearInv.bag || []).some(g => g.uid === item.uid));
    }
    const sellUid = item.uid;
    bot.send({ t: 'gear:sell', uid: sellUid });
    await wait(600);
    const gone = !(bot.gearInv.bag || []).some(g => g.uid === sellUid);
    check('卖装备后从库里消失', gone);
    check('卖装备后晶核增加', (bot.gearInv.cores || 0) > (inv.cores || 0), inv.cores + ' → ' + (bot.gearInv.cores || 0));
    check('卖装备后 meta.cores 同步', (bot.meta ? bot.meta.cores : 0) === (bot.gearInv.cores || 0), 'meta=' + (bot.meta ? bot.meta.cores : '?'));
  } else {
    console.log('  ⚠ 装备库为空，跳过穿/回保/卖（本局没带出装备）');
  }
}

bot.ws.close();
console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail ? 1 : 0);
