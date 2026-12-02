import WS from 'ws';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const PORT = process.env.PORT || '8799';
export const URL = 'ws://127.0.0.1:' + PORT;

export function makeBot(name) {
  const ws = new WS(URL);
  const st = {
    name, ws,
    user: '', session: '', token: '', id: 0,
    meta: null, hub: null, lastSnap: null, runover: null,
    authErr: null, metaErr: null, mapErr: null, welcomeResumed: 0,
    effects: [], closed: false,
  };
  const sendQueue = [];
  let opened = false;
  ws.on('open', () => { opened = true; for (const o of sendQueue) send(o); sendQueue.length = 0; });
  const send = (o) => { if (!opened) { sendQueue.push(o); return; } try { ws.send(JSON.stringify(o)); } catch (e) {} };
  st.send = send;
  ws.on('message', (d) => {
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'auth:ok') { st.user = m.user; st.session = m.session; st.token = m.token; st.meta = m.meta; }
    else if (m.t === 'auth:err') { st.authErr = m.msg; }
    else if (m.t === 'welcome') { st.id = m.id; st.welcomeResumed = m.resumed ? 1 : 0; }
    else if (m.t === 'meta') { st.meta = m; }
    else if (m.t === 'hub') { st.hub = m; }
    else if (m.t === 'runover') { st.runover = m; }
    else if (m.t === 'meta:err') { st.metaErr = m.msg; }
    else if (m.t === 'map:err') { st.mapErr = m.msg; }
    else if (m.t === 'state') { st.lastSnap = m; if (m.ef && m.ef.length) st.effects.push(...m.ef); }
  });
  ws.on('close', () => { st.closed = true; });
  return st;
}

export async function auth(bot, user, pass) {
  bot.send({ t: 'auth', mode: 'register', user, pass });
  await wait(250);
  if (bot.user) return true;
  bot.send({ t: 'auth', mode: 'login', user, pass });
  await wait(250);
  return !!bot.user;
}

export async function join(bot, token) {
  /* 每次使用唯一 token：不复用 lastToken 座位，避免残留上一局的 phase='playing'。
     服务端遇到「playing 但无在局玩家」时会先将房间重置回基地。 */
  bot.send({ t: 'join', name: bot.user, token: token || ('t7-' + bot.user + '-' + Date.now().toString(36)) });
  await wait(250);
  return bot.id;
}

export function me(bot) {
  return bot.lastSnap && (bot.lastSnap.p || []).find(x => x.i === bot.id);
}

export async function waitFor(fn, timeoutMs = 15000, stepMs = 200) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = fn();
    if (v) return v;
    await wait(stepMs);
  }
  return fn();
}

export async function waitRunover(bot, timeoutMs = 60000) {
  return waitFor(() => bot.runover, timeoutMs, 200);
}

export function getEffects(bot, kind) {
  return bot.effects.filter(e => e.k === kind);
}

export function autoPlay(bot) {
  const p = bot.lastSnap && (bot.lastSnap.p || []).find(x => x.i === bot.id);
  if (!p || !p.im) return false;
  if (p.up && p.of && p.of.length) { bot.send({ t: 'upgrade', id: p.of[0].id }); return true; }
  if (!p.up) { bot.send({ t: 'next' }); return true; }
  return false;
}
