/* _t14_live.mjs - 真机（8799 副本，BOSS_EVERY=1 / BOSS_HP_MUL=0.2）：
   选第 5 图 → 41 关起出现「灰烬使徒」、环形火雨 / 灰烬分身实际移动、ash 落灰区伤害 */
import { makeBot, auth, join, me, waitFor, wait, autoPlay, getEffects } from './_t8_helpers.mjs';

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra !== undefined ? '  (' + extra + ')' : '')); if (!c) ok = false; };

const uniq = 't14boss';   // 已在 _t14_seed.mjs 预置（maps=5、满级强化）

async function main() {
  const bot = makeBot('t14live');
  await auth(bot, uniq, 'pass1234');
  await join(bot);
  await waitFor(() => bot.hub && bot.lastSnap && bot.lastSnap.ph === 0, 8000);

  bot.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  bot.send({ t: 'map', idx: 5 });
  await waitFor(() => bot.hub && bot.hub.mapIdx === 5, 4000);
  check('选第 5 图 mapIdx=5', bot.hub && bot.hub.mapIdx === 5);
  bot.send({ t: 'ready', on: true });
  await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
  const p0 = me(bot);
  check('开局进第 41 关', p0 && p0.st === 41, 'st=' + (p0 && p0.st));

  /* 开局即验：灰烬使徒 + ash 落灰区 */
  await waitFor(() => (bot.lastSnap.m || []).some(m => m.type === 2), 8000);
  const bossName = (() => { const b = (bot.lastSnap.m || []).find(m => m.type === 2); return b && b.nm; })();
  check('Boss 是灰烬使徒', bossName === '灰烬使徒', bossName);
  await waitFor(() => (bot.hz || []).some(h => h.t === 'ash'), 6000);
  check('hz 快照含 ash 落灰区', (bot.hz || []).some(h => h.t === 'ash'), JSON.stringify((bot.hz || []).filter(h => h.t === 'ash')));

  /* ash 伤害：进入第一个 ash 圈，观察血量下降（Boss 尚未接近，窗口期短） */
  let ashDrained = false;
  const ashH = (bot.hz || []).find(h => h.t === 'ash');
  if (ashH) {
    const t0 = Date.now();
    let lastH = null;
    while (Date.now() - t0 < 5000) {
      const p = me(bot);
      if (!p) break;
      if (lastH === null) lastH = p.h;
      const dx = ashH.x - p.x, dy = ashH.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      bot.send({ t: 'input', dx: dx / len, dy: dy / len });
      if (p.h < p.mh && p.h < lastH) { ashDrained = true; break; }
      lastH = p.h;
      await wait(120);
    }
  }
  check('ash 圈掉血（站圈内 HP 下降）', ashDrained);

  /* 自动推进：采集火雨/分身标志，尽量推进至 50 关（Boss 保持距离：过近后退、过远前进、中距横移躲弹） */
  let sawFireRain = false, sawClone = false, maxStage = p0 ? p0.st : 0;
  const t1 = Date.now();
  let ang = 0;
  while (Date.now() - t1 < 200000) {
    const p = me(bot);
    if (p) maxStage = Math.max(maxStage, p.st);
    if (maxStage >= 50) break;
    const m = bot.lastSnap && bot.lastSnap.m;
    if (m && m.some(x => x.type === 2 && x.nm === '灰烬分身')) sawClone = true;
    if (getEffects(bot, 'meteorwarn').length > 0) sawFireRain = true;
    const boss = (m || []).find(x => x.type === 2);
    const grunt = (m || []).find(x => x.type !== 2);
    const tgt = grunt || boss;
    if (p && tgt) {
      const dx = tgt.x - p.x, dy = tgt.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      if (boss && !grunt) {
        /* 仅 Boss：保持 200~340 距离游走 */
        if (d < 200) bot.send({ t: 'input', dx: -dx / d, dy: -dy / d });
        else if (d > 340) bot.send({ t: 'input', dx: dx / d, dy: dy / d });
        else { ang += 0.5; bot.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) }); }
      } else {
        bot.send({ t: 'input', dx: dx / d, dy: dy / d });
      }
    } else {
      ang += 0.4;
      bot.send({ t: 'input', dx: Math.cos(ang), dy: Math.sin(ang) });
    }
    autoPlay(bot);
    await wait(80);
  }
  check('环形火雨真的动（收到 meteorwarn 预警）', sawFireRain);
  check('灰烬分身真的召（快照出现灰烬分身）', sawClone);
  check('推进到第 50 关（或更后）', maxStage >= 50, 'maxStage=' + maxStage);

  /* 第 50 关仍为灰烬使徒（待 Boss 刷新后再验证） */
  await waitFor(() => (bot.lastSnap.m || []).some(m => m.type === 2 && m.nm === '灰烬使徒'), 8000);
  const bossNow = (bot.lastSnap.m || []).find(m => m.type === 2 && m.nm === '灰烬使徒');
  check('第 50 关 Boss 仍是灰烬使徒', !!bossNow, bossNow && bossNow.nm);

  console.log(ok ? 'PASS' : 'FAIL');
  bot.ws.close();
  if (!ok) process.exitCode = 1;
}

main().catch((e) => { console.error('ERR', e); process.exitCode = 1; });
