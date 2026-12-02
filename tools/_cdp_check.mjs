import http from 'node:http';
import WS from 'ws';

const wait = (ms) => new Promise(r => setTimeout(r, ms));

function getJson(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: 9333, path }, (r) => {
      let d = '';
      r.on('data', c => d += c);
      r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

let targets;
for (let i = 0; i < 30; i++) {
  try { targets = await getJson('/json/list'); if (targets.length) break; } catch { /* not yet */ }
  await wait(500);
}
if (!targets || !targets.length) { console.log('no CDP target'); process.exit(1); }
const t = targets.find(x => x.type === 'page') || targets[0];
const ws = new WS(t.webSocketDebuggerUrl);
const errors = [];
let id = 0;
const send = (method, params) => ws.send(JSON.stringify({ id: ++id, method, params }));
ws.on('open', () => {
  send('Runtime.enable');
  send('Log.enable');
  send('Page.enable');
  setTimeout(() => send('Page.navigate', { url: 'http://127.0.0.1:8731/?name=cdp' }), 300);
});
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.method === 'Runtime.exceptionThrown') {
    const e = m.params.exceptionDetails;
    errors.push('EXC ' + (e.exception?.description || e.text));
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push('CONSOLE ' + m.params.args.map(a => a.value || a.description).join(' '));
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    errors.push('LOG ' + m.params.entry.text);
  }
});
await wait(7000);
/* 附带检查连接后 DOM 中的房间/版本信息 */
send('Runtime.evaluate', {
  expression: "JSON.stringify({ver:document.getElementById('ver')?.textContent, room:document.getElementById('roomtxt')?.textContent, roster:document.getElementById('roster')?.textContent, ping:document.getElementById('pingtxt')?.textContent})",
  returnByValue: true,
});
await wait(1200);
console.log('ERRORS:', errors.length ? errors.slice(0, 6).join(' || ') : 'none');
ws.close();
process.exit(0);
