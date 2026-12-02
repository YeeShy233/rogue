import WS from 'ws';
import http from 'node:http';

const BASE = 'http://127.0.0.1:8799';
const WSU = 'ws://127.0.0.1:8799';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function httpGet(p) {
  return new Promise((res) => {
    http.get(BASE + p, (r) => {
      let d = '';
      r.on('data', (c) => { d += c; });
      r.on('end', () => res({ code: r.statusCode, len: d.length, body: d }));
    }).on('error', (e) => res({ code: 'ERR', msg: e.message }));
  });
}

function open(token, name) {
  return new Promise((res, rej) => {
    const ws = new WS(WSU);
    ws.state = {};
    ws.on('open', () => { ws.send(JSON.stringify({ t: 'join', name, token })); res(ws); });
    ws.on('message', (d) => {
      const o = JSON.parse(d);
      if (o.t === 'welcome') ws.state.id = o.id, ws.state.resumed = o.resumed;
      if (o.t === 'state') ws.state.last = o;
    });
    ws.on('close', () => { ws.state.closed = true; });
    ws.on('error', (e) => { ws.state.err = e.message; });
    setTimeout(() => rej(new Error('timeout')), 4000);
  });
}

const out = [];
const check = (name, ok, detail = '') => { out.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : '')); };

// 1. HTTP 路径
{
  const h = await httpGet('/healthz');
  check('healthz', h.code === 200 && h.body.includes('"ok":true'), h.code + ' ' + (h.body || '').slice(0, 40));
  const nf = await httpGet('/nope');
  check('unknown path 404', nf.code === 404, String(nf.code));
  const trav = await httpGet('/../server.mjs');
  check('path traversal blocked', trav.code !== 200, String(trav.code));
}

// 2. 垃圾消息
{
  const ws = await open('fuzz-1', 'fuzzer');
  const raw = [Buffer.from([0xff, 0x00, 0x13, 0x37]), Buffer.from('not json'), Buffer.from('{}'), Buffer.from('{"t":"nope"}'), Buffer.from('{"t":"input","dx":1e9,"dy":-1e9}'), Buffer.from('{"t":"next"}'), Buffer.from('{"t":"join"}')];
  for (const b of raw) ws.send(b);
  await sleep(600);
  const h = await httpGet('/healthz');
  check('garbage frames: server alive', h.code === 200, String(h.code));
  ws.close();
}

// 3. 超长昵称 / 特殊字符
{
  const ws = await open('fuzz-2', 'x'.repeat(8000) + '💥\u0000');
  await sleep(400);
  const me = ws.state.last && [...ws.state.last.p].find(p => p.i === ws.state.id);
  check('long name clamped', !!me && me.n.length <= 24, me ? 'len=' + me.n.length : 'no state');
  ws.close();
}

// 4. 同 token 并发两个连接
{
  const a = await open('dup-token', 'dupA');
  await sleep(300);
  const b = await open('dup-token', 'dupB');
  await sleep(600);
  const st = b.state.last;
  const ids = st ? st.p.map(p => p.i) : [];
  check('same token => single seat', st && st.p.length === 1, 'players=' + ids.join(','));
  check('2nd conn resumed', b.state.resumed === 1, 'resumed=' + b.state.resumed);
  check('1st conn closed', a.state.closed === true, 'closed=' + a.state.closed);
  a.close(); b.close();
  await sleep(400);
  const h = await httpGet('/healthz');
  const cnt = JSON.parse(h.body).players;
  check('closing both frees seat', cnt === 0, 'players=' + cnt);
}

// 5. 快速断连重连
{
  const a = await open('fast-rr', 'rr');
  await sleep(200);
  a.terminate();
  await sleep(100);
  const b = await open('fast-rr', 'rr');
  await sleep(500);
  check('fast reconnect resumed', b.state.resumed === 1, 'resumed=' + b.state.resumed);
  b.close();
}

// 6. 无 token join 两次（旧客户端）
{
  const a = await open(undefined, 'notoken');
  const b = await open(undefined, 'notoken');
  await sleep(400);
  check('no token: two players ok', a.state.last && a.state.last.p.length === 2, a.state.last ? 'n=' + a.state.last.p.length : 'n/a');
  a.close(); b.close();
}

console.log(out.join('\n'));
const h = await httpGet('/healthz');
console.log('final healthz', h.code, h.body);
process.exit(0);
