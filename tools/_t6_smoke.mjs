import WS from 'ws';

const PORT = process.env.PORT || '8799';
const URL = 'ws://127.0.0.1:' + PORT;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function client(name) {
  const ws = new WS(URL);
  const log = [];
  const state = { user: '', session: '', token: '', id: 0, meta: null, hub: null, lastSnap: null, runover: null, authErr: null, msgLog: [] };
  ws.on('open', () => {});
  ws.on('message', (d) => {
    let m; try { m = JSON.parse(d); } catch { return; }
    state.msgLog.push(m.t);
    if (m.t === 'auth:ok') { state.user = m.user; state.session = m.session; state.token = m.token; state.meta = m.meta; }
    else if (m.t === 'auth:err') { state.authErr = m.msg; }
    else if (m.t === 'welcome') { state.id = m.id; }
    else if (m.t === 'meta') { state.meta = m; }
    else if (m.t === 'hub') { state.hub = m; }
    else if (m.t === 'runover') { state.runover = m; }
    else if (m.t === 'state') { state.lastSnap = m; }
  });
  const send = (o) => { try { ws.send(JSON.stringify(o)); } catch (e) {} };
  return { ws, state, send };
}

// 1. 注册
const a = client('A');
await wait(300);
a.send({ t: 'auth', mode: 'register', user: '测试号A', pass: '1234' });
await wait(300);
console.log('1 register ->', a.state.user, 'session?', !!a.state.session, 'err=', a.state.authErr);

// 2. join
a.send({ t: 'join', name: a.state.user, token: a.state.token || 'tk-A' });
await wait(300);
console.log('2 join -> id=', a.state.id, 'meta=', JSON.stringify(a.state.meta));

// 3. 应收到 hub (phase=hub)
console.log('3 hub ->', JSON.stringify(a.state.hub));

// 4. 单人：选模式 standard
a.send({ t: 'mode', mode: 'standard' });
await wait(200);
console.log('4 after mode ->', JSON.stringify(a.state.hub));

// 5. 准备
a.send({ t: 'ready', on: true });
await wait(400);
console.log('5 after ready -> phase=', a.state.hub && a.state.hub.phase, 'snap.ph=', a.state.lastSnap && a.state.lastSnap.ph, 'snap.md=', a.state.lastSnap && a.state.lastSnap.md);

// 6. 观察数秒，确认是否刷怪（inGame 玩家）
for (let i = 0; i < 4; i++) {
  await wait(1000);
  const s = a.state.lastSnap;
  if (s) console.log(`  t+${i + 1}s ph=${s.ph} players=${(s.p || []).length} monsters=${(s.m || []).length} p0.ig=${s.p && s.p[0] && s.p[0].ig} alive=${s.p && s.p[0] && s.p[0].a}`);
}

a.ws.close();
await wait(200);
process.exit(0);
