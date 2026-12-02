const URL = 'ws://127.0.0.1:8799';
let pass = 0, fail = 0;
const log = (ok, name, extra = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client() {
  const ws = new WebSocket(URL); const msgs = [];
  ws.onmessage = (e) => { try { msgs.push(JSON.parse(e.data)); } catch (x) {} };
  const ready = new Promise(r => ws.onopen = r);
  return { ws, msgs, ready,
    send: (o) => ws.send(JSON.stringify(o)),
    async next(t, ms = 3000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const i = msgs.findIndex(m => m.t === t);
        if (i >= 0) return msgs.splice(i, 1)[0];
        await sleep(30);
      }
      return null;
    },
    clear() { msgs.length = 0; },
  };
}
const rnd = () => Math.random().toString(36).slice(2, 8);

(async () => {
  /* 1 注册 + token 必发 */
  const c1 = client(); await c1.ready;
  const u1 = 'pe' + rnd();
  c1.send({ t: 'auth', mode: 'register', user: u1, pass: '1234' });
  const a1 = await c1.next('auth:ok');
  log(!!a1 && !!a1.session, '注册拿到 session', a1 && a1.session ? '' : '无');
  log(!!a1 && !a1.token, '注册时还没 token（进来 join 才发）', a1 ? 'token=' + JSON.stringify(a1.token) : '');
  c1.clear();
  c1.send({ t: 'join', name: '假名', token: '' });
  const w1 = await c1.next('welcome');
  log(!!w1 && typeof w1.token === 'string' && w1.token.length > 10, 'join 后服务端发 token', w1 ? w1.token.slice(0, 8) + '…' : '没回');
  const token1 = w1 && w1.token;

  /* 2 名字只能用账号名 */
  await sleep(300);
  const st = await c1.next('state');
  const me = st && st.p.find(p => p.i === w1.id);
  log(!!me && me.n === u1, '角色名=账号名（客户端改名无效）', me ? me.n : '没找到');

  /* 3 同 token 接管：新连接拿同一 token */
  const c2 = client(); await c2.ready;
  const u2 = 'pe' + rnd();
  c2.send({ t: 'auth', mode: 'register', user: u2, pass: '1234' });
  await c2.next('auth:ok');
  c2.clear();
  c2.send({ t: 'join', token: token1 });
  const w2 = await c2.next('welcome');
  log(!!w2 && w2.id !== w1.id && w2.token !== token1, '别的账号拿别人 token 接不走角色', w2 ? 'id=' + w2.id + ' 原=' + w1.id + ' 换了新 token=' + (w2.token !== token1) : '没回');

  /* 4 同账号新连接接管自己的角色 */
  const c3 = client(); await c3.ready;
  c3.send({ t: 'auth', mode: 'session', session: a1.session });
  const a3 = await c3.next('auth:ok');
  log(!!a3 && a3.token === token1, 'session 登录能拿回 lastToken', a3 ? JSON.stringify(a3.token).slice(0, 14) : '没回');
  c3.clear();
  c3.send({ t: 'join', token: token1 });
  const w3 = await c3.next('welcome');
  log(!!w3 && w3.id === w1.id && w3.resumed === 1, '同账号同 token 接管自己的角色', w3 ? 'id=' + w3.id + ' resumed=' + w3.resumed : '没回');
  await sleep(400);
  log(c1.ws.readyState !== 1, '旧连接被顶掉', 'readyState=' + c1.ws.readyState);

  /* 5 原型链名字 */
  const c4 = client(); await c4.ready;
  c4.send({ t: 'auth', mode: 'login', user: 'constructor', pass: '1234' });
  const e4 = await c4.next('auth:err');
  log(!!e4, 'constructor 当账号登录被拒且不炸', e4 ? e4.msg : '没回');
  c4.clear();
  c4.send({ t: 'auth', mode: 'register', user: '__proto__', pass: '1234' });
  const e4b = await c4.next('auth:err');
  log(!!e4b, '__proto__ 注册被拒', e4b ? e4b.msg : '没回');
  c4.clear();
  c4.send({ t: 'auth', mode: 'register', user: 'pe' + rnd(), pass: '1234' });
  log(!!(await c4.next('auth:ok')), '挡完之后还能正常注册（原型没被污染）');

  /* 6 meta:buy 垃圾 id */
  c4.clear();
  c4.send({ t: 'join', token: '' });
  await c4.next('welcome');
  c4.send({ t: 'meta:buy', id: '__proto__' });
  const me6 = await c4.next('meta:err');
  log(!!me6, 'meta:buy __proto__ 回 meta:err', me6 ? me6.msg : '没回');
  c4.clear();
  c4.send({ t: 'meta:buy', id: 'constructor' });
  log(!!(await c4.next('meta:err')), 'meta:buy constructor 回 meta:err');

  /* 7 服务还活着 */
  await sleep(300);
  const h = await fetch('http://127.0.0.1:8799/healthz').then(r => r.json()).catch(() => null);
  log(!!h && h.ok, '甩完这些服务还活着', h ? 'players=' + h.players + ' uptime=' + h.uptime : '死了');

  console.log('== 汇总 ' + pass + '/' + (pass + fail) + ' 通过 ==');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message); process.exit(2); });


