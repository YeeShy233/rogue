import WS from 'ws';

const URL = 'ws://127.0.0.1:8731';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function bot(name, token) {
  const ws = new WS(URL);
  const b = { ws, id: null, state: null, welcome: null, name, token };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const o = JSON.parse(d);
    if (o.t === 'welcome') { b.id = o.id; b.welcome = o; }
    if (o.t === 'state') b.state = o;
  });
  return b;
}
const me = (b) => b.state && b.state.p.find(p => p.i === b.id);

const TOK_A = 'tok-test-a', TOK_B = 'tok-test-b';
const A = bot('A', TOK_A);
await sleep(800);
const B = bot('B', TOK_B);
await sleep(6000);

const a1 = me(A);
console.log(`A first: id=${A.id} lv=${a1.lv} exp=${a1.e} st=${a1.st} sk=${a1.sk}/${a1.skn} hd=${a1.hd}`);

/* 关掉 A（模拟退出去），1 秒后用同一个 token 回来 */
A.ws.close();
await sleep(1200);
const A2 = bot('A', TOK_A);
await sleep(1500);
const a2 = me(A2);
console.log(`A back: id=${A2.id} resumed=${A2.welcome && A2.welcome.resumed} lv=${a2 && a2.lv} exp=${a2 && a2.e} st=${a2 && a2.st} sk=${a2 && a2.sk}/${a2 && a2.skn} hd=${a2 && a2.hd}`);
const ok = A2.id === A.id && a2 && a2.lv >= a1.lv && a2.st >= a1.st;
console.log(ok ? 'PASS 角色接回来了' : 'FAIL 角色没接上');

/* 换浏览器（新 token）应该是新角色 */
const C = bot('A', 'tok-other');
await sleep(1200);
const c = me(C);
console.log(`same name new token: id=${C.id} (A id=${A.id}) resumed=${C.welcome && C.welcome.resumed} lv=${c && c.lv}`);
console.log(C.id !== A.id ? 'PASS 新设备开新角色' : 'FAIL 新设备顶掉了老角色');

A2.ws.close(); B.ws.close(); C.ws.close();
process.exit(0);
