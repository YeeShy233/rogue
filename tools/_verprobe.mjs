import WS from 'ws';
const ws = new WS('ws://127.0.0.1:8731');
let done = false;
ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'verprobe', token: 'ver-' + Date.now() })));
ws.on('message', (d) => {
  const m = JSON.parse(d);
  if (m.t === 'welcome') { global.myId = m.id; }
  if (m.t === 'state' && !done) {
    const p = (m.p || []).find(x => x.i === global.myId);
    if (p) {
      done = true;
      console.log('fields:', ['dm','cd','lc','ofv','ofw','ofs','ofp'].map(k => k + '=' + (p[k] === undefined ? 'MISSING' : JSON.stringify(p[k]).slice(0,12))).join(' '));
      ws.close(); process.exit(0);
    }
  }
});
setTimeout(() => { console.log('timeout'); process.exit(1); }, 6000);
