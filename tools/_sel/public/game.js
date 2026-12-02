'use strict';
(() => {
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const $ = (id) => document.getElementById(id);

  const COLORS = ['#19c3ff', '#ff5db1', '#ffe94d', '#5bff9d', '#ff9f43', '#b06bff'];
  const WORD = ['BAM!', 'POW!', 'WHAM!', 'KRAK!', 'THWACK!', 'BOOM!'];
  const WICONS = { shield: '🛡️', chain: '⚡', burst: '🔫', flame: '🔥', frost: '❄️', dagger: '🗡️' };
  const WNAME = { shield: '回旋盾', chain: '闪电链', burst: '三连发', flame: '喷火', frost: '冰霜圈', dagger: '追踪飞刀' };

  let Z = 1.15;
  const Z_MIN = 0.6, Z_MAX = 1.7, Z_DEF_TOUCH = 0.85, Z_DEF_DESK = 1.15;
  const YS = 0.8;          // y 轴压缩，做出 2.5D 的斜度
  const cam = { x: 0, y: 0 };

  let W = 0, H = 0, DPR = 1;
  let halftone = null;

  let ws = null, myId = 0, world = 1600;
  let joined = false, connected = false;
  let lastState = null;
  let authed = false;
  let myUser = '';
  let meta = null;          // {cores,totalCores,up,bestStage,bestKills,runs}
  let hub = null;           // {phase,mode,readyMap,hostId,canPick}
  let runover = null;
  let authMode = 'login';
  let loginShown = false;
  let hurtFlash = 0;
  let lastT = 0;
  let lastSent = 0;
  let lastHud = 0;
  let panelOpen = false;
  let panelKey = '';
  let waiting = false;

  const VER = 'v0.7.2';
  const BASE_TAU = 1 / 16;      // 插值时间常数基准，原来是写死的 16
  let interpTau = BASE_TAU;
  let pingMs = 0, lastPingAt = 0;
  let showFps = false, fpsFrames = 0, fpsAcc = 0;
  const touchVec = { x: 0, y: 0 };
  const MUTE_KEY = 'rogue.muted';
  const SESSION_KEY = 'rogue_session';
  const ZOOM_KEY = 'rogue_zoom';

  /* ================= 错误上报 ================= */
  function reportError(kind, msg, where) {
    try {
      const body = JSON.stringify({
        v: VER,
        kind: kind,
        msg: String(msg == null ? '' : msg).slice(0, 500),
        where: where || '',
        page: location.pathname + location.search,
        at: new Date().toISOString(),
      });
      if (navigator.sendBeacon) navigator.sendBeacon('/client-log', body);
      else fetch('/client-log', { method: 'POST', body: body, keepalive: true }).catch(() => {});
    } catch (e) { /* 上报本身不能反过来炸掉页面 */ }
  }
  window.addEventListener('error', (e) => {
    reportError('error', e.message, (e.filename || '') + ':' + (e.lineno || 0));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    reportError('reject', (r && (r.stack || r.message)) || r, 'promise');
  });

  const P = new Map();     // id -> player
  const M = new Map();     // id -> monster
  const PJ = new Map();    // id -> projectile
  let orbs = [];
  let mbs = [];
  const fx = [];
  const keys = Object.create(null);

  /* ================= 画布 ================= */
  function resize() {
    /* 高分屏按 1.5 倍画，再高就是拿帧率换像素 */
    const want = Math.min(1.5, window.devicePixelRatio || 1);
    DPR = want;
    W = window.innerWidth;
    H = window.innerHeight;
    cv.width = Math.floor(W * DPR);
    cv.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function makeHalftone() {
    const c = document.createElement('canvas');
    c.width = c.height = 10;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,.055)';
    g.beginPath();
    g.arc(5, 5, 1.4, 0, 7);
    g.fill();
    halftone = ctx.createPattern(c, 'repeat');
  }

  const w2s = (x, y) => [(x - cam.x) * Z + W / 2, (y - cam.y) * Z * YS + H / 2];

  /* ================= 网络 ================= */
  let myName = '';
  let retryN = 0;

/* 角色凭证：存在 localStorage，断线重连或关掉页面再进来都还是这个角色 */
const TOKEN_KEY = 'rogue_token_v1';
function loadToken() {
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) {
      t = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
      localStorage.setItem(TOKEN_KEY, t);
    }
    return t;
  } catch (e) {
    /* 隐私模式存不了，就这一局临时用 */
    return sessionToken || (sessionToken = Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  }
}
function setToken(t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }
function getSession() { try { return localStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; } }
function setSession(s) { try { localStorage.setItem(SESSION_KEY, s); } catch (e) {} }
function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch (e) {} }
let sessionToken = '';
let retryTimer = 0;

function connect() {
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  try { ws = new WebSocket(proto + location.host); }
  catch (e) { scheduleReconnect(); return; }
  ws.onopen = () => {
    connected = true;
    lastStateAt = 0;
    const session = getSession();
    if (session) {
      /* 有存档 session → 先自动登录 */
      try { ws.send(JSON.stringify({ t: 'auth', mode: 'session', session })); } catch (e) {}
    } else {
      showLogin();
    }
  };
  ws.onmessage = (ev) => {
    let s;
    try { s = JSON.parse(ev.data); } catch { return; }
    if (s.t === 'auth:ok') {
      onAuthOk(s);
    } else if (s.t === 'auth:err') {
      onAuthErr(s);
    } else if (s.t === 'welcome') {
      onWelcome(s);
    } else if (s.t === 'meta') {
      meta = s; renderHub();
    } else if (s.t === 'hub') {
      hub = s; renderHub();
      $('hub').classList.toggle('hidden', s.phase !== 'hub');
      document.body.classList.toggle('hub', s.phase === 'hub');
    } else if (s.t === 'runover') {
      runover = s; onRunover(s);
    } else if (s.t === 'meta:err') {
      toast(s.msg || '操作失败'); renderHub();
    } else if (s.t === 'state') {
      applyState(s);
    } else if (s.t === 'pong') {
      onPong(s);
    }
  };
  ws.onclose = () => {
    connected = false;
    if (joined) scheduleReconnect();
    else if (loginShown) { setLoginErr('连不上服务器，确认 node server.mjs 开着'); }
  };
  ws.onerror = () => {};
}

function onAuthOk(s) {
  authed = true;
  myUser = s.user;
  setSession(s.session);
  if (s.token) setToken(s.token);   /* 换设备：用账号 lastToken 接管同一个角色 */
  meta = s.meta;
  myName = s.user;
  try { ws.send(JSON.stringify({ t: 'join', name: s.user, token: loadToken() })); } catch (e) {}
}

function onAuthErr(s) {
  const msg = s.msg || '登录失败';
  if (msg === '登录已过期' || msg === '请先登录') {
    clearSession();
    showLogin();
    return;
  }
  if (loginShown) setLoginErr(msg);
}

function onWelcome(s) {
  const back = retryN > 0;
  myId = s.id;
  if (s.token) setToken(s.token);   /* 服务端第一次进来会发一个 token，存下来，重连/换设备才认得这个角色 */
  world = s.world || 1600;
  joined = true;
  retryN = 0;
  hideReconnect();
  hideLogin();
  if (s.resumed) toast('角色接上了');
  else toast(back ? '回来了' : '欢迎回来，' + myUser);
}

function showLogin() {
  loginShown = true;
  $('login').classList.remove('hidden');
  $('hub').classList.add('hidden');
}
function hideLogin() {
  loginShown = false;
  $('login').classList.add('hidden');
}
function setLoginErr(msg) {
  const el = $('loginErr');
  if (el) el.textContent = msg || '';
}

  /* 1s / 2s / 4s / 8s，封顶 8s。重连后还是用原昵称 join。
     服务端会发新 id，等级清空——这个可以接受。*/
  function scheduleReconnect() {
    if (retryTimer) return;
    const wait = Math.min(8000, 1000 * Math.pow(2, retryN));
    retryN++;
    showReconnect(retryN, wait);
  retryTimer = setTimeout(() => {
    retryTimer = 0;
    connect();
  }, wait);
  }

  /* ================= 顶部横幅（断线 / 卡住）================= */
  /* 掉线了就在顶上挂一条，别用居中遮罩挡视野——隧道掉的时候人还在跑图 */
  let bannerKind = '';
  let pauseBanner = '';
  const STALL_MS = 10000;
  let lastStateAt = 0;

  function amHost() {
    const me = P.get(myId);
    return !!(me && me.host);
  }

  function showBanner(kind, text) {
    const el = $('netbanner');
    if (!el) return;
    bannerKind = kind;
    el.textContent = text;
    el.classList.remove('hidden');
  }

  function hideBanner(only) {
    if (only && bannerKind !== only) return;
    bannerKind = '';
    const el = $('netbanner');
    if (el) el.classList.add('hidden');
  }

  function showReconnect(n, wait) {
    const who = amHost() ? '房主连接断了' : '连接断了';
    showBanner('retry', who + '，正在重连…（第' + n + ' 次，' + Math.round(wait / 1000) + ' 秒后重试）');
  }

  function hideReconnect() {
    hideBanner('retry');
  }

  /* ================= 记录榜已移除 ================= */

  /* ================= 延迟 ================= */
  function onPong(s) {
    const rtt = Math.max(0, Date.now() - (Number(s.ts) || 0));
    pingMs = pingMs ? Math.round(pingMs * 0.7 + rtt * 0.3) : rtt;
    /* 延迟高的时候把插值拉长，快照就不会"啪"地跳一下 */
    interpTau = pingMs > 200
      ? Math.max(0.08, Math.min(0.35, pingMs / 1000 + 0.06))
      : BASE_TAU;
    const el = $('pingtxt');
    if (el) el.textContent = 'ping ' + pingMs + 'ms';
  }

  function tickPing(now) {
    if (now - lastPingAt < 1000) return;
    /* 没进战场就先不发，但也不能把节流时间戳吃掉，否则进场后还得再等一秒 */
    if (!ws || ws.readyState !== 1 || !joined) return;
    lastPingAt = now;
    try { ws.send(JSON.stringify({ t: 'ping', ts: Date.now() })); } catch (e) { /* 断了就算了 */ }
  }

  function upsert(map, id, x, y, extra) {
    let e = map.get(id);
    if (!e) { e = { id, x, y, tx: x, ty: y }; map.set(id, e); }
    e.tx = x; e.ty = y;
    Object.assign(e, extra);
    return e;
  }

  function applyState(s) {
    lastState = s;
    lastStateAt = performance.now();
    hideBanner('stall');
    const seenP = new Set();
    for (const p of s.p) {
      seenP.add(p.i);
      upsert(P, p.i, p.x, p.y, {
        name: p.n, hp: p.h, maxHp: p.mh, exp: p.e, need: p.ne,
        lv: p.lv, alive: p.a, up: p.up, offers: p.of, kills: p.k, flash: p.f,
        dmg: p.d, speed: p.s, range: p.rg,
        crit: p.cr || 0, atkSpeed: p.at || 0, clearT: p.ct || 0,
        stage: p.st || 1, stageKills: p.sk || 0, stageNeed: p.skn || 10,
      intermission: !!p.im, pending: p.pd || 0, pendingTotal: p.pdt || 0,
      rerolls: p.rr || 0, paused: !!p.pz,
      weapons: p.wp || {}, bossStage: !!p.bs, host: p.hd === 1, ready: p.rdy === 1,
      ig: p.ig === 1, stageExp: p.se || 0,
    });
    }
    for (const id of [...P.keys()]) if (!seenP.has(id)) P.delete(id);

    const seenM = new Set();
    for (const m of s.m) {
      seenM.add(m.i);
      upsert(M, m.i, m.x, m.y, { hp: m.hp, maxHp: m.mh || m.hp, type: m.type, name: m.nm || '', flash: m.f });
    }
    for (const id of [...M.keys()]) if (!seenM.has(id)) M.delete(id);

    mbs = s.mbs || [];

    orbs = s.o || [];

    const seenJ = new Set();
    for (const j of s.pr || []) {
      seenJ.add(j.i);
      upsert(PJ, j.i, j.x, j.y, { kind: j.k, spin: j.a });
    }
    for (const id of [...PJ.keys()]) if (!seenJ.has(id)) PJ.delete(id);

    if (s.ef) for (const e of s.ef) onEffect(e);

    /* 有人暂停 → 全世界都停：顶部挂一句；自己暂停时看自己的暂停框，不重复挂 */
    const pauser = [...P.values()].find(p => p.paused && p.id !== myId);
    const pKey = pauser ? pauser.id + ':' + pauser.name : '';
    if (pKey !== pauseBanner) {
      pauseBanner = pKey;
      if (pauser) showBanner('pause', pauser.name + ' 暂停了，等 TA 一下');
      else hideBanner('pause');
    }

    if (!joined) return;
    const inHub = (s.ph || 0) === 0;
    document.body.classList.toggle('hub', inHub);
    $('hub').classList.toggle('hidden', !inHub);
    const my = P.get(myId);
    if (my) {
      if (!my.alive) {
        const onelife = (s.md || '') === 'onelife';
        const alive = [...P.values()].filter(p => p.alive && p.id !== myId && p.ig);
        const names = alive.map(p => p.name).join('、');
        const txt = onelife ? '倒地 · 本局出局，等队友打完' : '倒地 · 观战中 · 队友清掉本关后复活';
        $('deadnote').innerHTML = txt + (names ? '<br><small>还活着：' + esc(names) + '</small>' : '');
        $('deadnote').classList.remove('hidden');
      } else {
        $('deadnote').classList.add('hidden');
        hurtFlash = Math.max(hurtFlash, 0);
      }
    }
    syncLevelUI(my);
    const now = performance.now();
    if (now - lastHud > 120) { lastHud = now; updateHUD(my); updateRoster(); }
  }

  /* ================= 音效 ================= */
  function unlockAudio() { if (window.SFX) SFX.init(); }
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  function snd(name, e, baseVol) {
    if (!window.SFX) return;
    let v = baseVol == null ? 0.8 : baseVol;
    const me = P.get(myId);
    if (me && e && typeof e.x === 'number') {
      const dd = Math.hypot(e.x - me.x, e.y - me.y);
      v *= Math.max(0.1, 1 - dd / 1100);
    }
    SFX.play(name, { vol: v });
  }

  function onEffect(e) {
    switch (e.k) {
      case 'hit':
        snd(e.crit ? 'crit' : 'hit', e, e.crit ? 0.85 : 0.45);
        fx.push({ type: 'dmg', x: e.x, y: e.y, text: e.dmg, crit: e.crit, t: 0, life: 0.85, vy: -70 });
        break;
      case 'atk': {
        const p = P.get(e.id);
        fx.push({ type: 'slash', x: p ? p.x : e.x, y: p ? p.y : e.y, pid: e.id, t: 0, life: 0.18 });
        break;
      }
      case 'boom':
        snd('kill', e, e.big ? 0.7 : 0.45);
        fx.push({ type: 'boom', x: e.x, y: e.y, big: e.big, t: 0, life: 0.42 });
        fx.push({
          type: 'word', x: e.x, y: e.y, text: e.big ? 'KABOOM!' : WORD[(Math.random() * WORD.length) | 0],
          big: e.big, t: 0, life: 0.7,
        });
        break;
      case 'hurt':
        snd('hurt', e, e.id === myId ? 0.85 : 0.18);
        if (e.id === myId) hurtFlash = 1;
        fx.push({ type: 'hurtmark', x: e.x, y: e.y, t: 0, life: 0.3 });
        break;
      case 'orb':
        snd('pickup', e, 0.28);
        fx.push({ type: 'pickorb', x: e.x, y: e.y, t: 0, life: 0.28 });
        break;
      case 'level':
        snd('levelup', null, 0.7);
        toast('升到 Lv.' + e.lv + ' 了');
        break;
      case 'clear':
        snd('stage', null, 0.8);
        if (e.id === myId) toast('第 ' + e.stage + ' 关通过！');
        break;
      case 'stage':
        if (e.id === myId) toast('第 ' + e.stage + ' 关开始，往前冲');
        break;
      case 'join':
        toast(e.name + ' 进了战场');
        break;
      case 'left':
        toast(e.name + ' 离开了');
        break;
      case 'dead':
        if (e.id === myId) hurtFlash = 1;
        break;
      case 'revive':
        if (e.id === myId) toast('复活 +' + (e.exp || 0) + ' 经验');
        fx.push({ type: 'word', x: e.x, y: e.y, text: '复活!', big: false, t: 0, life: 0.7 });
        break;
      case 'pick':
        break;
      case 'chain':
        if (e.pts) fx.push({ type: 'chain', pts: e.pts, t: 0, life: 0.3 });
        break;
      case 'throw':
        fx.push({ type: 'throw', x: e.x, y: e.y, t: 0, life: 0.22 });
        break;
      case 'shoot':
        fx.push({ type: 'shoot', x: e.x, y: e.y, t: 0, life: 0.16 });
        break;
      case 'weapon':
        toast('拿到武器：' + (WNAME[e.wid] || e.wid));
        fx.push({ type: 'weapon', x: e.x, y: e.y, t: 0, life: 0.55 });
        break;
      case 'flame':
        fx.push({ type: 'flame', x: e.x, y: e.y, a: e.a || 0, r: e.r, t: 0, life: 0.22 });
        break;
      case 'frost':
        fx.push({ type: 'frost', x: e.x, y: e.y, r: e.r, t: 0, life: 0.35 });
        break;
      case 'bossborn':
        snd('boss', e, 0.9);
        toast('BOSS 出场：' + e.name);
        fx.push({ type: 'roar', x: e.x, y: e.y, t: 0, life: 0.9 });
        break;
      case 'roar':
        fx.push({ type: 'roar', x: e.x, y: e.y, t: 0, life: 0.4 });
        break;
      case 'spit':
        snd('spit', e, 0.35);
        fx.push({ type: 'spit', x: e.x, y: e.y, t: 0, life: 0.24 });
        break;
    }
  }

  /* ================= HUD ================= */
  let toastTimer = 0;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function updateHUD(my) {
    if (!my) return;
    setPauseBox(!!my.paused);    const hpPct = Math.max(0, my.hp / my.maxHp) * 100;
    $('hpfill').style.width = hpPct + '%';
    $('hptext').textContent = Math.max(0, Math.round(my.hp)) + ' / ' + my.maxHp;
    $('xpfill').style.width = Math.max(0, Math.min(1, my.exp / my.need)) * 100 + '%';
    $('xptext').textContent = 'Lv.' + my.lv + '　' + my.exp + '/' + my.need;
    const ct = my.clearT || 0;
    $('stagebox').textContent = ct > 0
      ? '第 ' + my.stage + ' 关　已清空　' + ct.toFixed(1) + 's 后结算'
      : my.bossStage
        ? '第 ' + my.stage + ' 关　BOSS 战'
        : '第 ' + my.stage + ' 关　击杀 ' + Math.min(my.stageKills, my.stageNeed) + ' / ' + my.stageNeed;
    const boss = [...M.values()].find(m => m.type === 2);
    if (boss) {
      $('bossbar').classList.remove('hidden');
      $('bossname').textContent = boss.name || 'BOSS';
      const ratio = Math.max(0, Math.min(1, boss.hp / (boss.maxHp || 1)));
      $('bossfill').style.width = (ratio * 100).toFixed(1) + '%';
    } else {
      $('bossbar').classList.add('hidden');
    }
    $('stats').textContent = '💀 击杀 ' + my.kills;
    $('attrs').innerHTML =
      '<span>⚔ 攻击 <b>' + my.dmg + '</b></span>' +
      '<span>💥 暴击 <b>' + Math.round((my.crit || 0) * 100) + '%</b></span>' +
      '<span>⚡ 攻速 <b>' + (my.atkSpeed || 0).toFixed(2) + '/s</b></span>' +
      '<span>🏃 移速 <b>' + Math.round(my.speed) + '</b></span>' +
      '<span>🎯 射程 <b>' + my.range + '</b></span>';
    const owned = Object.entries(my.weapons || {}).filter(([, v]) => v > 0);
    $('weapons').textContent = owned.length
      ? owned.map(([k, v]) => (WICONS[k] || '') + ' Lv.' + v).join('　')
      : '';
  }

  function updateRoster() {
    const rows = [];
    for (const p of P.values()) {
      rows.push(
        `<div class="row${p.id === myId ? ' me' : ''}">${p.host ? '👑 ' : ''}${esc(p.name)}　Lv.${p.lv}　💀${p.kills}${p.ready ? '　✔' : ''}</div>`
      );
    }
    $('roster').innerHTML = rows.join('');
    const rt = $('roomtxt');
    if (rt) rt.textContent = '房间 ' + P.size + ' 人';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ================= 静音 ================= */
  function applyMute(on, silent) {
    if (window.SFX) SFX.setMuted(!!on);
    try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch (e) { /* 隐私模式就算了 */ }
    const btn = $('mutebtn');
    if (btn) {
      btn.textContent = on ? '🔇' : '🔊';
      btn.classList.toggle('on', !!on);
    }
    if (!silent) toast(on ? '静音了' : '声音开了');
  }

  function toggleMute() {
    const now = window.SFX ? SFX.isMuted() : false;
    applyMute(!now);
  }

  function restoreMute() {
    let saved = null;
    try { saved = localStorage.getItem(MUTE_KEY); } catch (e) { saved = null; }
    if (saved === '1') applyMute(true, true);
    else {
      const btn = $('mutebtn');
      if (btn) btn.textContent = '🔊';
    }
  }

  /* ================= 帧率显示 ================= */
  function toggleFps() {
    showFps = !showFps;
    const el = $('fps');
    if (el) el.classList.toggle('hidden', !showFps);
    if (!showFps) toast('帧率关掉了');
    else toast('帧率开着，按 F 关');
  }

  /* ================= 地址 / 分享 ================= */
  function publicUrl() {
    return location.origin + location.pathname;
  }

  function copyUrl() {
    const url = publicUrl();
    const ok = () => toast('地址已复制');
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, url.length);
        const done = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(done ? '地址已复制' : '复制不了，手动复制：' + url);
      } catch (e) {
        toast('复制不了，手动复制：' + url);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(ok, fallback);
    } else {
      fallback();
    }
  }

  function showUrl() {
    const box = $('pauseurl');
    if (box) box.textContent = publicUrl();
  }

  /* ================= 关卡结算面板 ================= */
  function offersKey(my) {
    return 'up:' + my.offers.map(o => o.id).join(',') + ':' + (my.rerolls || 0);
  }

  function syncLevelUI(my) {
    if (!joined || !my) return;
    if (!my.intermission) {
      if (panelOpen) closePanel();
      return;
    }
    if (my.up && my.offers && my.offers.length) {
      const key = offersKey(my);
      if (panelKey !== key) openPanel(my);
    } else if (my.ready) {
      showWaiting(my);
    } else if (panelKey !== 'next') {
      showNext(my);
    }
  }

  function openPanel(my) {
    panelOpen = true;
    panelKey = offersKey(my);
    $('levelup').classList.remove('hidden');
    $('nextBtn').classList.add('hidden');
    $('lvtitle').textContent = '第 ' + my.stage + ' 关 清点';
    const done = (my.pendingTotal || 0) - (my.pending || 0);
    $('lvsub').textContent = '本关一共升 ' + (my.pendingTotal || 0) + ' 次，还剩 ' + my.pending + ' 次' + (done > 0 ? '　已选 ' + done : '');
    const box = $('cards');
    box.innerHTML = '';
    for (const o of my.offers) {
      const card = document.createElement('div');
      card.className = 'card' + (o.fresh ? ' neww' : '');
      card.innerHTML = `<span class="ic">${o.ic}</span><b>${o.name}</b><em>${o.desc}</em>`;
      const key = panelKey;
      card.onclick = () => {
        if (panelKey !== key) return;
        panelKey = 'wait';
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'upgrade', id: o.id }));
      };
      box.appendChild(card);
    }
    const rb = $('rerollBtn');
    if ((my.rerolls || 0) > 0) {
      rb.classList.remove('hidden');
      rb.textContent = '刷新卡牌 (' + my.rerolls + ')';
      const key = panelKey;
      rb.onclick = () => {
        if (panelKey !== key) return;
        panelKey = 'wait';
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'reroll' }));
      };
    } else {
      rb.classList.add('hidden');
    }
  }

  function showNext(my) {
    panelOpen = true;
    panelKey = 'next';
    $('levelup').classList.remove('hidden');
    $('cards').innerHTML = '';
    $('rerollBtn').classList.add('hidden');
    $('lvtitle').textContent = '第 ' + my.stage + ' 关 通过！';
    $('lvsub').textContent = (my.pendingTotal || 0) > 0 ? '强化选好了，准备下一关' : '这关经验没攒够，下一关接着杀';
    const btn = $('nextBtn');
    btn.classList.remove('hidden');
    const pausedBy = [...P.values()].find(p => p.paused && p.id !== myId);
    btn.disabled = !!pausedBy;
    btn.textContent = pausedBy ? (pausedBy.name + ' 暂停中…') : '进入下一关';
    btn.onclick = () => {
      if (btn.disabled) return;
      btn.classList.add('hidden');
      panelKey = 'wait';
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'next' }));
    };
  }

  function showWaiting(my) {
    panelOpen = true;
    panelKey = 'wait';
    $('levelup').classList.remove('hidden');
    $('cards').innerHTML = '';
    $('rerollBtn').classList.add('hidden');
    $('nextBtn').classList.add('hidden');
    $('lvtitle').textContent = '第 ' + my.stage + ' 关 通过！';
    const waiters = [...P.values()].filter(p => p.intermission && !p.ready);
    $('lvsub').textContent = waiters.length
      ? '等 ' + waiters.map(p => p.name).join('、') + ' 点「进入下一关」'
      : '全员准备，出发…';
  }

  function closePanel() {
    panelOpen = false;
    panelKey = '';
    $('levelup').classList.add('hidden');
  }

  /* ================= 输入 ================= */
  function sendInput() {
    if (!ws || ws.readyState !== 1 || !joined || inputLock) return;
    const myP = P.get(myId);
    if (myP && (myP.intermission || myP.paused)) return;
    let dx = 0, dy = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
    if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
    /* 摇杆和键盘叠加，协议不变，还是 {t:'input',dx,dy} */
    dx += touchVec.x;
    dy += touchVec.y;
    dx = Math.max(-1, Math.min(1, dx));
    dy = Math.max(-1, Math.min(1, dy));
    const now = performance.now();
    if (now - lastSent < 60) return;
    lastSent = now;
    ws.send(JSON.stringify({ t: 'input', dx, dy }));
  }

  /* ================= 触屏摇杆 ================= */
  const IS_TOUCH = ('ontouchstart' in window || navigator.maxTouchPoints > 0)
    && (window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : true);

  function initTouch() {
    if (!IS_TOUCH) return;
    document.body.classList.add('touch');
    const stick = $('stick');
    const knob = $('stickknob');
    if (!stick || !knob) return;
    const R = 46;           // 摇杆最大位置
    const DEAD = R * 0.15;  // 死区＝半径的15%，手抖不算输入
    const active = { on: false, id: -1, ox: 0, oy: 0 };

    function place(x, y) {
      stick.style.left = x + 'px';
      stick.style.top = y + 'px';
    }

    function onDown(e) {
      if (active.on) return;
      /* 只在左下方起摇杆，右边留给暂停键和卡片 */
      if (e.clientX > window.innerWidth * 0.55) return;
      if (e.clientY < window.innerHeight * 0.4) return;
      const t = e.target;
      if (t && t.closest && t.closest('button, input, .overlay, .card, #pauseurl')) return;
      active.on = true;
      active.id = e.pointerId;
      active.ox = e.clientX;
      active.oy = e.clientY;
      place(e.clientX, e.clientY);
      stick.classList.remove('hidden');
      knob.style.transform = 'translate(0px,0px)';
      touchVec.x = 0;
      touchVec.y = 0;
      if (e.cancelable) e.preventDefault();
    }

    function onMove(e) {
      if (!active.on || e.pointerId !== active.id) return;
      let dx = e.clientX - active.ox;
      let dy = e.clientY - active.oy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      const nd = Math.hypot(dx, dy);
      if (nd < DEAD) { touchVec.x = 0; touchVec.y = 0; }
      else { touchVec.x = dx / R; touchVec.y = dy / R; }
      if (e.cancelable) e.preventDefault();
    }

    function onUp(e) {
      if (!active.on) return;
      if (e && e.pointerId !== undefined && e.pointerId !== active.id) return;
      active.on = false;
      active.id = -1;
      touchVec.x = 0;
      touchVec.y = 0;
      knob.style.transform = 'translate(0px,0px)';
      stick.classList.add('hidden');
    }

    document.addEventListener('pointerdown', onDown, { passive: false });
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onUp);
  }

  /* 竖屏提醒：只在触屏 + 窄 + 竖着的时候出现，不做双指缩放 */
  function checkOrientation() {
    const tip = $('rotatetip');
    if (!tip) return;
    const narrow = Math.min(window.innerWidth, window.innerHeight) < 620;
    const portrait = window.innerHeight > window.innerWidth;
    tip.classList.toggle('hidden', !(IS_TOUCH && narrow && portrait));
  }

  /* 暂停：先在捕获阶段听，别让页面上任何元素把按键吞掉 */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' && e.code !== 'KeyP') return;
    if (!joined || panelOpen) return;
    e.preventDefault();
    e.stopPropagation();
    togglePause();
  }, true);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') return;
    if (e.code === 'KeyM') { toggleMute(); return; }
    if (e.code === 'KeyF') { toggleFps(); return; }
    keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  const pauseBtnEl = $('pausebtn');
  if (pauseBtnEl) pauseBtnEl.addEventListener('click', () => { if (joined && !panelOpen) togglePause(); });
  if (pauseBtnEl) pauseBtnEl.addEventListener('mousedown', (e) => e.stopPropagation());

  function togglePause() {
    const me = P.get(myId);
    if (!me) return;
    const on = !me.paused;
    me.paused = on;                       /* 先本地生效，快照回来会校准 */
    setPauseBox(on);
    if (on) { for (const k in keys) keys[k] = false; showUrl(); }
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'pause', on }));
  }

  /* 老页面缓存里可能没这块 DOM，取不到就算了，别把按键处理整条打断 */
  function setPauseBox(on) {
    const box = document.getElementById('pausebox');
    if (box) box.classList.toggle('hidden', !on);
    const btn = document.getElementById('pausebtn');
    if (btn) btn.classList.toggle('on', !!on);
  }

  /* ================= 绘制 ================= */
  function drawGround() {
    const tile = 200;
    const halfW = W / 2 / Z + tile;
    const halfH = H / 2 / (Z * YS) + tile;
    const gx0 = Math.floor((cam.x - halfW) / tile);
    const gx1 = Math.ceil((cam.x + halfW) / tile);
    const gy0 = Math.floor((cam.y - halfH) / tile);
    const gy1 = Math.ceil((cam.y + halfH) / tile);
    const w = tile * Z, h = tile * Z * YS;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const [sx, sy] = w2s(gx * tile, gy * tile);
        ctx.fillStyle = ((gx + gy) & 1) ? '#241647' : '#1b1033';
        ctx.fillRect(sx, sy, w + 1, h + 1);
      }
    }
    if (halftone) {
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = halftone;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // 世界边界
    const [bx, by] = w2s(0, 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,233,77,.22)';
    ctx.lineWidth = 6;
    ctx.setLineDash([26, 20]);
    ctx.beginPath();
    ctx.ellipse(bx, by, world * Z, world * Z * YS, 0, 0, 7);
    ctx.stroke();
    ctx.restore();
  }

  function shadowAt(sx, sy, rx, ry) {
    ctx.fillStyle = 'rgba(0,0,0,.38)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, rx, ry, 0, 0, 7);
    ctx.fill();
  }

  function outline(w) {
    ctx.lineWidth = w || 4;
    ctx.strokeStyle = '#0b0b14';
    ctx.lineJoin = 'round';
  }

  function drawPlayer(p, isMe) {
    const [sx, sy] = w2s(p.x, p.y);
    const col = COLORS[p.id % COLORS.length];
    const dead = !p.alive;

    if (p.weapons && p.weapons.frost > 0 && !dead) {
      const fr = 190 * ((p.range || 280) / 280);
      ctx.save();
      const g = ctx.createRadialGradient(sx, sy, 10, sx, sy, fr * Z);
      g.addColorStop(0, 'rgba(142,240,255,.20)');
      g.addColorStop(1, 'rgba(142,240,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(sx, sy, fr * Z, fr * Z * YS, 0, 0, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(142,240,255,.5)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.ellipse(sx, sy, fr * Z, fr * Z * YS, 0, 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    if (dead) ctx.globalAlpha = 0.45;
    const bodyH = 52;
    // 精灵按视野系数 Z 缩放（以脚下为锚点），场景和精灵才会一起变大变小
    ctx.translate(sx, sy);
    ctx.scale(Z, Z);
    ctx.translate(-sx, -sy);
    shadowAt(sx, sy, 21, 9);
    const bodyCol = p.flash > 0.5 ? '#ffffff' : (dead ? '#6b6b80' : col);

    // 腿
    ctx.fillStyle = '#141428';
    ctx.beginPath();
    ctx.roundRect(sx - 14, sy - 8, 11, 10, 4);
    ctx.roundRect(sx + 3, sy - 8, 11, 10, 4);
    ctx.fill();
    ctx.stroke();

    // 身体
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.roundRect(sx - 18, sy - bodyH, 36, bodyH - 6, 13);
    ctx.fill();
    outline(4);
    ctx.stroke();

    // 头
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.arc(sx, sy - bodyH - 9, 17, 0, 7);
    ctx.fill();
    ctx.stroke();

    // 眼睛
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(sx - 6, sy - bodyH - 11, 6, 7, 0, 0, 7);
    ctx.ellipse(sx + 6, sy - bodyH - 11, 6, 7, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#0b0b14';
    const look = (p.vy || 0) * 2;
    ctx.beginPath();
    ctx.arc(sx - 6 + look, sy - bodyH - 10, 2.6, 0, 7);
    ctx.arc(sx + 6 + look, sy - bodyH - 10, 2.6, 0, 7);
    ctx.fill();

    if (isMe) {
      ctx.strokeStyle = '#ffe94d';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.ellipse(sx, sy, 30, 14, 0, 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // 名字
    ctx.font = '800 13px "Microsoft YaHei", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0b0b14';
    ctx.fillStyle = isMe ? '#ffe94d' : '#fff';
    ctx.strokeText(p.name, sx, sy - bodyH - 34);
    ctx.fillText(p.name, sx, sy - bodyH - 34);
    // 房主皇冠
    if (p.host) {
      ctx.font = '800 14px "Microsoft YaHei", sans-serif';
      ctx.fillText('👑', sx, sy - bodyH - 50);
    }

    // 血条
    const bw = 44, bh = 6, bx = sx - bw / 2, by = sy - bodyH - 30;
    ctx.fillStyle = '#0b0b14';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = '#3a2030';
    ctx.fillRect(bx, by, bw, bh);
    const pct = Math.max(0, p.hp / p.maxHp);
    ctx.fillStyle = pct > 0.4 ? '#5bff9d' : '#ff4d6d';
    ctx.fillRect(bx, by, bw * pct, bh);
  }

  function drawMonster(m) {
    const [sx, sy] = w2s(m.x, m.y);
    const white = m.flash > 0.5;
    // 精灵按视野系数 Z 缩放（以脚下为锚点），和场景同步
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(Z, Z);
    ctx.translate(-sx, -sy);
    if (m.type === 2) {
      /* 大块头 Boss */
      const t = performance.now() / 1000;
      const breathe = 1 + Math.sin(t * 2.2) * 0.02;
      shadowAt(sx, sy, 52, 18);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(breathe, breathe);
      // 背后光晕
      const g = ctx.createRadialGradient(0, -70, 10, 0, -70, 110);
      g.addColorStop(0, 'rgba(255,60,90,.30)');
      g.addColorStop(1, 'rgba(255,60,90,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -70, 110, 0, 7);
      ctx.fill();
      // 肩甲
      ctx.fillStyle = white ? '#fff' : '#2b2b3d';
      outline(6);
      ctx.beginPath();
      ctx.roundRect(-52, -108, 34, 40, 10);
      ctx.roundRect(18, -108, 34, 40, 10);
      ctx.fill();
      ctx.stroke();
      // 躯干
      ctx.fillStyle = white ? '#fff' : '#b3122e';
      ctx.beginPath();
      ctx.roundRect(-44, -104, 88, 96, 14);
      ctx.fill();
      ctx.stroke();
      // 胸口核心
      const core = ctx.createRadialGradient(0, -60, 2, 0, -60, 22);
      core.addColorStop(0, '#ffe94d');
      core.addColorStop(.55, '#ff5a2b');
      core.addColorStop(1, '#7a0018');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, -60, 20, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 眼
      ctx.fillStyle = '#ffe94d';
      ctx.beginPath();
      ctx.ellipse(-18, -88, 9, 7, -0.15, 0, 7);
      ctx.ellipse(18, -88, 9, 7, 0.15, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.ellipse(-18, -88, 3.6, 5.5, 0, 0, 7);
      ctx.ellipse(18, -88, 3.6, 5.5, 0, 0, 7);
      ctx.fill();
      // 嘴
      ctx.strokeStyle = '#0b0b14';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, -72); ctx.lineTo(-8, -68); ctx.lineTo(0, -73); ctx.lineTo(8, -68); ctx.lineTo(22, -72);
      ctx.stroke();
      // 犄角
      ctx.fillStyle = white ? '#fff' : '#e8e3d3';
      outline(4);
      ctx.beginPath();
      ctx.moveTo(-30, -104); ctx.lineTo(-52, -128); ctx.lineTo(-22, -110);
      ctx.moveTo(30, -104); ctx.lineTo(52, -128); ctx.lineTo(22, -110);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
      // 名字（固定屏幕字号）
      if (m.name) {
        ctx.font = '900 17px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#0b0b14';
        ctx.fillStyle = '#ffe94d';
        ctx.strokeText(m.name, sx, sy - 140);
        ctx.fillText(m.name, sx, sy - 140);
      }
      return;
    }
    if (m.type === 3) {
      /* 吐酸液的远程怪 */
      const t = performance.now() / 320;
      const puff = (Math.sin(t) + 1) / 2;
      shadowAt(sx, sy, 19, 8);
      ctx.fillStyle = white ? '#ffffff' : '#3fa65f';
      outline(4);
      ctx.beginPath();
      ctx.ellipse(sx, sy - 20, 18, 21, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 背上的疙瘩
      ctx.fillStyle = white ? '#fff' : '#2f8a4d';
      ctx.beginPath();
      ctx.arc(sx - 9, sy - 34, 4.6, 0, 7);
      ctx.arc(sx + 8, sy - 36, 3.6, 0, 7);
      ctx.fill();
      // 大嘴一张一合
      ctx.fillStyle = '#20102a';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 12, 9, 4 + puff * 5, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 单眼
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 29, 8, 7, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(sx + 1, sy - 29, 3.4, 0, 7);
      ctx.fill();
    } else if (m.type === 1) {
      // 壮汉
      shadowAt(sx, sy, 28, 11);
      ctx.fillStyle = white ? '#ffffff' : '#d7263d';
      outline(4);
      ctx.beginPath();
      ctx.roundRect(sx - 24, sy - 52, 48, 52, 9);
      ctx.fill();
      ctx.stroke();
      // 眼睛
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx - 10, sy - 38, 7, 8, 0, 0, 7);
      ctx.ellipse(sx + 10, sy - 38, 7, 8, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(sx - 10, sy - 38, 3.4, 0, 7);
      ctx.arc(sx + 10, sy - 38, 3.4, 0, 7);
      ctx.fill();
      // 牙齿
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(sx - 14, sy - 20); ctx.lineTo(sx - 6, sy - 12); ctx.lineTo(sx - 14, sy - 20);
      ctx.moveTo(sx + 14, sy - 20); ctx.lineTo(sx + 6, sy - 12);
      ctx.fill();
    } else {
      shadowAt(sx, sy, 17, 7);
      ctx.fillStyle = white ? '#ffffff' : '#7b2cbf';
      outline(4);
      // 犄角
      ctx.beginPath();
      ctx.moveTo(sx - 13, sy - 30); ctx.lineTo(sx - 22, sy - 44); ctx.lineTo(sx - 6, sy - 34);
      ctx.moveTo(sx + 13, sy - 30); ctx.lineTo(sx + 22, sy - 44); ctx.lineTo(sx + 6, sy - 34);
      ctx.fill();
      ctx.stroke();
      // 身体
      ctx.beginPath();
      ctx.arc(sx, sy - 16, 17, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 眼睛
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx - 6, sy - 19, 5, 6, 0, 0, 7);
      ctx.ellipse(sx + 6, sy - 19, 5, 6, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(sx - 6, sy - 19, 2.2, 0, 7);
      ctx.arc(sx + 6, sy - 19, 2.2, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOrbs() {
    const t = performance.now() / 180;
    for (const o of orbs) {
      const sx = (o.x - cam.x) * Z + W / 2;
      const sy = (o.y - cam.y) * Z * YS + H / 2;
      const pulse = 1 + Math.sin(t + o.i) * 0.15;
      const r = 5.5 * pulse;
      /* 光晕用同心圆代替 shadowBlur，省一次高斯模糊 */
      ctx.fillStyle = 'rgba(25,167,206,.22)';
      ctx.beginPath();
      ctx.arc(sx, sy - 10, r + 6, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#8ef0ff';
      ctx.beginPath();
      ctx.arc(sx, sy - 10, r, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#0b0b14';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawChain(pts) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = w2s(pts[i].x, pts[i].y);
      if (i === 0) { ctx.moveTo(px, py - 24); continue; }
      const [qx, qy] = w2s(pts[i - 1].x, pts[i - 1].y);
      const mx = (qx + px) / 2 + (Math.random() - 0.5) * 24;
      const my = (qy + py) / 2 - 24 + (Math.random() - 0.5) * 24;
      ctx.lineTo(mx, my);
      ctx.lineTo(px, py - 24);
    }
  }

  function drawProjectiles() {
    for (const pr of PJ.values()) {
      const [sx, sy] = w2s(pr.x, pr.y);
      if (pr.kind === 0) {
        ctx.save();
        ctx.translate(sx, sy - 26);
        ctx.rotate(pr.spin || 0);
        ctx.fillStyle = '#e01e37';
        ctx.beginPath(); ctx.arc(0, 0, 20, 0, 7); ctx.fill();
        ctx.strokeStyle = '#0b0b14'; ctx.lineWidth = 4; ctx.stroke();
        ctx.fillStyle = '#f6f6f6';
        ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
        ctx.fillStyle = '#e01e37';
        ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill();
        ctx.fillStyle = '#19a7ce';
        ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffe94d';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? 2.4 : 5.4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (pr.kind === 2) {
        /* 追踪飞刀 */
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(pr.spin || 0);
        ctx.fillStyle = 'rgba(142,240,255,.30)';
        ctx.beginPath();
        ctx.ellipse(-12, 0, 16, 4, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#cfd8ff';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(2, -6);
        ctx.lineTo(-12, 0);
        ctx.lineTo(2, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(-18, -2.5, 8, 5);
        ctx.strokeRect(-18, -2.5, 8, 5);
        ctx.restore();
      } else {
        const a = pr.spin || 0;
        ctx.save();
        ctx.translate(sx, sy - 20);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(255,209,102,.35)';
        ctx.beginPath();
        ctx.ellipse(-14, 0, 18, 5, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#ffe94d';
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill();
        ctx.strokeStyle = '#0b0b14'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawMBullets() {
    for (const b of mbs) {
      const sx = (b.x - cam.x) * Z + W / 2;
      const sy = (b.y - cam.y) * Z * YS + H / 2;
      const small = b.k === 1;
      const rr = small ? 6 : 9;
      /* 敌方弹幕统一红色，好认 */
      ctx.fillStyle = 'rgba(255,46,99,.25)';
      ctx.beginPath();
      ctx.arc(sx, sy - 18, rr + 6, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#ff2e63';
      ctx.beginPath();
      ctx.arc(sx, sy - 18, rr, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#0b0b14';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ffe0e6';
      ctx.beginPath();
      ctx.arc(sx - 2.5, sy - 20.5, small ? 2.2 : 3.2, 0, 7);
      ctx.fill();
    }
  }

  function drawFx() {
    for (const e of fx) {
      const k = e.t / e.life;
      const [sx, sy] = w2s(e.x || 0, e.y || 0);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k);
      if (e.type === 'dmg') {
        ctx.font = `900 ${e.crit ? 26 : 19}px "Arial Black", "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#0b0b14';
        ctx.fillStyle = e.crit ? '#ffe94d' : '#fff';
        const yy = sy - 40 - k * 46;
        ctx.strokeText(e.text, sx, yy);
        ctx.fillText(e.text, sx, yy);
      } else if (e.type === 'word') {
        ctx.font = `900 ${e.big ? 34 : 24}px "Arial Black", "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#0b0b14';
        ctx.fillStyle = e.big ? '#ff4d6d' : '#ffe94d';
        const yy = sy - 60 - k * 40;
        const wob = Math.sin(k * 20) * 4;
        ctx.strokeText(e.text, sx + wob, yy);
        ctx.fillText(e.text, sx + wob, yy);
      } else if (e.type === 'slash') {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 6;
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy - 26, 52, -0.9 + k * 2, 0.9 + k * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffe94d';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (e.type === 'boom') {
        const r = (e.big ? 60 : 36) * (0.4 + k * 1.3);
        ctx.fillStyle = e.big ? '#ff9f43' : '#ffd166';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const rr = i % 2 ? r * 0.5 : r;
          ctx.lineTo(sx + Math.cos(a) * rr, sy - 18 + Math.sin(a) * rr * YS * 1.4);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 4;
        ctx.stroke();
      } else if (e.type === 'pickorb') {
        ctx.strokeStyle = '#8ef0ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy - 10, 10 + k * 22, 0, 7);
        ctx.stroke();
      } else if (e.type === 'hurtmark') {
        ctx.strokeStyle = '#ff4d6d';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sx - 14, sy - 40); ctx.lineTo(sx + 14, sy - 60);
        ctx.moveTo(sx + 14, sy - 40); ctx.lineTo(sx - 14, sy - 60);
        ctx.stroke();
      } else if (e.type === 'chain' && e.pts) {
        ctx.strokeStyle = 'rgba(142,240,255,.35)';
        ctx.lineWidth = 12;
        drawChain(e.pts);
        ctx.strokeStyle = '#8ef0ff';
        ctx.lineWidth = 4;
        drawChain(e.pts);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        drawChain(e.pts);
      } else if (e.type === 'throw') {
        ctx.strokeStyle = '#ffe94d';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sx, sy - 26, 18 + k * 26, 0, 7);
        ctx.stroke();
      } else if (e.type === 'shoot') {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = -0.6 + i * 0.3;
          const r0 = 18, r1 = 34;
          ctx.moveTo(sx + Math.cos(a) * r0, sy - 26 + Math.sin(a) * r0);
          ctx.lineTo(sx + Math.cos(a) * r1, sy - 26 + Math.sin(a) * r1);
        }
        ctx.stroke();
      } else if (e.type === 'flame') {
        const R = (e.r || 240) * Z * (0.75 + k * 0.35);
        ctx.translate(sx, sy - 26);
        ctx.rotate(e.a || 0);
        const g = ctx.createLinearGradient(0, 0, R, 0);
        g.addColorStop(0, 'rgba(255,233,77,.85)');
        g.addColorStop(0.45, 'rgba(255,159,67,.6)');
        g.addColorStop(1, 'rgba(240,0,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, -0.72, 0.72);
        ctx.closePath();
        ctx.fill();
      } else if (e.type === 'frost') {
        const r = (e.r || 190) * Z * (0.6 + k * 0.7);
        ctx.strokeStyle = 'rgba(142,240,255,.85)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 0.7, r * 0.7 * YS, 0, 0, 7);
        ctx.stroke();
      } else if (e.type === 'spit') {
        const r = 6 + k * 22;
        ctx.fillStyle = 'rgba(255,86,86,' + (0.55 * (1 - k)) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy - 20, r, 0, 7);
        ctx.fill();
      } else if (e.type === 'weapon') {
        const r = 26 + k * 60;
        ctx.strokeStyle = '#ffe94d';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(sx, sy - 28, r, 0, 7);
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy - 28, r * 0.7, 0, 7);
        ctx.stroke();
      } else if (e.type === 'roar') {
        const r = 46 + k * 150;
        ctx.strokeStyle = 'rgba(255,46,99,' + (1 - k).toFixed(2) + ')';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(sx, sy - 70, r, 0, 7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ================= 主循环 ================= */
  function stepEntities(dt) {
    /* interpTau 平时是 1/16，ping 超过 200ms 会放宽到 0.08~0.35，
       高延迟下快照不会一跳一跳地修正位置 */
    const k = 1 - Math.exp(-dt / interpTau);
    for (const e of P.values()) { e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; }
    for (const e of M.values()) { e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; }
    for (const e of PJ.values()) { e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; }
  }

  function stepFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      fx[i].t += dt;
      if (fx[i].t >= fx[i].life) fx.splice(i, 1);
    }
    if (fx.length > 160) fx.splice(0, fx.length - 160);
    if (hurtFlash > 0) hurtFlash = Math.max(0, hurtFlash - dt * 2.6);
  }

  /* 每帧都给每个单位 new 一个包装对象，200 怪时纯属白给 GC 压力，这里复用 */
  const actorPool = [];
  function collectActors() {
    let n = 0;
    for (const p of P.values()) {
      const a = actorPool[n] || (actorPool[n] = { y: 0, p: null, m: null });
      a.y = p.y; a.p = p; a.m = null; n++;
    }
    for (const m of M.values()) {
      const a = actorPool[n] || (actorPool[n] = { y: 0, p: null, m: null });
      a.y = m.y; a.p = null; a.m = m; n++;
    }
    actorPool.length = n;
    actorPool.sort((a, b) => a.y - b.y);
    return actorPool;
  }

  function drawBase() {
    ctx.fillStyle = '#0d0722';
    ctx.fillRect(0, 0, W, H);
    const [cx, cy] = w2s(0, 0);
    const R = 360;
    ctx.save();
    /* 平台底 */
    ctx.fillStyle = '#241647';
    ctx.beginPath();
    ctx.ellipse(cx, cy, R * Z, R * Z * YS, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = '#17e0c3';
    ctx.lineWidth = 4;
    ctx.stroke();
    /* 内圈纹路 */
    ctx.strokeStyle = 'rgba(23,224,195,.22)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, R * Z * 0.68, R * Z * YS * 0.68, 0, 0, 7);
    ctx.stroke();
    ctx.setLineDash([]);
    /* 一圈小灯 */
    const t = performance.now() / 1000;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.25;
      const lx = cx + Math.cos(a) * R * Z * 0.86;
      const ly = cy + Math.sin(a) * R * Z * YS * 0.86;
      const pulse = 0.5 + Math.sin(t * 2.4 + i * 1.3) * 0.5;
      ctx.fillStyle = 'rgba(255,233,77,' + (0.35 + pulse * 0.5).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(lx, ly, 3 + pulse * 2.5, 0, 7);
      ctx.fill();
    }
    ctx.restore();

    /* 玩家（脚下光圈） */
    const actors = collectActors();
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (!a.p) continue;
      const [sx, sy] = w2s(a.p.x, a.p.y);
      ctx.fillStyle = 'rgba(23,224,195,.22)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 32, 14, 0, 0, 7);
      ctx.fill();
      drawPlayer(a.p, a.p.id === myId);
    }
    if (hurtFlash > 0) {
      ctx.fillStyle = `rgba(240,0,60,${hurtFlash * 0.28})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function draw() {
    if (lastState && lastState.ph === 0) { drawBase(); return; }

    ctx.fillStyle = '#0d0722';
    ctx.fillRect(0, 0, W, H);

    drawGround();
    drawOrbs();

    const actors = collectActors();
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.p) drawPlayer(a.p, a.p.id === myId);
      else drawMonster(a.m);
    }

    drawProjectiles();
    drawMBullets();
    drawFx();

    // 自己的攻击范围提示
    const my = P.get(myId);
    if (my && my.alive && my.range) {
      const [sx, sy] = w2s(my.x, my.y);
      const rr = my.range;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.12)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.ellipse(sx, sy, rr * Z, rr * Z * YS, 0, 0, 7);
      ctx.stroke();
      ctx.restore();
    }

    if (hurtFlash > 0) {
      ctx.fillStyle = `rgba(240,0,60,${hurtFlash * 0.28})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastT) lastT = now;
    let dt = (now - lastT) / 1000;
    lastT = now;
    if (dt > 0.1) dt = 0.1;

    const my = P.get(myId);
    if (my) {
      let tx = my.x, ty = my.y;
      if (!my.alive) {
        /* 倒地观战：跟随最近的存活队友 */
        let best = null, bs = Infinity;
        for (const p of P.values()) {
          if (p.id === myId || !p.alive || !p.ig) continue;
          const dd = (p.x - my.x) * (p.x - my.x) + (p.y - my.y) * (p.y - my.y);
          if (dd < bs) { bs = dd; best = p; }
        }
        if (best) { tx = best.x; ty = best.y; } else { tx = cam.x; ty = cam.y; }
      }
      cam.x += (tx - cam.x) * (1 - Math.exp(-8 * dt));
      cam.y += (ty - cam.y) * (1 - Math.exp(-8 * dt));
    }

    /* 帧率：0.5 秒算一次，只有打开显示时才碰 DOM */
    fpsFrames++;
    fpsAcc += dt;
    if (fpsAcc >= 0.5) {
      const fps = Math.round(fpsFrames / fpsAcc);
      fpsFrames = 0;
      fpsAcc = 0;
      if (showFps) {
        const el = $('fps');
        if (el) el.textContent = fps + ' fps';
      }
    }

    tickPing(now);
    if (connected && joined && lastStateAt && now - lastStateAt > STALL_MS) {
      showBanner('stall', '服务器好像卡住了：十秒没收到消息了');
    }
    stepEntities(dt);
    stepFx(dt);
    sendInput();
    draw();
  }

  /* ================= 基地大厅 UI ================= */
  const UPDEFS = [
    { id: 'atk', name: '力量', ic: '⚔️', desc: '初始攻击 +2', max: 10, price: (lv) => 25 + 15 * lv },
    { id: 'hp', name: '体魄', ic: '🛡️', desc: '最大生命 +15', max: 10, price: (lv) => 25 + 15 * lv },
    { id: 'spd', name: '身法', ic: '👟', desc: '移速 +3%', max: 8, price: (lv) => 40 + 20 * lv },
    { id: 'range', name: '精研', ic: '🎯', desc: '攻击范围 +12', max: 8, price: (lv) => 30 + 15 * lv },
    { id: 'crit', name: '锋刃', ic: '💥', desc: '暴击率 +2%', max: 8, price: (lv) => 45 + 25 * lv },
    { id: 'cdmg', name: '重击', ic: '💢', desc: '暴击伤害 +0.1倍', max: 6, price: (lv) => 60 + 30 * lv },
  ];
  const MODEDEFS = [
    { id: 'standard', name: '标准', desc: 'Boss 每 10 关' },
    { id: 'horde', name: '狂潮', desc: 'Boss 每 5 关' },
    { id: 'onelife', name: '一命', desc: '无复活' },
  ];

  function isHost() { return hub ? hub.hostId === myId : false; }

  function renderHub() {
    if (!joined || !meta) return;
    const hb = $('hub');
    if (!hb) return;
    $('hubName').textContent = myUser || '';
    $('hubCores').textContent = '晶核 ' + (meta.cores || 0);
    $('hubTotal').textContent = '累计 ' + (meta.totalCores || 0);
    $('hubBest').textContent = '最佳 ' + (meta.bestStage || 0) + ' 关';

    const box = $('upgrades');
    box.innerHTML = '';
    const up = meta.up || {};
    for (const d of UPDEFS) {
      const lv = up[d.id] || 0;
      const full = lv >= d.max;
      const cost = d.price(lv);
      const can = !full && (meta.cores || 0) >= cost;
      const row = document.createElement('div');
      row.className = 'uprow' + (can ? '' : ' off');
      row.innerHTML = '<span class="ic">' + d.ic + '</span>' +
        '<div class="uptxt"><b>' + d.name + '</b><em>' + d.desc + '</em></div>' +
        '<div class="upctl"><span>Lv.' + lv + '/' + d.max + '</span>' +
        '<button class="buy"' + (can ? '' : ' disabled') + '>' + (full ? '已满级' : cost + '晶核') + '</button></div>';
      const btn = row.querySelector('.buy');
      btn.onclick = () => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'meta:buy', id: d.id })); };
      box.appendChild(row);
    }

    const mbox = $('modes');
    mbox.innerHTML = '';
    const cur = hub ? hub.mode : null;
    for (const md of MODEDEFS) {
      const b = document.createElement('button');
      b.className = 'mode' + (cur === md.id ? ' on' : '');
      b.textContent = md.name;
      b.title = md.desc;
      b.onclick = () => {
        if (!isHost()) { toast('房主决定模式'); return; }
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'mode', mode: md.id }));
      };
      mbox.appendChild(b);
    }

    const me = P.get(myId);
    const ready = hub && hub.readyMap ? !!hub.readyMap[myId] : !!(me && me.ready);
    const rb = $('readyBtn');
    rb.textContent = ready ? '取消准备' : '准备';
    rb.disabled = !cur;
    const hint = $('modeHint');
    if (!cur) hint.textContent = '先选模式';
    else if (isHost()) hint.textContent = '当前模式：' + (MODEDEFS.find(m => m.id === cur) || {}).name + (ready ? '（已准备，等其他人）' : '');
    else hint.textContent = '房主选模式，等 TA 开始';
  }

  function onRunover(s) {
    $('deadnote').classList.add('hidden');
    $('roStage').textContent = s.stage;
    $('roKills').textContent = s.kills;
    $('roBoss').textContent = s.bossKills;
    $('roCores').textContent = '+' + s.cores;
    $('roTotal').textContent = s.totalCores;
    $('runover').classList.remove('hidden');
    setInputLock(true);
  }

  /* ================= 视野缩放 ================= */
  function applyZoom(v) {
    Z = Math.min(Z_MAX, Math.max(Z_MIN, v));
    try { localStorage.setItem(ZOOM_KEY, String(Z)); } catch (e) {}
    const el = $('zoomval');
    if (el) el.textContent = Z.toFixed(2) + '×';
    const sl = $('zoomslider');
    if (sl && document.activeElement !== sl) sl.value = Z;
  }

  let inputLock = false;
  function setInputLock(on) { inputLock = on; }

  /* 启动时读视野存档；默认值依赖 IS_TOUCH，所以放在 initTouch() 之后调 */
  function initZoom() {
    let saved = null;
    try { saved = parseFloat(localStorage.getItem(ZOOM_KEY)); } catch (e) { saved = null; }
    if (saved && saved >= Z_MIN && saved <= Z_MAX) applyZoom(saved);
    else applyZoom(IS_TOUCH ? Z_DEF_TOUCH : Z_DEF_DESK);
  }

  /* ================= 启动 ================= */
  function boot() {
    resize();
    makeHalftone();
    initTouch();
    checkOrientation();
    restoreMute();
    showUrl();
    initZoom();
    requestAnimationFrame(frame);

    const copyBtn = $('copybtn');
    if (copyBtn) copyBtn.addEventListener('click', copyUrl);
    const muteBtn = $('mutebtn');
    if (muteBtn) muteBtn.addEventListener('click', toggleMute);
    const pauseUrlEl = $('pauseurl');
    if (pauseUrlEl) pauseUrlEl.addEventListener('click', copyUrl);

    /* 登录 / 注册 */
    const tabLogin = $('tabLogin'), tabReg = $('tabReg');
    const userEl = $('user'), passEl = $('pass');
    const loginBtn = $('loginBtn');
    function setTab(m) {
      authMode = m;
      if (tabLogin) tabLogin.classList.toggle('on', m === 'login');
      if (tabReg) tabReg.classList.toggle('on', m === 'register');
      setLoginErr('');
      if (loginBtn) loginBtn.textContent = m === 'login' ? '进入' : '注册并进入';
    }
    if (tabLogin) tabLogin.addEventListener('click', () => setTab('login'));
    if (tabReg) tabReg.addEventListener('click', () => setTab('register'));
    const doAuth = () => {
      const user = (userEl.value || '').trim();
      const pass = passEl.value || '';
      if (!ws || ws.readyState !== 1) { setLoginErr('连不上服务器'); return; }
      if (user.length < 2 || user.length > 16) { setLoginErr('用户名需 2~16 位'); return; }
      if (pass.length < 4 || pass.length > 32) { setLoginErr('密码需 4~32 位'); return; }
      setLoginErr('');
      loginBtn.disabled = true;
      loginBtn.textContent = '连接中…';
      try { ws.send(JSON.stringify({ t: 'auth', mode: authMode, user, pass })); } catch (e) {}
    };
    if (loginBtn) loginBtn.addEventListener('click', doAuth);
    if (userEl) userEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAuth(); });
    if (passEl) passEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAuth(); });

    /* 结算面板按钮 */
    const roBack = $('roBack'), roAgain = $('roAgain');
    if (roBack) roBack.addEventListener('click', () => {
      $('runover').classList.add('hidden');
      setInputLock(false);
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'restart' }));
    });
    if (roAgain) roAgain.addEventListener('click', () => {
      $('runover').classList.add('hidden');
      setInputLock(false);
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ t: 'restart' }));
        setTimeout(() => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'ready', on: true })); }, 300);
      }
    });

    /* 准备按钮 */
    const rb = $('readyBtn');
    if (rb) rb.addEventListener('click', () => {
      const me = P.get(myId);
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'ready', on: !(me && me.ready) }));
    });

    /* 设置（视野） */
    const setbtn = $('setbtn');
    if (setbtn) setbtn.addEventListener('click', () => $('setbox').classList.toggle('hidden'));
    const zoomSlider = $('zoomslider');
    if (zoomSlider) zoomSlider.addEventListener('input', (e) => applyZoom(parseFloat(e.target.value)));
    const zoomReset = $('zoomreset');
    if (zoomReset) zoomReset.addEventListener('click', () => applyZoom(IS_TOUCH ? Z_DEF_TOUCH : Z_DEF_DESK));
    const setclose = $('setclose');
    if (setclose) setclose.addEventListener('click', () => $('setbox').classList.add('hidden'));
    document.addEventListener('click', (e) => {
      const box = $('setbox');
      if (box && !box.classList.contains('hidden') && e.target && !e.target.closest('#setbox') && !e.target.closest('#setbtn')) {
        box.classList.add('hidden');
      }
    });

    window.addEventListener('resize', () => { resize(); makeHalftone(); checkOrientation(); });
    toast(IS_TOUCH ? '左下摇杆走动，右下暂停，攻击是自动的' : '按 WASD 或方向键移动，攻击是自动的');

    connect();
  }

  boot();
})();
