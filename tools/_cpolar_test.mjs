import https from 'node:https';
import http from 'node:http';
import WS from 'ws';

const u = 'https://183ef53c.r6.cpolar.cn/';

function rtt(url, n) {
  return new Promise((res) => {
    const out = [];
    let i = 0;
    (function go() {
      if (i >= n) return res(out);
      const s = Date.now();
      const mod = url.startsWith('https') ? https : http;
      const r = mod.get(url, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0' } }, (x) => {
        let len = 0, head = '';
        x.on('data', (d) => { len += d.length; if (head.length < 400) head += d.toString(); });
        x.on('end', () => { out.push({ ms: Date.now() - s, code: x.statusCode, len, head: head.slice(0, 120).replace(/\s+/g, ' ') }); i++; setTimeout(go, 300); });
      });
      r.on('error', (e) => { out.push({ err: e.code || e.message, ms: Date.now() - s }); i++; setTimeout(go, 300); });
    })();
  });
}

console.log('HTTP:', JSON.stringify(await rtt(u, 5), null, 1));

const wsUrl = 'wss://183ef53c.r6.cpolar.cn';
const t0 = Date.now();
const ws = new WS(wsUrl, { handshakeTimeout: 15000 });
let first = 0;
ws.on('open', () => { first = Date.now() - t0; console.log('WS open in', first, 'ms'); ws.send(JSON.stringify({ t: 'join', name: 'cpolarprobe' })); });
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') console.log('welcome ok');
  if (m.t === 'state') { console.log('state ok, monsters', m.m.length); ws.close(); process.exit(0); }
});
ws.on('error', (e) => { console.log('WS error', e.message); process.exit(1); });
setTimeout(() => { console.log('WS timeout'); process.exit(1); }, 20000);
