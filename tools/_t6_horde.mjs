import { makeBot, auth, join, wait, me, autoPlay } from './_t6_helpers.mjs';

const tag = Date.now().toString(36).slice(-6);
const a = makeBot('A');
await wait(200);
await auth(a, '狂潮' + tag, '1234');
await join(a, 'tk' + tag);
a.send({ t: 'mode', mode: 'horde' });
await wait(200);
a.send({ t: 'ready', on: true });
await wait(300);
console.log('started ph =', a.lastSnap && a.lastSnap.ph, 'md =', a.lastSnap && a.lastSnap.md);

let gruntHpStage1 = null;
let bossAt5 = null;
let bossAt10 = null;
let sawBossStage5 = false;

for (let i = 0; i < 900; i++) {
  const s = a.lastSnap;
  const p = me(a);
  if (s && p) {
    if (p.st === 1 && gruntHpStage1 === null) {
      const g = (s.m || []).find(m => m.type === 0);
      if (g) gruntHpStage1 = g.mh;
    }
    if (p.st === 5) {
      const b = (s.m || []).find(m => m.type === 2);
      if (b) { sawBossStage5 = true; if (!bossAt5) bossAt5 = 'boss mh=' + b.mh + ' nm=' + b.nm; }
      else if (!sawBossStage5 && !bossAt5) bossAt5 = '尚无boss(可能未刷出)';
    }
    if (p.st === 10) {
      const b = (s.m || []).find(m => m.type === 2);
      if (b) { if (!bossAt10) bossAt10 = 'boss nm=' + b.nm; }
      else if (!bossAt10) bossAt10 = '尚无boss';
    }
  }
  autoPlay(a);
  if (a.runover) { console.log('runover =', JSON.stringify(a.runover)); break; }
  await wait(120);
  if (p && p.st >= 11) break;   // 到达第 10 关后基本足够
}
console.log('=== 结果 ===');
console.log('horde 第1关 grunt mh =', gruntHpStage1, '(标准=32，×0.85 应≈27)');
console.log('第5关 boss =', sawBossStage5 ? bossAt5 : bossAt5, '(horde 每5关 Boss，应为 boss)');
console.log('第10关 boss =', bossAt10);
const p = me(a);
console.log('最终 stage =', p && p.st, 'alive =', p && p.a, 'bossKills =', p && p.bk);
a.ws.close();
await wait(200);
process.exit(0);
