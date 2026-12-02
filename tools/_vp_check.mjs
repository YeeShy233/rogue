// 叶鲸鲸自检：8787 临时服端到端冒烟（注册→登录→基地→选模式→准备→开局快照）
import WebSocket from 'ws';
const URL_ = 'ws://127.0.0.1:8787';
const BASE = 'http://127.0.0.1:8787/';
const user = 'vp_' + Math.random().toString(36).slice(2, 8);
const pass = 'test' + Math.floor(Math.random() * 1e6);
const log = (...a) => console.log(...a);
const fail = (m) => { console.error('FAIL ' + m); process.exitCode = 1; };

// 1) 静态文件
for (const f of ['', 'game.js', 'style.css', 'index.html']) {
  const r = await fetch(BASE + f);
  const t = await r.text();
  log(`GET /${f || ''} ${r.status} ${t.length}B`);
  if (f === 'game.js' && !t.includes("v0.7.0")) fail('game.js 版本不是 v0.7.0');
  if (f === '' && !t.includes('id="login"')) fail('index.html 缺 #login');
  if (f === '' && !t.includes('id="setbox"')) fail('index.html 缺 #setbox');
}

const ws = new WebSocket(URL_);
const seen = [];
let lastState = null, stateSeq = 0;
const waitState = (pred, ms = 5000) => new Promise((res, rej) => {
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (lastState && pred(lastState)) { clearInterval(iv); res(lastState); }
    else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('state timeout')); }
  }, 25);
});
const wait = (pred, ms = 4000) => new Promise((res, rej) => {
  const t0 = Date.now();
  const iv = setInterval(() => {
    const i = seen.findIndex(pred);
    if (i >= 0) { const [m] = seen.splice(i, 1); clearInterval(iv); res(m); }
    else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('timeout')); }
  }, 25);
});
const send = (o) => ws.send(JSON.stringify(o));

ws.on('message', (d) => {
  let m; try { m = JSON.parse(d); } catch { return; }
  if (m.t === 'state') { lastState = m; stateSeq++; return; }
  seen.push(m);
});

await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
log('ws open');

send({ t: 'auth', mode: 'register', user, pass });
const aok = await wait((m) => m.t === 'auth:ok' || m.t === 'auth:err');
if (aok.t !== 'auth:ok') fail('注册失败 ' + JSON.stringify(aok));
else log('auth:ok user =', aok.user, 'cores =', aok.meta && aok.meta.cores, 'session ?', !!aok.session);

send({ t: 'join', name: user, token: aok.token });
const hub1 = await wait((m) => m.t === 'hub');
log('hub:', JSON.stringify(hub1).slice(0, 160));

// 选模式（单人 = 房主）
send({ t: 'mode', mode: 'standard' });
await new Promise((r) => setTimeout(r, 250));
send({ t: 'ready', on: true });
const st = await waitState((m) => m.ph === 1, 6000);
const me = st.p[0] || {};
log('playing: ph =', st.ph, 'md =', st.md, 'hp =', me.h, '/', me.mh, 'lv =', me.lv, 'range =', me.rg, 'dmg =', me.d, 'stage =', me.st);
if (!(me.h > 0)) fail('开局没血');
if (me.st !== 1) fail('开局关卡不是 1');

// 打一小会儿，看快照和血量
await new Promise((r) => setTimeout(r, 1500));
ws.close();

const hz = await (await fetch(BASE + 'healthz')).json();
log('healthz:', JSON.stringify(hz));
const perf = await (await fetch(BASE + 'perf')).json().catch(() => null);
if (perf) log('perf:', JSON.stringify(perf));

if (process.exitCode) log('结果：有失败项'); else log('结果：全部通过');
