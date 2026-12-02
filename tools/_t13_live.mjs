/* _t13_live.mjs - 真机（8799 副本）：挑战词条
   房主发送 ch → 快照/hub 一致、非房主发送被忽略、开局后怪物数量增加、结算带 score */
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra ? '  ' + extra : '')); if (!c) ok = false; };

const uniq = 't13h' + Date.now().toString(36);

async function main() {
  const host = makeBot(uniq);
  await auth(host, uniq, 'pass1234');
  await join(host);
  await waitFor(() => host.hub && host.lastSnap && host.lastSnap.ph === 0, 8000);

  /* 1. 房主发送 ch，hub 与快照一致 */
  host.send({ t: 'ch', list: ['swarm', 'tank'] });
  await waitFor(() => host.hub && JSON.stringify(host.hub.ch) === JSON.stringify(['swarm', 'tank']), 4000);
  check('房主发 ch → hub.ch = [swarm,tank]', host.hub && JSON.stringify(host.hub.ch) === JSON.stringify(['swarm', 'tank']), JSON.stringify(host.hub && host.hub.ch));
  await waitFor(() => host.lastSnap && JSON.stringify(host.lastSnap.ch) === JSON.stringify(['swarm', 'tank']), 4000);
  check('快照 ch = [swarm,tank]', host.lastSnap && JSON.stringify(host.lastSnap.ch) === JSON.stringify(['swarm', 'tank']), JSON.stringify(host.lastSnap && host.lastSnap.ch));

  /* 2. 超过 3 个被截断 */
  host.send({ t: 'ch', list: ['swarm', 'tank', 'greed', 'elite', 'frenzy'] });
  await waitFor(() => host.hub && (host.hub.ch || []).length === 3, 4000);
  check('超过 3 个截断为 3', (host.hub && host.hub.ch || []).length === 3, JSON.stringify(host.hub && host.hub.ch));

  /* 3. rush 与狂潮互斥：切狂潮后发 rush 被回落 */
  host.send({ t: 'mode', mode: 'horde' });
  await wait(200);
  host.send({ t: 'ch', list: ['rush', 'swarm'] });
  await waitFor(() => host.hub && host.hub.mode === 'horde' && JSON.stringify(host.hub.ch) === JSON.stringify(['swarm']), 4000);
  check('狂潮下 rush 回落、只留 swarm', host.hub && host.hub.mode === 'horde' && JSON.stringify(host.hub.ch) === JSON.stringify(['swarm']), JSON.stringify(host.hub && host.hub.ch));
  /* 切回主线，重新选择 swarm+tank */
  host.send({ t: 'mode', mode: 'standard' });
  await wait(200);
  host.send({ t: 'ch', list: ['swarm', 'tank'] });
  await waitFor(() => host.hub && JSON.stringify(host.hub.ch) === JSON.stringify(['swarm', 'tank']), 4000);

  /* 4. 非房主发 ch 被忽略 */
  const guest = makeBot(uniq + 'g');
  await auth(guest, uniq + 'g', 'pass1234');
  await join(guest);
  await waitFor(() => guest.hub, 4000);
  check('非房主读到房主词条', guest.hub && JSON.stringify(guest.hub.ch) === JSON.stringify(['swarm', 'tank']), JSON.stringify(guest.hub && guest.hub.ch));
  guest.send({ t: 'ch', list: ['fragile'] });
  await wait(600);
  check('非房主发 ch 被忽略（guest.hub.ch 不变）', guest.hub && JSON.stringify(guest.hub.ch) === JSON.stringify(['swarm', 'tank']), JSON.stringify(guest.hub && guest.hub.ch));
  check('房主词条未被非房主改', host.hub && JSON.stringify(host.hub.ch) === JSON.stringify(['swarm', 'tank']));
  const guestId = guest.id;
  guest.ws.close();
  /* 等待服务端将 guest 移出 players（否则 guest 的 ready=false 会阻塞 maybeStart） */
  await waitFor(() => host.lastSnap && (host.lastSnap.p || []).every(x => x.i !== guestId), 8000);

  /* 5. 开局：swarm 使第 1 关 stageNeed 由 10 变为 14 */
  host.send({ t: 'ready', on: true });
  await waitFor(() => host.lastSnap && host.lastSnap.ph === 1, 10000);
  const p0 = me(host);
  check('开局后 skn = 14（swarm 生效）', p0 && p0.skn === 14, 'skn=' + (p0 && p0.skn));
  /* 等待怪物刷出：swarm 下额度 14，怪物数应超过无词条基线的 10 */
  await waitFor(() => host.lastSnap && (host.lastSnap.m || []).length >= 11, 15000);
  check('怪数量明显变多（>=11）', host.lastSnap && (host.lastSnap.m || []).length >= 11, 'm=' + ((host.lastSnap && host.lastSnap.m) || []).length);

  /* 6. 结算带 score：房主 quit 结束本局 */
  host.send({ t: 'quit' });
  await waitFor(() => host.runover, 10000);
  const ro = host.runover;
  check('结算带 score 数字', ro && typeof ro.score === 'number' && ro.score >= 0, 'score=' + (ro && ro.score));
  check('结算带 mods 词条列表', ro && Array.isArray(ro.mods) && JSON.stringify(ro.mods) === JSON.stringify(['swarm', 'tank']), JSON.stringify(ro && ro.mods));
  /* 回基地后 hub 带 best，且 standard 最高分 == 本局 score */
  await waitFor(() => host.hub && host.hub.best, 4000);
  check('hub 带 best.standard 且 >= score', host.hub && host.hub.best && (host.hub.best.standard || 0) >= (ro && ro.score || 0), JSON.stringify(host.hub && host.hub.best));

  console.log(ok ? 'PASS' : 'FAIL');
  host.ws.close();
  if (!ok) process.exitCode = 1;
}

main().catch((e) => { console.error('ERR', e); process.exitCode = 1; });
