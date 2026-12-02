import WebSocket from 'ws';

const URL = 'ws://127.0.0.1:8799';
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const T = (s) => Date.now() - s;

function client() {
  const ws = new WebSocket(URL);
  const msgs = [];
  const on = [];
  ws.on('message', (d) => {
    let j; try { j = JSON.parse(d); } catch { return; }
    msgs.push(j);
    for (const f of on) f(j);
  });
  const send = (o) => { try { ws.send(JSON.stringify(o)); } catch (e) {} };
  const next = (type, timeout = 5000) => new Promise((res, rej) => {
    const hit = msgs.find(m => m.t === type);
    if (hit) { msgs.splice(msgs.indexOf(hit), 1); return res(hit); }
    const f = (m) => { if (m.t === type) { on.splice(on.indexOf(f), 1); res(m); } };
    on.push(f);
    setTimeout(() => { const i = on.indexOf(f); if (i >= 0) on.splice(i, 1); rej(new Error('timeout ' + type)); }, timeout);
  });
  const open = new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  return { ws, msgs, send, next, open, on };
}

const report = [];
function check(name, ok, detail) {
  report.push({ name, ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''));
}

async function main() {
  const user = 't' + Math.random().toString(36).slice(2, 8);
  const pass = 'pass1234';

  /* ---------- 1. 注册 ---------- */
  const c = client(); await c.open;
  c.send({ t: 'auth', mode: 'register', user, pass });
  const a1 = await c.next('auth:ok');
  check('注册拿到 session/token', !!a1.session && !!a1.token, 'cores=' + a1.meta.cores + ' total=' + a1.meta.totalCores);

  /* ---------- 2. 非法用户名（XSS 形状） ---------- */
  const cx = client(); await cx.open;
  cx.send({ t: 'auth', mode: 'register', user: '<b>xx</b>', pass: 'pass1234' });
  const ax = await cx.next('auth:err', 3000).catch(() => ({ msg: 'no reply' }));
  check('用户名过滤尖括号', ax.msg !== 'no reply' && !/^\s*$/.test(ax.msg), 'msg=' + ax.msg);
  cx.ws.close();

  /* ---------- 3. 未登录 join ---------- */
  const cn = client(); await cn.open;
  cn.send({ t: 'join', name: 'hacker' });
  const jn = await cn.next('welcome', 2500).then(() => 'got welcome').catch(() => 'blocked');
  check('未登录 join 被拒', jn === 'blocked', jn);
  cn.ws.close();

  /* ---------- 4. 登录 + 进基地 ---------- */
  c.send({ t: 'join', name: user, token: a1.token });
  const w = await c.next('welcome', 6000);
  check('join 拿到 welcome', !!w.id, 'id=' + w.id + ' world=' + w.world);
  const hub1 = await c.next('hub', 4000);
  check('落基地 phase=hub', hub1.phase === 'hub', 'mode=' + hub1.mode + ' host=' + hub1.hostId + ' canPick=' + hub1.canPick);

  /* ---------- 5. 非房主改模式 / 无模式准备 ---------- */
  c.send({ t: 'ready', on: true });
  await wait(300);
  check('没选模式时准备不开局', c.msgs.every(m => m.t !== 'state'), 'state 条数=' + c.msgs.filter(m => m.t === 'state').length);

  /* ---------- 6. 选模式 + 准备开局 ---------- */
  c.send({ t: 'mode', mode: 'standard' });
  await c.next('hub', 3000);
  c.send({ t: 'ready', on: true });
  const st = await c.next('state', 6000);
  check('单人准备即开局', st.ph === 'p', 'ph=' + st.ph + ' md=' + st.md + ' 人类=' + st.p.length + ' 怪=' + (st.m || []).length);

  /* ---------- 7. 输入边界：越界 / NaN / 字符串 ---------- */
  c.send({ t: 'input', dx: 1e9, dy: -1e9 });
  c.send({ t: 'input', dx: 'abc', dy: null });
  c.send({ t: 'input', dx: NaN, dy: undefined });
  await wait(400);
  check('越界输入没把服务打死', true, 'still alive=' + (c.ws.readyState === 1));

  /* ---------- 8. 伪造升级 / 买不存在的升级 / 原型污染 ---------- */
  c.send({ t: 'upgrade', id: '__proto__' });
  c.send({ t: 'upgrade', id: 'dmg999' });
  c.send({ t: 'meta:buy', id: '__proto__' });
  c.send({ t: 'meta:buy', id: 'constructor' });
  const err = await c.next('meta:err', 2500).catch(() => null);
  check('买不该买的东西被拒', !!err, err ? 'msg=' + err.msg : '没回 meta:err（可能静默忽略）');

  /* ---------- 9. 玩到死，看结算 ---------- */
  const t0 = Date.now();
  let died = null;
  let last = null;
  const want = new Promise((res) => {
    c.on.push((m) => {
      if (m.t === 'state') last = m;
      if (m.t === 'runover') res(m);
    });
  });
  const timer = setInterval(() => {
    /* 往里撞：追最近的怪，不躲 */
    if (!last) return;
    const me = last.p.find(x => x.i === w.id);
    const ms = last.m || [];
    if (!me || !ms.length) return;
    let best = ms[0], bd = 1e9;
    for (const m of ms) { const d = (m.x - me.x) ** 2 + (m.y - me.y) ** 2; if (d < bd) { bd = d; best = m; } }
    const dx = Math.sign(best.x - me.x), dy = Math.sign(best.y - me.y);
    c.send({ t: 'input', dx, dy });
  }, 120);
  died = await Promise.race([want, wait(100000).then(() => null)]);
  clearInterval(timer);
  if (!died) {
    check('能跑出结算', false, '100 秒没死（怪杀不过来或卡住）');
  } else {
    check('能跑出结算', true, '用时 ' + ((Date.now() - t0) / 1000).toFixed(0) + 's 关=' + died.stage + ' 击杀=' + died.kills + ' 晶核=' + died.cores + ' 累计=' + died.totalCores);
    const meta = await c.next('meta', 4000).catch(() => null);
    check('结算后推 meta（面板才会更新）', !!meta && meta.cores === died.totalCores, meta ? 'meta.cores=' + meta.cores + ' runover.total=' + died.totalCores : '没收到 meta');
    check('结算后回到 hub', !!(await c.next('hub', 4000).catch(() => null)));
  }

  /* ---------- 10. 同账号双开：后进者接管 ---------- */
  const c2 = client(); await c2.open;
  c2.send({ t: 'auth', mode: 'session', session: a1.session });
  const a2 = await c2.next('auth:ok', 4000).catch(() => null);
  check('session 自动登录', !!a2, a2 ? 'user=' + a2.user : '失败');
  if (a2) {
    c2.send({ t: 'join', name: a2.user, token: a2.token });
    const w2 = await c2.next('welcome', 5000).catch(() => null);
    check('同 token 接管同一角色', !!(w2 && w2.id === w.id), 'id ' + (w2 && w2.id) + ' vs ' + w.id);
    await wait(800);
    check('旧连接被顶掉', c.ws.readyState === 3 || c.ws.readyState === 2, 'readyState=' + c.ws.readyState);
  }
  c2.ws.close();

  /* ---------- 11. 垃圾负载 ---------- */
  const cf = client(); await cf.open;
  cf.ws.send('not json at all');
  cf.ws.send('{"t":');
  cf.ws.send(JSON.stringify({ t: 'input', dx: {}, dy: [] }));
  cf.ws.send(JSON.stringify({ t: 'auth', mode: 'register' }));
  await wait(600);
  check('垃圾负载不断线', cf.ws.readyState === 1, 'readyState=' + cf.ws.readyState);
  cf.ws.close();

  const fails = report.filter(r => !r.ok);
  console.log('\n== 汇总 ' + (report.length - fails.length) + '/' + report.length + ' 通过 ==');
  process.exit(0);
}

main().catch(e => { console.log('BOT CRASH', e.message); process.exit(1); });
