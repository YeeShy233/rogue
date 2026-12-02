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
    else if (m.t === 'defs') { st.defs = m; }
    else if (m.t === 'meta') { st.meta = m; }
    else if (m.t === 'hub') { st.hub = m; }
    else if (m.t === 'runover') { st.runover = m; }
    else if (m.t === 'meta:err') { st.metaErr = m.msg; }
    else if (m.t === 'map:err') { st.mapErr = m.msg; }
    else if (m.t === 'state') {
      st.lastSnap = m;
      /* hz 同样仅在变化时发送，缓存最近一份供断言使用 */
      if (m.hz) st.hz = m.hz;
      /* 服务端仅在卡面版本变化时整块发送 ofw/ofs/ofp，此处按玩家缓存最近一份 */
      st.offCache = st.offCache || new Map();
      for (const pp of (m.p || [])) {
        if (pp.ofw !== undefined || pp.ofs !== undefined || pp.ofp !== undefined) {
          st.offCache.set(pp.i, { w: pp.ofw || [], s: pp.ofs || [], p: pp.ofp || [] });
        }
      }
      if (m.ef && m.ef.length) st.effects.push(...m.ef);
    }
    else if (m.t === 'gear:inv') { st.gearInv = m; }
    else if (m.t === 'gear:back') { st.gearBack = m; }
    else if (m.t === 'gear:err') { st.gearErr = m.msg; }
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
  bot.send({ t: 'join', name: bot.user, token: token || ('t8-' + bot.user + '-' + Date.now().toString(36)) });
  await wait(250);
  return bot.id;
}

export function me(bot) {
  const p = bot.lastSnap && (bot.lastSnap.p || []).find(x => x.i === bot.id);
  if (!p) return p;
  const c = bot.offCache && bot.offCache.get(p.i);
  return Object.assign({}, p, c ? { ofw: c.w, ofs: c.s, ofp: c.p } : { ofw: [], ofs: [], ofp: [] });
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

/* 自动推进：有卡则选卡（优先武器），无卡则点击下一关 */
export function autoPlay(bot) {
  const p = me(bot);
  if (!p || !p.im) return false;
  const offers = p.ofw || [];
  const skOffers = p.ofs || [];
  if (p.up && (offers.length || skOffers.length)) {
    const pick = offers.length ? offers[0].id : skOffers[0].id;
    bot.send({ t: 'upgrade', id: pick });
    return true;
  }
  if (!p.up) { bot.send({ t: 'next' }); return true; }
  return false;
}

/* 本端快照中的武器/技能等级 */
export function weaponsOf(bot) {
  const p = me(bot);
  return (p && p.wp) || {};
}
export function skillsOf(bot) {
  const p = me(bot);
  return (p && p.kl) || {};
}

/* 观察到的怪物 id -> 血量变化记录 */
export function monsterHpMap(bot) {
  const m = {};
  for (const mm of (bot.lastSnap && bot.lastSnap.m) || []) m[mm.i] = mm.hp;
  return m;
}

/* 选择指定卡牌（升级），带防重复 */
export async function pickCard(bot, predicate, timeoutMs = 8000) {
  return waitFor(() => {
    const p = me(bot);
    if (!p || !p.up) return false;
    const all = [...(p.ofw || []), ...(p.ofs || [])];
    const c = all.find(predicate);
    if (c) { bot.send({ t: 'upgrade', id: c.id }); return c; }
    return false;
  }, timeoutMs, 150);
}
