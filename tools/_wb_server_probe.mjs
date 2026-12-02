/* _wb_server_probe.mjs —— 真连服务器，验 ping/pong 与房间人数。
 * 用法：先起服务（PORT=8741 node server.mjs），再 node tools/_wb_server_probe.mjs
 */
import WS from 'ws';

const PORT = process.env.PORT || 8741;
const URL = `ws://127.0.0.1:${PORT}`;
let fails = 0;
const check = (name, ok, extra) => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`);
};

function client(name) {
  const ws = new WS(URL);
  ws.box = { name, id: 0, states: 0, last: null, pongs: [] };
  ws.on('message', (buf) => {
    let m;
    try { m = JSON.parse(buf.toString()); } catch { return; }
    if (m.t === 'welcome') ws.box.id = m.id;
    else if (m.t === 'state') { ws.box.states++; ws.box.last = m; }
    else if (m.t === 'pong') ws.box.pongs.push(m);
  });
  return new Promise((res, rej) => {
    ws.on('open', () => { ws.send(JSON.stringify({ t: 'join', name })); res(ws); });
    ws.on('error', rej);
    setTimeout(() => rej(new Error('open timeout')), 5000);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const A = await client('probeA');
await sleep(300);
const B = await client('probeB');
await sleep(600);

check('A 拿到 welcome 与 id', A.box.id > 0, 'id=' + A.box.id);
check('收到 state 快照', A.box.states > 0, A.box.states + ' 帧');

/* 人数：快照中的 p 数组即房间内的玩家 */
const pA = A.box.last ? A.box.last.p.length : 0;
check('两个客户端在线时快照有 2 人', pA === 2, pA + ' 人');
const names = (A.box.last ? A.box.last.p : []).map((p) => p.n).sort().join(',');
check('快照里带得出玩家名', names.includes('probeA') && names.includes('probeB'), names);

/* ping/pong：原样回声时间戳，不影响任何游戏状态 */
const stamp = Date.now() - 12345;
A.send(JSON.stringify({ t: 'ping', ts: stamp }));
await sleep(400);
check('服务端回 pong 且原样带回 ts', A.box.pongs.length > 0 && A.box.pongs[0].ts === stamp, JSON.stringify(A.box.pongs[0]));

/* 未 join 的连接亦可 ping，不报错、不创建玩家 */
const C = new WS(URL);
const cBox = { pong: null, welcome: false };
C.on('message', (b) => { const m = JSON.parse(b.toString()); if (m.t === 'pong') cBox.pong = m; if (m.t === 'welcome') cBox.welcome = true; });
await new Promise((r) => C.on('open', r));
C.send(JSON.stringify({ t: 'ping', ts: 777 }));
await sleep(400);
check('未 join 的连接 ping 也有 pong', cBox.pong && cBox.pong.ts === 777, JSON.stringify(cBox.pong));
C.close();

/* 关掉一个，人数掉到 1 */
B.close();
await sleep(600);
const pAfter = A.box.last ? A.box.last.p.length : 0;
check('关掉一个客户端后只剩 1 人', pAfter === 1, pAfter + ' 人');

A.close();
console.log('');
console.log(fails === 0 ? '全部通过' : `${fails} 项失败`);
process.exit(fails === 0 ? 0 : 1);
