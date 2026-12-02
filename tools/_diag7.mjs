import WebSocket from 'ws';
const ws = new WebSocket('ws://127.0.0.1:8799');
const user = 'z' + Math.random().toString(36).slice(2,8);
ws.on('open', () => ws.send(JSON.stringify({ t:'auth', mode:'register', user, pass:'pass1234' })));
ws.on('message', d => {
  const m = JSON.parse(d);
  if (m.t === 'auth:ok') { console.log('keys=', Object.keys(m).join(',')); console.log('session=', m.session, 'token=', m.token); ws.close(); }
  if (m.t === 'auth:err') { console.log('err', m.msg); ws.close(); }
});
setTimeout(()=>process.exit(0), 4000);
