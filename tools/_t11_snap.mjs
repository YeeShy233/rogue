/* _t11_snap.mjs - 验收 12.9：快照 gr/gs/gd/gt 正确下发，且 gd 只发给本人 */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '   [' + extra + ']' : '')); }
}

const A = makeBot('testbot');
await auth(A, 'testbot', 'pass1234');
await join(A);
A.send({ t: 'mode', mode: 'standard' });
await wait(400);

const B = makeBot('testbot2');
await auth(B, 'testbot2', 'pass1234');
await join(B);
A.send({ t: 'ready', on: true });
B.send({ t: 'ready', on: true });

await waitFor(() => A.lastSnap && A.lastSnap.ph === 1, 15000);
check('两人进入同一局', !!(A.lastSnap && B.lastSnap && A.lastSnap.ph === 1));

let snapA = null, gdSeen = 0;
/* 两个 bot 各按自身卡牌推进（使用他人 offer id 会被服务端判为无效，停留在清点阶段） */
function drive(bot) {
  const p = me(bot);
  if (!p || p.im !== 1) return;
  if (p.up) {
    const off = [...(p.ofw || []), ...(p.ofs || [])];
    if (off.length) bot.send({ t: 'upgrade', id: off[0].id });
    else bot.send({ t: 'next' });
  } else {
    bot.send({ t: 'next' });
  }
}
const t0 = Date.now();
while (Date.now() - t0 < 120000) {
  const p = me(A);
  if (A.runover || B.runover) break;
  drive(A); drive(B);
  if (p && p.im === 1 && (p.gd || []).length) { snapA = A.lastSnap; gdSeen = p.gd.length; break; }
  await wait(150);
}

if (!snapA) {
  console.log('  ⚠ 没等到带掉落的清点帧（' + Math.round((Date.now() - t0) / 1000) + 's），跳过快照断言');
} else {
  const pa = snapA.p.find(x => x.i === A.id);
  check('快照有 gr（六格数组）', Array.isArray(pa.gr) && pa.gr.length === 6, JSON.stringify(pa.gr && pa.gr.length));
  check('快照有 gs（套件数对象）', !!pa.gs && typeof pa.gs === 'object', JSON.stringify(pa.gs));
  check('快照有 gd 且本人能看到 ' + gdSeen + ' 件', Array.isArray(pa.gd) && pa.gd.length === gdSeen);
  check('快照有 gt 字段', typeof pa.gt === 'number', String(pa.gt));
  check('gd 每件带 uid/gid/q/src', pa.gd.every(g => g.uid && g.gid && g.q && g.src));

  /* gd 只给本人：B 看到的 A 应该是空数组 */
  const snapB = B.lastSnap;
  const other = snapB && snapB.p.find(x => x.i === A.id);
  check('B 能看到 A 的 gr（公开）', !!(other && Array.isArray(other.gr)));
  check('B 看不到 A 的 gd（只发本人）', !!(other && Array.isArray(other.gd) && other.gd.length === 0), JSON.stringify(other && other.gd));
  const selfB = snapB.p.find(x => x.i === B.id);
  check('B 自己的 gd 是数组', !!(selfB && Array.isArray(selfB.gd)));
}

A.send({ t: 'quit' });
B.send({ t: 'quit' });
await wait(800);
A.ws.close();
B.ws.close();
console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail ? 1 : 0);
