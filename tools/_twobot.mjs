import WS from 'ws';
import http from 'node:http';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(1500);

http.get('http://127.0.0.1:8731/', (r) => { console.log('http', r.statusCode); });

function bot(name) {
  const ws = new WS('ws://127.0.0.1:8731');
  const st = { name, sk: 0, skn: 0, im: 0, ct: 0 };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t !== 'state') return;
    const p = (m.p || []).find((x) => x.n === name);
    if (p) Object.assign(st, { sk: p.sk, skn: p.skn, im: p.im, ct: p.ct });
  });
  return { ws, st };
}

const a = bot('botA');
const b = bot('botB');
for (let i = 0; i < 15; i++) {
  await wait(3000);
  console.log(`t=${(i + 1) * 3}s A ${a.st.sk}/${a.st.skn} im=${a.st.im} | B ${b.st.sk}/${b.st.skn} im=${b.st.im}`);
  if (a.st.im && b.st.im) { console.log('both intermission ok'); break; }
}
a.ws.close(); b.ws.close();
process.exit(0);
