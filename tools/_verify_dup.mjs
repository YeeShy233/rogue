import WS from 'ws';
import http from 'node:http';
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const base = 'http://127.0.0.1:8799';

function conn(name, token) {
  const ws = new WS('ws://127.0.0.1:8799');
  const s = { id: 0, resumed: 0, closed: false, last: null, name };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'welcome') { s.id = m.id; s.resumed = m.resumed === 1 ? 1 : 0; }
    if (m.t === 'state') s.last = m;
  });
  ws.on('close', () => { s.closed = true; });
  ws.on('error', () => {});
  s.ws = ws;
  s.send = (o) => { try { ws.send(JSON.stringify(o)); } catch {} };
  return s;
}

const a = conn('验证A', 'verify-dup-1');
await wait(500);
a.send({ t: 'input', dx: 0.5, dy: 0 });   // 移动一次，确认 A 已生成角色
await wait(300);

const b = conn('验证B', 'verify-dup-1');
await wait(800);

const st = b.last;
const ids = st ? st.p.map(p => p.i) : [];
console.log('B resumed =', b.resumed, '| world players =', ids.length, '| ids', ids.join(','));
console.log('A closed =', a.closed, '| B id =', b.id, '| A id was', a.id);
const r = await new Promise(res => http.get(base + '/healthz', x => { let d = ''; x.on('data', c => d += c); x.on('end', () => res(d)); }));
console.log('healthz', r);
b.ws.close();
await wait(300);
process.exit(0);
