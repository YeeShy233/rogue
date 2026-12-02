import https from 'node:https';
import WS from 'ws';

function get(url) {
  return new Promise((res) => {
    const s = Date.now();
    https.get(url, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0' } }, (r) => {
      let d = '';
      r.setEncoding('utf8');
      r.on('data', (c) => (d += c));
      r.on('end', () => res({ code: r.statusCode, ms: Date.now() - s, len: d.length, head: d.slice(0, 200).replace(/\s+/g, ' ') }));
    }).on('error', (e) => res({ err: e.code || e.message }));
  });
}
for (let i = 0; i < 3; i++) console.log('HTTP', JSON.stringify(await get('https://1e8d4fe2.r11.cpolar.top.r6.cpolar.cn/')));

function post(url, body) {
  return new Promise((res) => {
    const u = new URL(url);
    const req = https.request({ host: u.host, path: u.pathname, method: 'POST', timeout: 10000, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (r) => {
      let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res({ code: r.statusCode, body: d.slice(0, 120) }));
    });
    req.on('error', (e) => res({ err: e.code || e.message }));
    req.end(body);
  });
}
console.log('POST /client-log', JSON.stringify(await post('https://1e8d4fe2.r11.cpolar.top.r6.cpolar.cn/client-log', JSON.stringify({ msg: 'probe', ua: 'yejingjing' }))));

const ws = new WS('wss://1e8d4fe2.r11.cpolar.top.r6.cpolar.cn', { handshakeTimeout: 15000 });
const t0 = Date.now();
let gotPong = false;
ws.on('open', () => {
  console.log('ws open', Date.now() - t0, 'ms');
  ws.send(JSON.stringify({ t: 'join', name: 'pingprobe' }));
  setTimeout(() => ws.send(JSON.stringify({ t: 'ping', ts: Date.now() })), 500);
});
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'pong') { gotPong = true; console.log('pong ok', Date.now() - t0, 'ms'); }
  if (m.t === 'state' && !gotPong) console.log('state recv, no pong yet');
});
ws.on('error', (e) => { console.log('ws err', e.message); process.exit(1); });
setTimeout(() => { console.log('pong received:', gotPong); ws.close(); process.exit(0); }, 6000);

