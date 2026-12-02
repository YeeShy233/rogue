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
    authErr: null, metaErr: null, welcomeResumed: 0,
    effects: [],       // 累积本连接收到的所有 effect（含 revive）
    closed: false,
  };
  const sendQueue = [];
  let opened = false;
  ws.on('open', () => { opened = true; for (const o of sendQueue) send(o); sendQueue.length = 0; });
  const send = (o) => {
    if (!opened) { sendQueue.push(o); return; }
    try { ws.send(JSON.stringify(o)); } catch (e) {}
  };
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
    else if (m.t === 'state') {
      st.lastSnap = m;
      if (m.ef && m.ef.length) st.effects.push(...m.ef);
    }
  });
  ws.on('close', () => { st.closed = true; });
  return st;
}

/* 注册（重名则转为登录），返回是否成功 */
export async function auth(bot, user, pass) {
  bot.send({ t: 'auth', mode: 'register', user, pass });
  await wait(250);
  if (bot.user) return true;
  bot.send({ t: 'auth', mode: 'login', user, pass });
  await wait(250);
  return !!bot.user;
}

export async function join(bot, token) {
  bot.send({ t: 'join', name: bot.user, token: token || bot.token || ('tk-' + bot.user) });
  await wait(250);
  return bot.id;
}

/* 获取指定玩家的快照数据 */
export function me(bot) {
  return bot.lastSnap && (bot.lastSnap.p || []).find(x => x.i === bot.id);
}

/* 等待玩家进入指定状态；返回最终值或 null（超时） */
export async function waitFor(fn, timeoutMs = 15000, stepMs = 200) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = fn();
    if (v) return v;
    await wait(stepMs);
  }
  return fn();
}

/* 等待 runover 到达 */
export async function waitRunover(bot, timeoutMs = 40000) {
  return waitFor(() => bot.runover, timeoutMs, 200);
}

export function getEffects(bot, kind) {
  return bot.effects.filter(e => e.k === kind);
}

/* 自动推进关卡：intermission 时选卡或点击下一关。返回是否发送消息 */
export function autoPlay(bot) {
  const p = bot.lastSnap && (bot.lastSnap.p || []).find(x => x.i === bot.id);
  if (!p || !p.im) return false;
  if (p.up && p.of && p.of.length) {
    bot.send({ t: 'upgrade', id: p.of[0].id });
    return true;
  }
  if (!p.up) {
    bot.send({ t: 'next' });
    return true;
  }
  return false;
}
