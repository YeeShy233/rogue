/* _t15_gear_live.mjs - 真机（8799 副本）：装备词条/洗练/合成/强化
   穿脱不受影响、洗练改词条扣晶核、合成三合一、强化升 lv 扣晶核 */
import { makeBot, auth, join, waitFor, wait } from './_t8_helpers.mjs';

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra !== undefined ? '  (' + extra + ')' : '')); if (!c) ok = false; };

const uniq = 't15gear';   // _t15_seed.mjs 预置

async function main() {
  const bot = makeBot('t15live');
  await auth(bot, uniq, 'pass1234');
  await join(bot);
  await waitFor(() => bot.hub && bot.lastSnap && bot.lastSnap.ph === 0, 8000);

  bot.send({ t: 'gear:inv' });
  await waitFor(() => bot.gearInv, 4000);
  check('装备库 5 件', (bot.gearInv.bag || []).length === 5, (bot.gearInv.bag || []).length);

  /* 穿脱不受影响 */
  bot.send({ t: 'gear:wear', uid: 'g5' });
  await wait(350);
  check('穿上 g5 到胸甲', bot.gearInv.worn.chest && bot.gearInv.worn.chest.uid === 'g5', bot.gearInv.worn.chest && bot.gearInv.worn.chest.uid);
  check('背包剩 4 件', bot.gearInv.bag.length === 4, bot.gearInv.bag.length);
  bot.send({ t: 'gear:off', slot: 'chest' });
  await wait(350);
  check('脱下后胸甲空', !bot.gearInv.worn.chest);
  check('背包回 5 件', bot.gearInv.bag.length === 5, bot.gearInv.bag.length);

  /* 洗练 g4（蓝装 1 词条，价格 30×0.5=15） */
  const coresBefore = bot.gearInv.cores;
  const g4Before = bot.gearInv.bag.find(g => g.uid === 'g4');
  check('g4 洗练前无词条', g4Before && (!g4Before.affix || g4Before.affix.length === 0));
  bot.send({ t: 'gear:reroll', uid: 'g4' });
  await wait(350);
  const g4After = bot.gearInv.bag.find(g => g.uid === 'g4');
  check('洗练后 g4 有 1 词条', g4After && g4After.affix && g4After.affix.length === 1, JSON.stringify(g4After && g4After.affix));
  check('洗练后 rr=1', g4After && g4After.rr === 1, g4After && g4After.rr);
  check('洗练扣 15 晶核', bot.gearInv.cores === coresBefore - 15, 'cores ' + coresBefore + ' -> ' + bot.gearInv.cores);

  /* 合成 g1,g2,g3（3 绿手套 → 1 蓝手套），产出 uid 为 g6（gearSeq 5→6） */
  const bagLenBeforeFuse = bot.gearInv.bag.length;
  bot.send({ t: 'gear:fuse', uids: ['g1', 'g2', 'g3'] });
  await wait(350);
  check('合成后少 2 件', bot.gearInv.bag.length === bagLenBeforeFuse - 2, bot.gearInv.bag.length + ' -> ' + bagLenBeforeFuse);
  const fused = bot.gearInv.bag.find(g => !['g1', 'g2', 'g3', 'g4', 'g5'].includes(g.uid));
  check('产出新件（uid 不在旧 5 件里）', !!fused, fused && fused.uid);
  check('产出蓝色', fused && fused.q === 'blue', fused && fused.q);

  /* 强化 g5（紫胸甲 hp20） */
  const g5 = bot.gearInv.bag.find(g => g.uid === 'g5');
  check('g5 强化前 lv=0', g5 && g5.lv === 0);
  const coresBeforeUp = bot.gearInv.cores;
  bot.send({ t: 'gear:up', uid: 'g5' });
  await wait(350);
  const g5After = bot.gearInv.bag.find(g => g.uid === 'g5');
  check('强化后 lv=1', g5After && g5After.lv === 1, g5After && g5After.lv);
  check('强化扣 10 晶核', bot.gearInv.cores === coresBeforeUp - 10, coresBeforeUp + ' -> ' + bot.gearInv.cores);
  check('强化后名字带 +1', g5After && g5After.name === '熔壳 +1', g5After && g5After.name);

  /* 强化后穿上，词条/等级通过穿脱保留 */
  bot.send({ t: 'gear:wear', uid: 'g5' });
  await wait(350);
  check('穿上强化件后 worn.chest.lv=1', bot.gearInv.worn.chest && bot.gearInv.worn.chest.lv === 1, bot.gearInv.worn.chest && bot.gearInv.worn.chest.lv);

  console.log(ok ? 'PASS' : 'FAIL');
  bot.ws.close();
  if (!ok) process.exitCode = 1;
}

main().catch((e) => { console.error('ERR', e); process.exitCode = 1; });
