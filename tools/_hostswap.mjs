import WS from 'ws';

const URL = 'ws://127.0.0.1:8731';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function bot(nm) {
  const ws = new WS(URL);
  const b = { nm, ws, id: null, state: null };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: nm })));
  ws.on('message', (d) => {
    const o = JSON.parse(d);
    if (o.t === 'welcome') b.id = o.id;
    if (o.t === 'state') b.state = o;
  });
  return b;
}
const me = (b) => b.state && b.state.p.find(p => p.i === b.id);

const A = bot('A');
await sleep(1500);
const B = bot('B');
await sleep(2000);

const a0 = me(A), b0 = me(B);
console.log(`start: A id=${A.id} hd=${a0.hd} exp=${a0.e} lv=${a0.lv} | B id=${B.id} hd=${b0.hd} exp=${b0.e}`);

/* 令双方累积一定进度，随后房主退出 */
await sleep(6000);
A.ws.close();
await sleep(1500);

const b1 = me(B);
console.log(`after host left: B hd=${b1.hd} exp=${b1.e} lv=${b1.lv} st=${b1.st} sk=${b1.sk}/${b1.skn}`);
console.log(b1.hd === 1 ? 'PASS 房主转给剩下的人' : 'FAIL 没有接任房主');
B.ws.close();
process.exit(0);
