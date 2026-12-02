'use strict';
(() => {
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const $ = (id) => document.getElementById(id);

  const COLORS = ['#19c3ff', '#ff5db1', '#ffe94d', '#5bff9d', '#ff9f43', '#b06bff'];
  const WORD = ['BAM!', 'POW!', 'WHAM!', 'KRAK!', 'THWACK!', 'BOOM!'];
  const WICONS = { shield: '🛡️', chain: '⚡', burst: '🔫', flame: '🔥', frost: '❄️', dagger: '🗡️', ice: '🧊', boom: '🪃', orbit: '💫', mine: '💣', blood: '🩸', turret: '🔫', blade: '🗡️', crossbow: '🏹', hammer: '🔨', fang: '🐍', beam: '☀️', spike: '❄️' };
  const WNAME = { shield: '回旋盾', chain: '闪电链', burst: '三连发', flame: '喷火', frost: '冰霜圈', dagger: '追踪飞刀', ice: '冰锥箭', boom: '回旋镖', orbit: '环刃', mine: '感应地雷', blood: '血刃', turret: '哨戒炮台', blade: '剑刃回旋', crossbow: '穿心弩', hammer: '重力锤', fang: '毒牙刃', beam: '圣光射线', spike: '寒冰尖刺' };
  const SKILL_ICONS = { storm: '🧲', meteor: '☄️', venom: '☠️', freeze: '🧊', heal: '💚', rage: '🔥', quake: '🌋', fireball: '💥', blackhole: '🕳️', judge: '⚡', slowmo: '🕰️', shockwave: '💫', web: '🕸️', clone: '👥', aegis: '🛡️', thorns: '🌵', horn: '📯', beacon: '🕯️' };
  const SKILL_NAMES = { storm: '磁暴', meteor: '陨石', venom: '毒雾瓶', freeze: '冰封', heal: '回春', rage: '血怒', quake: '裂地突刺', fireball: '爆裂火球', blackhole: '真空黑洞', judge: '裁决闪电', slowmo: '时间凝滞', shockwave: '震荡波', web: '蛛网牢笼', clone: '镜像分身', aegis: '圣盾庇护', thorns: '荆棘反伤', horn: '集结号角', beacon: '复活信标' };

  /* 装备 mirror（局内快照只发 uid/gid/q，客户端据此拼名字/品质/套装） */
  const GEAR_CN = {
    g_head_lava:{slot:'head',set:'lava',name:'炎冠',mods:{crit:0.08}}, g_head_frost:{slot:'head',set:'frost',name:'霜语兜帽',mods:{range:30}}, g_head_wild:{slot:'head',set:'wild',name:'猎手兜帽',mods:{range:30}}, g_head_void:{slot:'head',set:'void',name:'虚空眼罩',mods:{crit:0.08}}, g_head_bone:{slot:'head',set:'bone',name:'颅骨盔',mods:{crit:0.08}}, g_head_royal:{slot:'head',set:'royal',name:'王冠',mods:{range:30}},
    g_chest_lava:{slot:'chest',set:'lava',name:'熔壳',mods:{hp:20}}, g_chest_frost:{slot:'chest',set:'frost',name:'冰鳞甲',mods:{hp:20}}, g_chest_wild:{slot:'chest',set:'wild',name:'猎手皮甲',mods:{hp:20}}, g_chest_void:{slot:'chest',set:'void',name:'虚空长袍',mods:{hp:20}}, g_chest_bone:{slot:'chest',set:'bone',name:'肋骨甲',mods:{hp:20}}, g_chest_royal:{slot:'chest',set:'royal',name:'王庭胸甲',mods:{hp:20}},
    g_boots_lava:{slot:'boots',set:'lava',name:'熔足',mods:{spd:0.06}}, g_boots_frost:{slot:'boots',set:'frost',name:'霜履',mods:{spd:0.06}}, g_boots_wild:{slot:'boots',set:'wild',name:'猎手长靴',mods:{atk:0.10}}, g_boots_void:{slot:'boots',set:'void',name:'虚空步履',mods:{spd:0.06}}, g_boots_bone:{slot:'boots',set:'bone',name:'骨足',mods:{atk:0.10}}, g_boots_royal:{slot:'boots',set:'royal',name:'王庭靴',mods:{spd:0.06}},
    g_neck_lava:{slot:'neck',set:'lava',name:'熔链',mods:{cd:0.08}}, g_neck_frost:{slot:'neck',set:'frost',name:'霜语吊坠',mods:{cd:0.08}}, g_neck_wild:{slot:'neck',set:'wild',name:'猎手护符',mods:{cd:0.08}}, g_neck_void:{slot:'neck',set:'void',name:'虚空坠饰',mods:{cd:0.08}}, g_neck_bone:{slot:'neck',set:'bone',name:'骨链',mods:{cd:0.08}}, g_neck_royal:{slot:'neck',set:'royal',name:'王庭项链',mods:{cd:0.08}},
    g_gloves_lava:{slot:'gloves',set:'lava',name:'熔拳',mods:{dmg:0.08}}, g_gloves_frost:{slot:'gloves',set:'frost',name:'霜握',mods:{cdmg:0.25}}, g_gloves_wild:{slot:'gloves',set:'wild',name:'猎手手套',mods:{dmg:0.08}}, g_gloves_void:{slot:'gloves',set:'void',name:'虚空手甲',mods:{cdmg:0.25}}, g_gloves_bone:{slot:'gloves',set:'bone',name:'骨爪',mods:{dmg:0.08}}, g_gloves_royal:{slot:'gloves',set:'royal',name:'王庭手套',mods:{cdmg:0.25}},
    g_relic_lava:{slot:'relic',set:'lava',name:'熔心',mods:{core:0.10}}, g_relic_frost:{slot:'relic',set:'frost',name:'霜核',mods:{exp:0.10}}, g_relic_wild:{slot:'relic',set:'wild',name:'猎手徽记',mods:{exp:0.10}}, g_relic_void:{slot:'relic',set:'void',name:'虚空之瞳',mods:{core:0.10}}, g_relic_bone:{slot:'relic',set:'bone',name:'亡者骨灰',mods:{exp:0.10}}, g_relic_royal:{slot:'relic',set:'royal',name:'王庭圣杯',mods:{core:0.10}},
  };
  const SET_CN = {
    lava: { name: '熔岩之誓', color: '#ff7a3d', tiers: [[2, '伤害 +8%', { dmg: 0.08 }], [4, '灼烧伤害 ×1.25', { burn: 0.25 }], [6, '暴击率 +15%', { crit: 0.15 }]] },
    frost: { name: '霜语行者', color: '#8ef0ff', tiers: [[2, '减速时长 +20%', { slowT: 0.20 }], [4, '被减速的怪受伤 +10%', { frostDmg: 0.10 }], [6, '冰冻效果 +1s', { freezeAdd: 1 }]] },
    wild: { name: '荒野猎手', color: '#5bff9d', tiers: [[2, '移速 +8%', { spd: 0.08 }], [4, '攻速 +12%', { atk: 0.12 }], [6, '射程 +15%', { range: 0.15 }]] },
    void: { name: '虚空低语', color: '#b48cff', tiers: [[2, '技能冷却 -10%', { cd: 0.10 }], [4, '技能伤害 +20%', { skillDmg: 0.20 }], [6, '每 20 秒随机刷一次三选一', { gift: 1 }]] },
    bone: { name: '亡者遗骨', color: '#cfd4e0', tiers: [[2, '最大生命 +12%', { maxHpMul: 0.12 }], [4, '受击回血 2%/次', { healOnHit: 0.02 }], [6, '清关复活 +20 个百分点', { reviveAdd: 0.20 }]] },
    royal: { name: '王庭圣物', color: '#ffcf4d', tiers: [[2, '经验 +15%', { exp: 0.15 }], [4, '晶核 +15%', { core: 0.15 }], [6, '清点多一次刷新', { reroll: 1 }]] },
  };
  const Q_CN = { white:'白', green:'绿', blue:'蓝', purple:'紫', gold:'金', red:'红' };
  const Q_COLOR = { white:'#cfd4e0', green:'#5fdc7a', blue:'#4fa8ff', purple:'#b46bff', gold:'#ffcf4d', red:'#ff5a5a' };
  const Q_MUL = { white:1, green:1.2, blue:1.45, purple:1.75, gold:2.15, red:2.6 };
  const Q_PRICE = { white:5, green:12, blue:30, purple:80, gold:200, red:500 };
  const SLOT_CN = { head:'头', chest:'胸甲', boots:'鞋子', neck:'项链', gloves:'手套', relic:'圣遗物' };
  const SLOT_ORDER = ['head', 'chest', 'boots', 'neck', 'gloves', 'relic'];
  const MOD_CN = { dmg:'伤害', atk:'攻速', spd:'移速', cd:'技能冷却', crit:'暴击率', cdmg:'暴击伤害', range:'射程', hp:'最大生命', exp:'经验', core:'晶核', leech:'击杀回血' };
  function gearDescCn(gid, q) {
    const def = GEAR_CN[gid];
    if (!def) return '';
    const mul = Q_MUL[q] || 1;
    const parts = [];
    for (const k in def.mods) {
      const v = def.mods[k] * mul;
      if (k === 'range' || k === 'hp') parts.push(MOD_CN[k] + ' +' + Math.round(v));
      else if (k === 'cdmg') parts.push(MOD_CN[k] + ' +' + (Math.round(v * 100) / 100) + ' 倍');
      else parts.push(MOD_CN[k] + ' +' + (Math.round(v * 1000) / 10) + '%');
    }
    return parts.join(' · ');
  }
  /* 词条列表 → 一行展示文案（服务端下发的 affix 里带 cn/k/v） */
  function affixText(a) {
    return (a || []).map(x => {
      const v = x.v;
      if (x.k === 'range' || x.k === 'hp') return x.cn + ' +' + Math.round(v);
      if (x.k === 'cdmg') return x.cn + ' +' + (Math.round(v * 100) / 100) + ' 倍';
      return x.cn + ' +' + (Math.round(v * 1000) / 10) + '%';
    }).join(' · ');
  }

  /* 五张主线图：客户端只关心名字、两色、强调色（服务端另有一份完整表） */
  const MAP_PALETTE = {
    1: { name: '锈铁城郊', bg: ['#241647', '#1b1033'], accent: '#ffe94d' },
    2: { name: '冻雾矿坑', bg: ['#16283a', '#0d1a26'], accent: '#8ef0ff' },
    3: { name: '熔血裂谷', bg: ['#2e1414', '#1b0b0b'], accent: '#ff7a3d' },
    4: { name: '虚空王座', bg: ['#1a0f2b', '#0c0716'], accent: '#b48cff' },
    5: { name: '余烬天穹', bg: ['#2a1a1f', '#140a10'], accent: '#ff9ad5' },
  };
  function hexToRgba(hex, a) {
    const h = String(hex).replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  }
  function mapInfoOf(st) {
    const idx = Math.max(1, Math.min(5, Math.ceil(st / 10)));
    return { idx, name: (MAP_PALETTE[idx] || {}).name || '', inner: st - (idx - 1) * 10 };
  }

  let Z = 1.15;
  const Z_MIN = 0.6, Z_MAX = 1.7, Z_DEF_TOUCH = 0.85, Z_DEF_DESK = 1.15;
  const YS = 0.8;          // y 轴压缩，形成 2.5D 斜度
  const cam = { x: 0, y: 0 };

  let W = 0, H = 0, DPR = 1;
  let halftone = null;

  let ws = null, myId = 0, world = 1600;
  let joined = false, connected = false;
  let lastState = null;
  let authed = false;
  let myUser = '';
  let meta = null;          // {cores,totalCores,up,bestStage,bestKills,runs}
  let hub = null;           // {phase,mode,readyMap,hostId,canPick,maps,mapIdx}
  let stateMp = 1;          // 服务端 snapshot.mp（当前图下标）
  let stateMode = '';       // 服务端 snapshot.md（当前模式）
  let runover = null;
  let DEFS = { w: {}, k: {} };   // 服务端 welcome 时下发的武器/技能图鉴（名称、上限、各等级效果）
  let gearInv = null;       // {bag,worn,cores,cap,insured,claims} 基地装备库快照
  let gearTab = 'char';     // 'char' | 'bag'
  let gearSel = null;       // 装备库里选中的 uid
  let gearFSlot = '';       // 装备库筛选：部位
  let gearFQual = '';       // 装备库筛选：品质
  let fuseSel = [];         // 合成材料已勾选的 uid（0~3 件）
  let gearErrT = 0;
  let authMode = 'login';
  let loginShown = false;
  let hurtFlash = 0;
  let eliteBannerT = 0;  // 精英击杀飘字剩余秒数（屏幕上方 1/4 处，非 toast）
  let lastT = 0;
  let lastSent = 0;
  let lastHud = 0;
  let panelOpen = false;
  let panelKey = '';
  let gearSig = '';          // 装备/掉落的状态指纹，仅在其变化时局部重绘
  let lastGear = [];         // 上一次渲染时六格所穿装备（用于判断哪个槽位播放弹跳动画）
  let waiting = false;

  const VER = 'v0.16.0';
  const BASE_TAU = 1 / 16;      // 插值时间常数基准，原为硬编码的 16
  let interpTau = BASE_TAU;
  let pingMs = 0, lastPingAt = 0;
  let showFps = false, fpsFrames = 0, fpsAcc = 0;
  const touchVec = { x: 0, y: 0 };
  const MUTE_KEY = 'rogue.muted';
  const VOL_KEY = 'rogue.vol';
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
    } catch (e) { /* 上报逻辑本身不得导致页面崩溃 */ }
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
  let hzArr = [];      // 场地环境元素快照
  let pudArr = [];     // 持续地面圈快照（毒池/绽放/余震/灰烬领域/地雷火）
  const fx = [];
  const ground = [];       // 地面持续实体：地雷/炮台/毒池/陨石预警（不进快照，靠事件维护）
  let freezeFlash = 0;     // 冰封全屏滤镜剩余秒
  const rageFlash = new Map();  // pid -> 血怒结束时间戳(performance.now 基准)
  const keys = Object.create(null);

  /* ================= 画布 ================= */
  function resize() {
    /* 高分屏按 1.5 倍绘制，更高倍率会以帧率换取像素密度 */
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

/* 角色凭证：存于 localStorage，断线重连或关闭页面后重新进入仍为同一角色 */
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
    /* 隐私模式无法存储，仅供本次会话临时使用 */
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
    } else if (s.t === 'defs') {
      DEFS = { w: s.w || {}, k: s.k || {} };
    } else if (s.t === 'meta') {
      meta = s; renderHub();
    } else if (s.t === 'hub') {
      hub = s; renderHub();
      $('hub').classList.toggle('hidden', s.phase !== 'hub');
      document.body.classList.toggle('hub', s.phase === 'hub');
      if (s.phase !== 'hub') closeGearPanel();   /* 开局后收起装备面板，避免覆盖局内界面 */
    } else if (s.t === 'runover') {
      runover = s; onRunover(s);
    } else if (s.t === 'meta:err') {
      toast(s.msg || '操作失败'); renderHub();
    } else if (s.t === 'map:err') {
      toast(s.msg || '换图失败'); renderHub();
    } else if (s.t === 'gear:inv') {
      gearInv = s; renderGearPanel();
    } else if (s.t === 'gear:back') {
      toast('回保到期，' + ((s.items || []).length) + ' 件装备已还回装备库');
    } else if (s.t === 'gear:err') {
      toast(s.msg || '装备操作失败');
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
  if (s.token) setToken(s.token);   /* 换设备：通过账号 lastToken 接管同一角色 */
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
  if (s.token) setToken(s.token);   /* 服务端首次进入时下发 token，需保存；重连/换设备时据此识别该角色 */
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

  /* 1s / 2s / 4s / 8s，上限 8s。重连后仍用原昵称 join。
     服务端会下发新 id 并清空等级，此行为可接受。*/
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
  /* 掉线时在顶部显示提示条，不使用居中遮罩遮挡视野；隧道断线时玩家仍在跑图 */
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
    /* 延迟高时延长插值时间，避免快照突跳 */
    interpTau = pingMs > 200
      ? Math.max(0.08, Math.min(0.35, pingMs / 1000 + 0.06))
      : BASE_TAU;
    const el = $('pingtxt');
    if (el) el.textContent = 'ping ' + pingMs + 'ms';
  }

  function tickPing(now) {
    if (now - lastPingAt < 1000) return;
    /* 未进入战场时暂不发送，但不得占用节流时间戳，否则进场后需再等待一秒 */
    if (!ws || ws.readyState !== 1 || !joined) return;
    lastPingAt = now;
    try { ws.send(JSON.stringify({ t: 'ping', ts: Date.now() })); } catch (e) { /* 断线时忽略 */ }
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
    /* 图下标变化 + 局内 + 非狂潮 → 进入新图时显示 toast（狂潮没有图边界） */
    const prevMp = stateMp;
    stateMp = s.mp || 1;
    stateMode = s.md || '';
    if (stateMp !== prevMp && (s.ph || 0) === 1 && stateMode !== 'horde') {
      const mpDef = MAP_PALETTE[stateMp];
      if (mpDef) toast('进入 ' + mpDef.name);
    }
    const seenP = new Set();
    for (const p of s.p) {
      seenP.add(p.i);
      const patch = {
        name: p.n, hp: p.h, maxHp: p.mh, exp: p.e, need: p.ne,
        lv: p.lv, alive: p.a, up: p.up, kills: p.k, flash: p.f,
        dmg: p.d, speed: p.s, range: p.rg,
        crit: p.cr || 0, critMul: p.cm || 2, atkSpeed: p.at || 0, clearT: p.ct || 0,
        dmgTakenMul: p.dm || 1, cdMul: p.cd || 1, leech: p.lc || 0,
        stage: p.st || 1, stageKills: p.sk || 0, stageNeed: p.skn || 10,
      intermission: !!p.im, pending: p.pd || 0, pendingTotal: p.pdt || 0,
      rerolls: p.rr || 0, paused: !!p.pz,
      weapons: p.wp || {}, ev: p.ev || {}, kl: p.kl || {}, kc: p.kc || {},
      bossStage: !!p.bs, host: p.hd === 1, ready: p.rdy === 1,
      dn: p.dn || 0, rp: p.rp || 0, by: p.by || 0, el: p.el || 0,
      ig: p.ig === 1, stageExp: p.se || 0,
      gr: p.gr || [], gs: p.gs || {}, gd: p.gd || [], gt: p.gt || 0,
      };
      /* 卡面仅在版本号变化的那一帧整块发送；其余帧沿用上一份，避免每帧重复推送文案 */
      if (p.ofv !== undefined) {
        const cur = P.get(p.i);
        if (!cur || cur.offerVer !== p.ofv) {
          patch.offers = { w: p.ofw || [], s: p.ofs || [], p: p.ofp || [] };
          patch.offerVer = p.ofv;
        }
      }
      upsert(P, p.i, p.x, p.y, patch);
    }
    for (const id of [...P.keys()]) if (!seenP.has(id)) P.delete(id);

    const seenM = new Set();
    for (const m of s.m) {
      seenM.add(m.i);
      upsert(M, m.i, m.x, m.y, { hp: m.hp, maxHp: m.mh || m.hp, type: m.type, name: m.nm || '', flash: m.f, fuse: m.fu || 0, au: m.au || '', ar: m.ar || 0, tr: m.tr || 0 });
    }
    for (const id of [...M.keys()]) if (!seenM.has(id)) M.delete(id);

    mbs = s.mbs || [];

    if (s.hz) hzArr = s.hz;    // 服务端只在危险区变化时才带 hz，其余帧沿用旧值
    pudArr = s.pd || [];

    orbs = s.o || [];

    const seenJ = new Set();
    for (const j of s.pr || []) {
      seenJ.add(j.i);
      upsert(PJ, j.i, j.x, j.y, { kind: j.k, spin: j.a });
    }
    for (const id of [...PJ.keys()]) if (!seenJ.has(id)) PJ.delete(id);

    if (s.ef) for (const e of s.ef) onEffect(e);

    /* 有人暂停 → 全局暂停：顶部显示提示；自己暂停时显示自己的暂停框，不重复显示 */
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
        let nearest = null, bd = Infinity;
        for (const p of alive) {
          const dd = (p.x - my.x) * (p.x - my.x) + (p.y - my.y) * (p.y - my.y);
          if (dd < bd) { bd = dd; nearest = p; }
        }
        const txt = onelife ? '倒地 · 本局出局，等队友打完' : '等待救援';
        const hint = nearest ? '<br><small>最近队友：' + esc(nearest.name) + '</small>' : '<br><small>没有队友能拉你</small>';
        $('deadnote').innerHTML = txt + hint;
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
        fx.push({ type: 'boom', x: e.x, y: e.y, big: e.big, orange: e.orange, t: 0, life: 0.42 });
        fx.push({
          type: 'word', x: e.x, y: e.y, text: e.big ? 'KABOOM!' : WORD[(Math.random() * WORD.length) | 0],
          big: e.big, t: 0, life: 0.7,
        });
        break;
      case 'phase':
        fx.push({ type: 'phase', x: e.x, y: e.y, t: 0, life: 0.4 });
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
        if (e.help) {
          fx.push({ type: 'word', x: e.x, y: e.y, text: '已救援', big: false, t: 0, life: 0.8 });
          fx.push({ type: 'revivecross', x: e.x, y: e.y, t: 0, life: 0.6 });
        } else {
          if (e.id === myId) toast('复活 +' + (e.exp || 0) + ' 经验');
          fx.push({ type: 'word', x: e.x, y: e.y, text: '复活!', big: false, t: 0, life: 0.7 });
        }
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
      case 'evolve':
        toast('⚡ ' + (WNAME[e.wid] || e.wid) + ' 进化');
        fx.push({ type: 'evolve', x: e.x, y: e.y, wid: e.wid, t: 0, life: 1 });
        break;
      case 'elite':
        eliteBannerT = 1.2;
        break;
      case 'slam':
        fx.push({ type: 'slam', x: e.x, y: e.y, r: e.r || 150, t: 0, life: 0.4 });
        break;
      case 'gear':
        fx.push({ type: 'gearing', x: e.x, y: e.y, gid: e.gid, t: 0, life: 0.6 });
        break;
      case 'flame':
        fx.push({ type: 'flame', x: e.x, y: e.y, a: e.a || 0, r: e.r, full: e.full || 0, t: 0, life: 0.22 });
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
      case 'skill':
        toast('学到技能：' + (SKILL_NAMES[e.sid] || e.sid));
        break;
      case 'storm':
        fx.push({ type: 'storm', x: e.x, y: e.y, r: e.r, pts: e.pts, t: 0, life: 0.4 });
        break;
      case 'meteorwarn':
        ground.push({ type: 'meteorwarn', id: e.id, x: e.x, y: e.y, r: e.r, t: 0, life: 0.8 });
        break;
      case 'meteor':
        for (let i = ground.length - 1; i >= 0; i--) if (ground[i].type === 'meteorwarn' && ground[i].id === e.id) ground.splice(i, 1);
        fx.push({ type: 'meteor', x: e.x, y: e.y, r: e.r, t: 0, life: 0.5 });
        break;
      case 'venom':
        ground.push({ type: 'puddle', id: e.id, x: e.x, y: e.y, r: e.r, t: 0, life: 4 });
        break;
      case 'freeze':
        freezeFlash = e.dur || 1.2;
        break;
      case 'heal':
        fx.push({ type: 'heal', x: e.x, y: e.y, t: 0, life: 0.8 });
        break;
      case 'rage':
        rageFlash.set(e.id, performance.now() + 8000);
        break;
      case 'mine':
        ground.push({ type: 'mine', id: e.id, x: e.x, y: e.y, t: 0, life: 12 });
        break;
      case 'mineboom':
        for (let i = ground.length - 1; i >= 0; i--) if (ground[i].type === 'mine' && ground[i].id === e.id) ground.splice(i, 1);
        fx.push({ type: 'boom', x: e.x, y: e.y, big: false, t: 0, life: 0.42 });
        break;
      case 'turret':
        /* 双生炮台一次放置两座：仅替换同 id 的炮台，不得清除另一座 */
        for (let i = ground.length - 1; i >= 0; i--) if (ground[i].type === 'turret' && ground[i].id === e.id) ground.splice(i, 1);
        ground.push({ type: 'turret', id: e.id, x: e.x, y: e.y, t: 0, life: 8, ang: 0 });
        break;
      case 'turretshoot':
        /* 两座炮台分别瞄准：按 id 查找对应炮台 */
        const tu = ground.find(g => g.type === 'turret' && g.id === e.id) || ground.find(g => g.type === 'turret');
        if (tu) tu.ang = Math.atan2(e.ty - e.y, e.tx - e.x);
        fx.push({ type: 'turretshoot', x: e.x, y: e.y, tx: e.tx, ty: e.ty, t: 0, life: 0.18 });
        break;
      case 'iceshatter':
        /* 裂霜棱镜：冰蓝扩散环 + 短冰刺 */
        fx.push({ type: 'iceshatter', x: e.x, y: e.y, r: e.r || 90, t: 0, life: 0.38 });
        break;
      case 'minefire':
        /* 连锁爆破留下的火圈：橙红半透明，呼吸效果由绘制时的 sin 驱动 */
        ground.push({ type: 'minefire', x: e.x, y: e.y, r: e.r || 90, t: 0, life: e.life || 2 });
        break;
      case 'bloodheal':
        /* 噬血之刃回血：绿色加号飘字 */
        fx.push({ type: 'bloodheal', x: e.x, y: e.y, t: 0, life: 0.6 });
        break;
      case 'blood':
        fx.push({ type: 'blood', x: e.x, y: e.y, t: 0, life: 0.3 });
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
    let stageText;
    if (stateMode === 'horde') {
      /* 狂潮没有图边界，仍显示「第 N 关」 */
      stageText = ct > 0
        ? '第 ' + my.stage + ' 关　已清空　' + ct.toFixed(1) + 's 后结算'
        : my.bossStage
          ? '第 ' + my.stage + ' 关　BOSS 战'
          : '第 ' + my.stage + ' 关　击杀 ' + Math.min(my.stageKills, my.stageNeed) + ' / ' + my.stageNeed;
    } else {
      const info = mapInfoOf(my.stage);
      const label = info.name + ' · ' + info.inner + ' / 10';
      stageText = ct > 0
        ? label + '　已清空　' + ct.toFixed(1) + 's 后结算'
        : my.bossStage
          ? label + '　BOSS 战'
          : label + '　击杀 ' + Math.min(my.stageKills, my.stageNeed) + ' / ' + my.stageNeed;
    }
    $('stagebox').textContent = stageText;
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
    const critPct = Math.min(1, my.crit || 0) * 100;
    const critOver = Math.max(0, (my.crit || 0) - 1);
    const critHtml = '💥 暴击 <b>' + Math.round(critPct) + '%</b>' +
      (critOver > 0.001 ? '<b> +' + (critOver * 25).toFixed(1) + '%</b>' : '');
    const redPct = Math.max(0, Math.round((1 - (my.dmgTakenMul || 1)) * 100));
    const cdCut = Math.max(0, Math.round((1 - (my.cdMul || 1)) * 100));
    $('attrs').innerHTML =
      '<span>⚔ 攻击 <b>' + my.dmg + '</b></span>' +
      '<span>' + critHtml + '</span>' +
      '<span>💢 暴伤 <b>×' + (Math.round((my.critMul || 2) * 100) / 100) + '</b></span>' +
      '<span>⚡ 攻速 <b>' + (my.atkSpeed || 0).toFixed(2) + '/s</b></span>' +
      '<span>🏃 移速 <b>' + Math.round(my.speed) + '</b></span>' +
      '<span>🎯 射程 <b>' + my.range + '</b></span>' +
      (redPct > 0 ? '<span>🛡 减伤 <b>' + redPct + '%</b></span>' : '') +
      (cdCut > 0 ? '<span>⏱ 冷却 <b>−' + cdCut + '%</b></span>' : '') +
      (my.leech ? '<span>🩸 击杀回血 <b>1%</b></span>' : '');
    const owned = Object.entries(my.weapons || {}).filter(([, v]) => v > 0);
    $('weapons').innerHTML = owned.length
      ? owned.map(([k, v]) => '<span class="hw" data-k="' + k + '">' + (WICONS[k] || '') + ' Lv.' + v + '</span>').join('　')
      : '';
    const skEl = $('skills');
    if (skEl) {
      const skOwned = Object.entries(my.kl || {}).filter(([, v]) => v > 0);
      skEl.innerHTML = skOwned.length
        ? skOwned.map(([k, v]) => {
            const cd = (my.kc && my.kc[k]) || 0;
            return '<span class="hw' + (cd > 0 ? ' cd' : '') + '" data-k="' + k + '">' + (SKILL_ICONS[k] || '') + ' Lv.' + v + (cd > 0 ? '<em>' + cd.toFixed(1) + 's</em>' : '') + '</span>';
          }).join('　')
        : '';
    }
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

  /* ================= 静音与音量（都在设置面板里） ================= */
  function applyMute(on, silent) {
    if (window.SFX) SFX.setMuted(!!on);
    try { localStorage.setItem(MUTE_KEY, on ? '1' : '0'); } catch (e) { /* 隐私模式下忽略 */ }
    const btn = $('sfxbtn');
    if (btn) {
      btn.textContent = on ? '🔇 关' : '🔊 开';
      btn.classList.toggle('off', !!on);
    }
    if (!silent) toast(on ? '音效关了' : '音效开了');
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
      const btn = $('sfxbtn');
      if (btn) { btn.textContent = '🔊 开'; btn.classList.remove('off'); }
    }
  }

  /* 音量：0~100 的滑块，存 localStorage，重启后仍保留 */
  function applyVolume(pct, silent) {
    const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    if (window.SFX && SFX.setVolume) SFX.setVolume(v / 100);
    try { localStorage.setItem(VOL_KEY, String(v)); } catch (e) { /* 隐私模式下忽略 */ }
    const sl = $('volslider'), lb = $('volval');
    if (sl && Number(sl.value) !== v) sl.value = String(v);
    if (lb) lb.textContent = v + '%';
    if (!silent) toast('音量 ' + v + '%');
  }

  function restoreVolume() {
    let saved = null;
    try { saved = localStorage.getItem(VOL_KEY); } catch (e) { saved = null; }
    const v = saved == null ? 100 : Math.max(0, Math.min(100, Number(saved) || 0));
    applyVolume(v, true);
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
    const o = my.offers || { w: [], s: [], p: [] };
    const ids = [...(o.w || []), ...(o.s || []), ...(o.p || [])].map(c => c.id).join(',');
    return 'up:' + ids + ':' + (my.rerolls || 0);
  }

  function hasOffers(my) {
    const o = my.offers || {};
    return (o.w && o.w.length) || (o.s && o.s.length) || (o.p && o.p.length);
  }

  function syncLevelUI(my) {
    if (!joined || !my) return;
    /* 换装后需局部重绘：无论处于「选卡中」还是「准备下一关」界面，
       掉落栏均保持开启，装备排与掉落栏均需同步更新 */
    if (panelOpen && my.intermission && gearSig !== gearSigOf(my)) refreshGearUI(my);
    /* 精英击杀会在 mid-level 下发 p.up，同样需触发三选一（不要求 intermission） */
    if (my.up && hasOffers(my)) {
      const key = offersKey(my);
      if (panelKey !== key) openPanel(my);
      return;
    }
    if (!my.intermission) {
      if (panelOpen) closePanel();
      return;
    }
    if (my.ready) {
      showWaiting(my);
    } else if (panelKey !== 'next') {
      showNext(my);
    }
  }

  /* 渲染一列槽（武器 4 格 / 技能 6 格），空格画虚线「空」；evoMap 标记已进化的武器槽 */
  function renderSlots(col, count, map, icons, evoMap) {
    col.innerHTML = '';
    const owned = Object.entries(map || {}).filter(([, v]) => v > 0);
    for (let i = 0; i < count; i++) {
      const d = document.createElement('div');
      if (i < owned.length) {
        const k = owned[i][0], v = owned[i][1];
        const ev = evoMap && evoMap[k];
        d.className = 'slot' + (ev ? ' evo' : '') + (ev === 2 ? ' evob' : '');
        if (ev === 2) d.dataset.b = '1';   /* B 分支进化金标 */
        d.innerHTML = '<span class="ic">' + (icons[k] || '') + '</span><b>Lv.' + v + '</b>';
      } else {
        d.className = 'slot empty';
        d.textContent = '空';
      }
      col.appendChild(d);
    }
  }

  /* 渲染一行卡（3 张），空组给占位文案 */
  function renderCardRow(row, cards, emptyText) {
    row.innerHTML = '';
    if (!cards || !cards.length) {
      const ph = document.createElement('div');
      ph.className = 'cardempty';
      ph.textContent = emptyText || '暂无';
      row.appendChild(ph);
      return;
    }
    for (const o of cards) {
      const card = document.createElement('div');
      card.className = 'card' + (o.fresh ? ' neww' : '') + (o.evo ? ' evo' : '') + (o.b ? ' evob' : '');
      card.innerHTML = '<span class="ic">' + o.ic + '</span><b>' + o.name + '</b><em>' + o.desc + '</em>' + (o.cost ? '<em class="cost">' + o.cost + '</em>' : '') + (o.ty === 'p' && o.st > 0 ? '<i class="stk">叠 ' + (o.st + 1) + '</i>' : '');
      bindTip(card, () => cardTipHtml(o));
      const key = panelKey;
      card.onclick = () => {
        if (panelKey !== key) return;
        panelKey = 'wait';
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'upgrade', id: o.id }));
      };
      row.appendChild(card);
    }
  }

  /* 选卡屏 / 过关屏共用的右侧装备区刷新（装备栏 + 已穿 + 掉落栏 + 记住上一帧） */
  function renderGearPanels(my) {
    renderGearow(my);
    renderGearset(my);
    renderDropright(my);
    rememberGear(my);
  }

  function openPanel(my) {
    hideTip();
    panelOpen = true;
    panelKey = offersKey(my);
    $('levelup').classList.remove('hidden');
    $('nextBtn').classList.add('hidden');
    $('lvtitle').textContent = '第 ' + my.stage + ' 关 清点';
    const done = (my.pendingTotal || 0) - (my.pending || 0);
    $('lvsub').textContent = '本关一共升 ' + (my.pendingTotal || 0) + ' 次，还剩 ' + my.pending + ' 次' + (my.el > 0 ? '　其中精英 ×' + my.el : '') + (done > 0 ? '　已选 ' + done : '');
    renderSlots($('wslots'), 4, my.weapons || {}, WICONS, my.ev || {});
    renderSlots($('sslots'), 6, my.kl || {}, SKILL_ICONS);
    renderGearPanels(my);
    const o = my.offers || { w: [], s: [], p: [] };
    renderCardRow($('cardrow-w'), o.w || [], '上组：武器 / 强化');
    renderCardRow($('cardrow-s'), o.s || [], my.stage < 3 ? '第 3 关解锁技能' : '下组：技能 / 强化');
    renderCardRow($('cardrow-p'), o.p || [], '被动：属性 / 战术 / 高阶');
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

  function clearCards() {
    $('cardrow-w').innerHTML = '';
    $('cardrow-s').innerHTML = '';
    if ($('cardrow-p')) $('cardrow-p').innerHTML = '';
    $('wslots').innerHTML = '';
    $('sslots').innerHTML = '';
  }

  /* 清点面板：装备六格（flash = 本次刚换上的部位，播放弹跳动画） */
  function renderGearow(my, flash) {
    const el = $('gearow');
    el.innerHTML = '';
    const gr = my.gr || [];
    const cnt = {};
    for (const g of gr) {
      const def = g && GEAR_CN[g.gid];
      if (def) cnt[def.set] = (cnt[def.set] || 0) + 1;
    }
    for (let i = 0; i < 6; i++) {
      const g = gr[i];
      const d = document.createElement('div');
      if (g && g.gid) {
        const def = GEAR_CN[g.gid];
        d.className = 'gslot';
        d.style.borderColor = Q_COLOR[g.q] || '#4a4060';
        d.style.borderStyle = 'solid';
        const dot = document.createElement('span');
        dot.className = 'gdot';
        dot.style.background = (def && SET_CN[def.set]) ? SET_CN[def.set].color : '#fff';
        d.appendChild(dot);
        const nm = document.createElement('span');
        nm.className = 'gname';
        nm.textContent = def ? def.name : g.gid;
        d.appendChild(nm);
        const q = document.createElement('span');
        q.className = 'gq';
        q.textContent = Q_CN[g.q] || '';
        q.style.color = Q_COLOR[g.q] || '#fff';
        d.appendChild(q);
        bindTip(d, () => gearTipHtml(g, def ? (cnt[def.set] || 0) : 0));
        const del = document.createElement('span');
        del.className = 'gdrop';
        del.textContent = '✕';
        del.onclick = (ev) => {
          ev.stopPropagation();
          hideTip();
          if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'geardrop', slot: SLOT_ORDER[i] }));
        };
        d.appendChild(del);
      } else {
        d.className = 'gslot';
        d.textContent = SLOT_CN[SLOT_ORDER[i]] || '';
      }
      if (flash && flash.indexOf(SLOT_ORDER[i]) >= 0) d.classList.add('pop');
      el.appendChild(d);
    }
  }

  /* 清点面板：套装进度（按件数从多到少，已生效档位高亮） */
  function renderGearset(my) {
    const el = $('gearset');
    const gs = my.gs || {};
    const rows = Object.keys(gs).filter(sid => gs[sid] > 0 && SET_CN[sid])
      .sort((a, b) => gs[b] - gs[a]);
    const parts = [];
    for (const sid of rows) {
      const n = gs[sid];
      const set = SET_CN[sid];
      const hit = set.tiers.filter(t => n >= t[0]).map(t => '✔' + t[0] + '件 ' + t[1]);
      parts.push('<span style="color:' + set.color + (n >= 2 ? ';font-weight:800' : '') + '">' +
        set.name + ' ' + n + '/6' + (hit.length ? '（' + hit.join('、') + '）' : '') + '</span>');
    }
    el.innerHTML = parts.join(' · ');
  }

  /* 清点面板：右侧掉落栏（可往返换装） */
  function renderDropright(my) {
    const el = $('dropright');
    el.innerHTML = '';
    const gd = my.gd || [];
    if (!gd.length) { el.style.display = 'none'; return; }
    el.style.display = 'flex';
    const cnt = wornSetCounts(my.gr ? my.gr.reduce((o, g, i) => { if (g) o[SLOT_ORDER[i]] = g; return o; }, {}) : {});
    const t = document.createElement('div');
    t.className = 'dtitle';
    t.textContent = '本关掉落 ' + gd.length + ' 件';
    el.appendChild(t);
    for (const g of gd) {
      const def = GEAR_CN[g.gid];
      const set = def && SET_CN[def.set];
      const card = document.createElement('div');
      card.className = 'gcard';
      card.style.borderColor = Q_COLOR[g.q] || '#0b0b14';
      const dot = document.createElement('span');
      dot.className = 'gdot';
      dot.style.background = set ? set.color : '#fff';
      card.appendChild(dot);
      card.insertAdjacentHTML('beforeend',
        '<span class="gqcn" style="color:' + (Q_COLOR[g.q] || '#fff') + '">' + (def ? SLOT_CN[def.slot] : '') + ' · ' + (Q_CN[g.q] || '') + '</span>' +
        '<div class="gname">' + esc(def ? def.name : g.gid) + '</div>' +
        '<div class="gdesc">' + esc(gearDescCn(g.gid, g.q)) + '</div>' +
        '<div class="gtags">' +
        '<span class="gtag' + (g.src === 'swap' ? ' sw' : '') + '">' + (g.src === 'swap' ? '换下' : '掉落') + '</span>' +
        (g.ins ? '<span class="gtag ins">已投保</span>' : '') +
        '</div>');
      const slotIdx = def ? SLOT_ORDER.indexOf(def.slot) : -1;
      const worn = slotIdx >= 0 ? (my.gr || [])[slotIdx] : null;
      if (worn && worn.gid) {
        const wd = GEAR_CN[worn.gid];
        card.insertAdjacentHTML('beforeend', '<div class="gsub">替换：' + esc(wd ? wd.name : worn.gid) + '（' + (Q_CN[worn.q] || '') + '）</div>');
      }
      card.onclick = () => {
        if (card.classList.contains('pick')) return;
        if (!ws || ws.readyState !== 1) return;
        hideTip();
        card.classList.add('pick');
        setTimeout(() => card.classList.remove('pick'), 900);   /* 若服务器拒绝，避免卡片保持灰色状态 */
        ws.send(JSON.stringify({ t: 'gearpick', uid: g.uid }));
      };
      bindTip(card, () => gearTipHtml(g, set ? (cnt[def.set] || 0) : 0));
      el.appendChild(card);
    }
  }

  /* 装备/掉落的状态指纹：六格已穿装备 + 掉落栏内容 + 套装计数 */
  function gearSigOf(my) {
    const gr = (my.gr || []).map(g => (g && g.uid ? g.uid : '-')).join(',');
    const gd = (my.gd || []).map(g => g.uid + ':' + (g.q || '') + ':' + (g.src || 'd') + (g.ins ? 'i' : '')).join(',');
    const gs = Object.keys(my.gs || {}).sort().map(k => k + my.gs[k]).join(',');
    return gr + '|' + gd + '|' + gs;
  }

  function rememberGear(my) {
    gearSig = gearSigOf(my);
    lastGear = (my.gr || []).map(g => (g && g.gid ? { uid: g.uid, gid: g.gid, q: g.q } : null));
  }

  /* 换装后局部重绘：槽位播放弹跳动画、刷新掉落栏，面板本身不重新打开 */
  function refreshGearUI(my) {
    const cur = my.gr || [];
    const flash = [];
    for (let i = 0; i < 6; i++) {
      const a = lastGear[i], b = cur[i];
      if ((a && a.uid ? a.uid : '') !== (b && b.uid ? b.uid : '')) flash.push(SLOT_ORDER[i]);
    }
    renderGearow(my, flash);
    renderGearset(my);
    renderDropright(my);
    rememberGear(my);
  }

  /* ================= 悬浮提示（全站单例，桌面 hover / 触屏长按） ================= */
  function showTip(html, x, y) {
    const el = $('tip');
    if (!el) return;
    el.innerHTML = html;
    el.classList.remove('hidden');
    const r = el.getBoundingClientRect();
    let tx = x + 14, ty = y + 14;
    if (tx + r.width > window.innerWidth - 8) tx = Math.max(8, x - r.width - 14);
    if (ty + r.height > window.innerHeight - 8) ty = Math.max(8, y - r.height - 14);
    el.style.left = tx + 'px';
    el.style.top = ty + 'px';
  }
  function hideTip() {
    const el = $('tip');
    if (el) el.classList.add('hidden');
  }

  /* 装备悬浮内容：品质色 + 名字 + 属性 + 所属套装的「当前件数/档位」 */
  function gearTipHtml(g, setN) {
    const def = GEAR_CN[g.gid];
    const col = Q_COLOR[g.q] || '#fff';
    const set = def && SET_CN[def.set];
    const lv = g.lv || 0;
    const out = [];
    out.push('<div class="tq" style="color:' + col + '">' + (Q_CN[g.q] || '') + ' · ' + (def ? SLOT_CN[def.slot] : '') + (lv ? ' · 强化 +' + lv : '') + '</div>');
    out.push('<b style="color:' + col + '">' + esc(def ? def.name : g.gid) + (lv ? ' +' + lv : '') + '</b>');
    out.push('<div>' + esc(gearDescCn(g.gid, g.q)) + '</div>');
    if (g.affix && g.affix.length) {
      out.push('<div class="tq">词条：' + esc(affixText(g.affix)) + '</div>');
    }
    if (set) {
      const n = setN || 0;
      out.push('<div class="tq" style="color:' + set.color + '">' + set.name + ' ' + n + '/6</div>');
      for (const [need, txt] of set.tiers) {
        out.push('<div class="tq" style="color:' + (n >= need ? '#ffe94d' : '#8f87a8') + '">' +
          (n >= need ? '✔ ' : '') + need + ' 件：' + esc(txt) + '</div>');
      }
    }
    return out.join('');
  }

  /* 卡牌悬浮内容：类型 / 品质 / 完整文案 / 当前级 → 下一级 */
  function cardTipHtml(o) {
    const TY = { w: '武器', s: '技能', p: '被动' };
    const ty = TY[o.ty] || (o.evo ? '武器 · 进化' : '强化');
    const col = Q_COLOR[o.qr] || '#fff';
    const out = [];
    out.push('<div class="tq" style="color:' + col + '">' + esc(ty) + (o.qr ? ' · ' + (Q_CN[o.qr] || '') : '') + '</div>');
    out.push('<b style="color:' + col + '">' + esc(o.name || '') + '</b>');
    out.push('<div>' + esc(o.desc || '') + '</div>');
    if (o.ty === 'w' || o.ty === 's') {
      const cur = o.cur || 0;
      out.push('<div class="tq">' + (cur > 0 ? ('当前 Lv.' + cur + ' → Lv.' + o.lv) : ('新获得 Lv.' + o.lv)) +
        (o.max ? '（上限 Lv.' + o.max + '）' : '') + '</div>');
      if (o.nx) out.push('<div class="tq">下一级：' + esc(o.nx) + '</div>');
      else out.push('<div class="tq">已是顶级</div>');
    }
    if (o.ty === 'p') {
      out.push('<div class="tq">' + (o.st > 0 ? ('已叠 ' + o.st + ' 层，选这张就是第 ' + (o.st + 1) + ' 层') : '首次获得') + '</div>');
    }
    return out.join('');
  }

  function bindTip(el, htmlFn) {
    el.addEventListener('mouseenter', (ev) => showTip(htmlFn(), ev.clientX, ev.clientY));
    el.addEventListener('mousemove', (ev) => { if (!$('tip').classList.contains('hidden')) showTip(htmlFn(), ev.clientX, ev.clientY); });
    el.addEventListener('mouseleave', hideTip);
    /* 触屏：长按 350ms 查看属性，松手/滑动收起 */
    let lpT = 0;
    el.addEventListener('touchstart', (ev) => {
      const t = ev.touches[0];
      lpT = setTimeout(() => showTip(htmlFn(), t.clientX, t.clientY), 350);
    }, { passive: true });
    const cancel = () => { clearTimeout(lpT); hideTip(); };
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchmove', cancel, { passive: true });
    el.addEventListener('touchcancel', cancel);
  }

  /* 局内 HUD 的武器/技能行：悬停/长按查看当前等级效果（图鉴由服务端 welcome 时下发） */
  function hudItemTipHtml(kind, id) {
    const me = P.get(myId);
    const d = (kind === 'w' ? DEFS.w : DEFS.k)[id];
    if (!d) return '<b>' + esc(id) + '</b>';
    const lv = (((kind === 'w' ? (me && me.weapons) : (me && me.kl)) || {})[id]) || 0;
    const out = [];
    out.push('<div class="tq">' + (kind === 'w' ? '武器' : '技能') + ' · Lv.' + lv + ' / ' + d.m + '</div>');
    out.push('<b>' + esc(d.n) + '</b>');
    out.push('<div>' + esc(d.d[Math.max(0, lv - 1)] || '') + '</div>');
    out.push('<div class="tq">' + (lv >= d.m ? '已满级' : '下一级：' + esc(d.d[lv] || '')) + '</div>');
    return out.join('');
  }

  /* 通过事件委托绑定一次即可：HUD 每帧重建 innerHTML 也不会丢失监听 */
  function initHudItemTips() {
    for (const [elId, kind] of [['weapons', 'w'], ['skills', 'k']]) {
      const el = $(elId);
      if (!el) continue;
      const hit = (ev) => (ev.target && ev.target.closest) ? ev.target.closest('.hw') : null;
      el.addEventListener('mouseover', (ev) => {
        const t = hit(ev);
        if (t) showTip(hudItemTipHtml(kind, t.dataset.k), ev.clientX, ev.clientY);
      });
      el.addEventListener('mousemove', (ev) => {
        const t = hit(ev);
        if (t && !$('tip').classList.contains('hidden')) showTip(hudItemTipHtml(kind, t.dataset.k), ev.clientX, ev.clientY);
      });
      el.addEventListener('mouseout', (ev) => { if (!hit(ev)) hideTip(); });
      /* 触屏长按 350ms 查看说明 */
      let lp = 0;
      el.addEventListener('touchstart', (ev) => {
        const t = hit(ev);
        if (!t) return;
        const tp = ev.touches[0];
        lp = setTimeout(() => showTip(hudItemTipHtml(kind, t.dataset.k), tp.clientX, tp.clientY), 350);
      }, { passive: true });
      const cancel = () => { clearTimeout(lp); hideTip(); };
      el.addEventListener('touchend', cancel);
      el.addEventListener('touchmove', cancel, { passive: true });
      el.addEventListener('touchcancel', cancel);
    }
  }

  /* ================= 基地：装备库 / 人物面板 ================= */
  function gsend(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

  function openGearPanel(tab) {
    gearTab = tab || 'char';
    gearSel = null;
    $('gearPanel').classList.remove('hidden');
    $('gearBody').innerHTML = '<div class="gear-setline">读取装备库…</div>';
    syncGearTabs();
    gsend({ t: 'gear:inv' });
  }
  function closeGearPanel() {
    $('gearPanel').classList.add('hidden');
    hideTip();
    stopGearTimer();
  }
  function syncGearTabs() {
    const a = $('gearTabChar'), b = $('gearTabBag');
    if (a) a.classList.toggle('on', gearTab === 'char');
    if (b) b.classList.toggle('on', gearTab === 'bag');
  }

  /* 已穿戴的六件装备按套计数（服务端 gm/gd 为局内数据，此处为基地存档口径） */
  function wornSetCounts(worn) {
    const cnt = {};
    for (const slot of SLOT_ORDER) {
      const w = worn[slot];
      const def = w && GEAR_CN[w.gid];
      if (def && def.set) cnt[def.set] = (cnt[def.set] || 0) + 1;
    }
    return cnt;
  }

  function renderGearPanel() {
    if (!gearInv) return;
    const bag = gearInv.bag || [];
    const worn = gearInv.worn || {};
    const insured = gearInv.insured || [];
    const claims = gearInv.claims || [];
    const cap = gearInv.cap || 60;
    $('gearTopline').textContent = '晶核 ' + (gearInv.cores || 0) + ' · 装备 ' + bag.length + '/' + cap;
    syncGearTabs();
    const body = $('gearBody');
    body.innerHTML = '';
    /* 回保倒计时条：位于 tab 内容之上，两个 tab 均可见 */
    gearClaimEl = null;
    if (claims.length) {
      const line = document.createElement('div');
      line.className = 'gear-setline';
      line.style.color = '#0b6b3a';
      line.textContent = claimLineText(claims);
      body.appendChild(line);
      gearClaimEl = line;
      startGearTimer();
    } else {
      stopGearTimer();
    }
    if (gearTab === 'char') renderGearChar(body, worn, bag, insured, claims);
    else renderGearBag(body, bag, worn, insured, claims);
  }

  /* 回保倒计时：服务端仅提供 readyAt 时间戳，客户端每秒自行计算 */
  let gearTimer = 0, gearClaimEl = null;
  function claimLineText(claims) {
    let soon = Infinity;
    for (const c of claims) soon = Math.min(soon, (c.readyAt || 0) - Date.now());
    const s = Math.max(0, Math.ceil(soon / 1000));
    const mm = Math.floor(s / 60);
    const ss = s % 60;
    return '回保中 ' + claims.length + ' 件 · 最近一件还有 ' + mm + ':' + String(ss).padStart(2, '0');
  }
  function startGearTimer() {
    stopGearTimer();
    gearTimer = setInterval(() => {
      if (!gearInv || !$('gearPanel') || $('gearPanel').classList.contains('hidden')) { stopGearTimer(); return; }
      const claims = gearInv.claims || [];
      if (!claims.length) { stopGearTimer(); return; }
      if (gearClaimEl) gearClaimEl.textContent = claimLineText(claims);
      if (Date.now() >= Math.min(...claims.map(c => c.readyAt || 0))) gsend({ t: 'gear:inv' });   /* 到期后重新请求，取回物品 */
    }, 1000);
  }
  function stopGearTimer() {
    if (gearTimer) { clearInterval(gearTimer); gearTimer = 0; }
  }

  /* 基地人物面板：按「账号升级 + 已穿装备 + 套装档位」计算属性（只读展示） */
  function calcCharStats(worn) {
    const up = (meta && meta.up) || {};
    let dmg = 14 + (up.atk || 0) * 2;
    let atkSpeed = 2.1;
    let speed = Math.round(260 * (1 + (up.spd || 0) * 0.03));
    let range = 280 + (up.range || 0) * 12;
    let crit = Math.min(1, 0.06 + (up.crit || 0) * 0.02);
    let critMul = 2 + (up.cdmg || 0) * 0.1;
    let maxHp = 120 + (up.hp || 0) * 15;
    let dmgP = 0, atkP = 0, spdP = 0, cdP = 0, rangeP = 0, hpP = 0, expP = 0, coreP = 0;

    for (const slot of SLOT_ORDER) {
      const w = worn[slot];
      const def = w && GEAR_CN[w.gid];
      if (!def) continue;
      const mul = (Q_MUL[w.q] || 1) * (1 + 0.05 * (w.lv || 0));   /* 强化倍率 */
      for (const k in def.mods) {
        const v = def.mods[k] * mul;
        if (k === 'dmg') dmgP += v;
        else if (k === 'atk') atkP += v;
        else if (k === 'spd') spdP += v;
        else if (k === 'cd') cdP += v;
        else if (k === 'crit') crit += v;
        else if (k === 'cdmg') critMul += v;
        else if (k === 'range') range += Math.round(v);
        else if (k === 'hp') maxHp += Math.round(v);
        else if (k === 'exp') expP += v;
        else if (k === 'core') coreP += v;
      }
      /* 词条：v 已按品质乘算，此处再乘强化倍率 */
      for (const a of (w.affix || [])) {
        const v = a.v * (1 + 0.05 * (w.lv || 0));
        if (a.k === 'dmg') dmgP += v;
        else if (a.k === 'atk') atkP += v;
        else if (a.k === 'spd') spdP += v;
        else if (a.k === 'cd') cdP += v;
        else if (a.k === 'crit') crit += v;
        else if (a.k === 'cdmg') critMul += v;
        else if (a.k === 'range') range += Math.round(v);
        else if (a.k === 'hp') maxHp += Math.round(v);
        else if (a.k === 'exp') expP += v;
        else if (a.k === 'core') coreP += v;
      }
    }
    const cnt = wornSetCounts(worn);
    for (const sid in cnt) {
      const set = SET_CN[sid];
      if (!set) continue;
      for (const [need, , eff] of set.tiers) {
        if (cnt[sid] < need || !eff) continue;
        if (eff.dmg) dmgP += eff.dmg;
        if (eff.atk) atkP += eff.atk;
        if (eff.spd) spdP += eff.spd;
        if (eff.cd) cdP += eff.cd;
        if (eff.crit) crit += eff.crit;
        if (eff.range) rangeP += eff.range;
        if (eff.maxHpMul) hpP += eff.maxHpMul;
        if (eff.exp) expP += eff.exp;
        if (eff.core) coreP += eff.core;
      }
    }
    return {
      dmg: dmg * (1 + dmgP), dmgP,
      atkSpeed: atkSpeed * (1 + atkP), atkP,
      speed: speed * (1 + spdP), spdP,
      cdP,
      crit: Math.min(1, crit),
      critMul,
      range: range * (1 + rangeP),
      maxHp: maxHp * (1 + hpP),
      expP, coreP,
    };
  }

  function renderGearChar(body, worn, bag, insured, claims) {
    const cnt = wornSetCounts(worn);
    /* 回保件数（可勾选任意件数，无上限） */
    const insLine = document.createElement('div');
    insLine.className = 'gear-setline';
    insLine.innerHTML = '<b>回保 ' + insured.length + ' 件</b>（穿在身上的共 ' +
      Object.keys(worn).filter(k => worn[k]).length + ' 件，勾几件都行，每格右上角小勾）';
    body.appendChild(insLine);
    const row = document.createElement('div');
    row.className = 'char-slots';
    for (const slot of SLOT_ORDER) {
      const w = worn[slot];
      const d = document.createElement('div');
      d.className = 'char-slot' + (w ? '' : ' empty');
      if (!w) {
        d.textContent = SLOT_CN[slot] + ' · 空';
        row.appendChild(d);
        continue;
      }
      const def = GEAR_CN[w.gid];
      const set = def && SET_CN[def.set];
      const col = Q_COLOR[w.q] || '#0b0b14';
      d.style.borderColor = col;
      const nm = document.createElement('span');
      nm.className = 'sname';
      nm.style.color = col;
      nm.textContent = def ? def.name : w.gid;
      d.appendChild(nm);
      const ds = document.createElement('span');
      ds.className = 'sdesc';
      ds.textContent = gearDescCn(w.gid, w.q);
      d.appendChild(ds);
      if (set) {
        const st = document.createElement('span');
        st.className = 'sdesc';
        st.style.color = set.color;
        st.textContent = set.name;
        d.appendChild(st);
      }
      const ins = document.createElement('span');
      ins.className = 'insure';
      const on = insured.includes(w.uid);
      ins.textContent = on ? '☑ 回保' : '☐ 回保';
      ins.style.color = on ? '#0b6b3a' : '#8f87a8';
      ins.onclick = (ev) => { ev.stopPropagation(); gsend({ t: 'gear:insure', slot, on: !on }); };
      d.appendChild(ins);
      const trash = document.createElement('span');
      trash.className = 'insure';
      trash.textContent = '✕ 丢弃';
      trash.style.color = '#ff5a5a';
      trash.onclick = (ev) => {
        ev.stopPropagation();
        if (confirm('丢弃「' + (def ? def.name : w.gid) + '」？丢掉就没了，不进库也不给晶核')) gsend({ t: 'gear:trash', slot });
      };
      d.appendChild(trash);
      d.title = '';
      d.onclick = () => { if (confirm('卸下「' + (def ? def.name : w.gid) + '」放进装备库？')) gsend({ t: 'gear:off', slot }); };
      bindTip(d, () => gearTipHtml(w, cnt[def && def.set] || 0));
      row.appendChild(d);
    }
    body.appendChild(row);

    /* 属性汇总（暴击伤害按 1+加成 显示成倍率，和局内 u:cdmg 卡同口径） */
    const st = calcCharStats(worn);
    const grid = document.createElement('div');
    grid.className = 'statgrid';
    const cell = (label, val, extra) => {
      const d = document.createElement('div');
      d.className = 'stat';
      d.innerHTML = '<span>' + label + '</span><b>' + val + '</b>' +
        (extra ? '<em style="color:#0b6b3a">' + extra + '</em>' : '');
      grid.appendChild(d);
    };
    const pct = (v) => (v > 0 ? '+' + (Math.round(v * 1000) / 10) + '%' : '');
    cell('伤害', Math.round(st.dmg), pct(st.dmgP));
    cell('攻速', (Math.round(st.atkSpeed * 100) / 100) + '/秒', pct(st.atkP));
    cell('移速', Math.round(st.speed), pct(st.spdP));
    cell('冷却', '-' + (Math.round(st.cdP * 1000) / 10) + '%');
    cell('暴击率', (Math.round(st.crit * 100)) + '%');
    cell('暴击伤害', '×' + (Math.round(st.critMul * 100) / 100));
    cell('射程', Math.round(st.range));
    cell('最大生命', Math.round(st.maxHp));
    cell('经验', pct(st.expP) || '+0%');
    cell('晶核', pct(st.coreP) || '+0%');
    body.appendChild(grid);

    /* 套装进度 */
    const active = Object.keys(cnt).filter(s => cnt[s] > 0);
    if (active.length) {
      for (const sid of active) {
        const set = SET_CN[sid];
        if (!set) continue;
        const line = document.createElement('div');
        line.className = 'gear-setline';
        const parts = ['<b style="color:' + set.color + '">' + set.name + ' ' + cnt[sid] + '/6</b>'];
        for (const [need, txt] of set.tiers) {
          parts.push('<span style="color:' + (cnt[sid] >= need ? '#0b6b3a' : '#8f87a8') + '">' +
            (cnt[sid] >= need ? '✔ ' : '') + need + '件 ' + txt + '</span>');
        }
        line.innerHTML = parts.join(' · ');
        body.appendChild(line);
      }
    } else {
      const line = document.createElement('div');
      line.className = 'gear-setline';
      line.textContent = '还没穿装备。六件同套可激活 2/4/6 件套装效果。';
      body.appendChild(line);
    }

    const hint = document.createElement('div');
    hint.className = 'gear-setline';
    hint.style.opacity = '.7';
    hint.textContent = '勾「回保」的装备阵亡后 30 分钟返还；没勾的输了就没了。点装备格可卸下。';
    body.appendChild(hint);
  }

  function renderGearBag(body, bag, worn, insured, claims) {
    if (!bag.length) {
      const line = document.createElement('div');
      line.className = 'gear-setline';
      line.textContent = '装备库是空的。清关掉 0~3 件，Boss 关多 1 件，赢了才带得出来。';
      body.appendChild(line);
      return;
    }
    /* 筛选条：部位 / 品质（简易标签） */
    const bar = document.createElement('div');
    bar.className = 'gfilter';
    const mkBtn = (label, on, fn) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (on) b.className = 'on';
      b.onclick = fn;
      bar.appendChild(b);
    };
    mkBtn('全部', !gearFSlot && !gearFQual, () => { gearFSlot = ''; gearFQual = ''; renderGearPanel(); });
    for (const s of SLOT_ORDER) mkBtn(SLOT_CN[s], gearFSlot === s, () => { gearFSlot = (gearFSlot === s ? '' : s); renderGearPanel(); });
    body.appendChild(bar);
    const bar2 = document.createElement('div');
    bar2.className = 'gfilter';
    for (const q of ['white', 'green', 'blue', 'purple', 'gold', 'red']) {
      const b = document.createElement('button');
      b.textContent = Q_CN[q];
      b.style.color = Q_COLOR[q];
      if (gearFQual === q) b.className = 'on';
      b.onclick = () => { gearFQual = (gearFQual === q ? '' : q); renderGearPanel(); };
      bar2.appendChild(b);
    }
    body.appendChild(bar2);

    const list = bag.filter(g => {
      const def = GEAR_CN[g.gid];
      if (gearFSlot && (!def || def.slot !== gearFSlot)) return false;
      if (gearFQual && g.q !== gearFQual) return false;
      return true;
    });
    if (!list.length) {
      const line = document.createElement('div');
      line.className = 'gear-setline';
      line.textContent = '没有符合条件的装备。';
      body.appendChild(line);
      return;
    }
    const cnt = wornSetCounts(worn);
    const grid = document.createElement('div');
    grid.className = 'bag-grid';
    for (const g of list) {
      const def = GEAR_CN[g.gid];
      const set = def && SET_CN[def.set];
      const col = Q_COLOR[g.q] || '#fff';
      const cell = document.createElement('div');
      const inFuse = fuseSel.includes(g.uid);
      cell.className = 'bag-cell' + (gearSel === g.uid ? ' selected' : '') + (inFuse ? ' fused' : '');
      cell.style.borderColor = col;
      const lv = g.lv || 0;
      const affixLine = g.affix && g.affix.length ? '<div class="gaffix">' + esc(affixText(g.affix)) + '</div>' : '';
      cell.innerHTML =
        '<span class="gdot" style="background:' + (set ? set.color : '#fff') + '"></span>' +
        '<span class="gqcn" style="color:' + col + '">' + (Q_CN[g.q] || '') + '</span>' +
        '<div class="gname" style="color:' + col + '">' + esc(def ? def.name : g.gid) + (lv ? '<em class="glv">+' + lv + '</em>' : '') + '</div>' +
        '<div class="gdesc">' + esc(gearDescCn(g.gid, g.q)) + '</div>' + affixLine;
      cell.onclick = () => { gearSel = (gearSel === g.uid ? null : g.uid); renderGearPanel(); };
      bindTip(cell, () => gearTipHtml(g, set ? (cnt[def.set] || 0) : 0));
      grid.appendChild(cell);
    }
    body.appendChild(grid);

    /* 合成材料区：可选 0~3 件，满 3 件可合成 */
    const fuseBar = document.createElement('div');
    fuseBar.className = 'gear-actions';
    const fText = document.createElement('span');
    fText.className = 'fuse-note';
    fText.textContent = '合成材料 ' + fuseSel.length + '/3（勾同部位同品质，红装不可）';
    const bFuse = document.createElement('button');
    bFuse.className = 'alt';
    bFuse.textContent = '合成';
    bFuse.disabled = fuseSel.length !== 3;
    bFuse.onclick = () => { if (fuseSel.length === 3) { gsend({ t: 'gear:fuse', uids: fuseSel.slice() }); fuseSel = []; } };
    fuseBar.appendChild(fText);
    fuseBar.appendChild(bFuse);
    body.appendChild(fuseBar);

    const sel = bag.find(g => g.uid === gearSel);
    if (sel) {
      const def = GEAR_CN[sel.gid];
      const slot = def ? def.slot : '';
      const old = slot ? worn[slot] : null;
      const price = Q_PRICE[sel.q] || 5;
      const rerollP = Math.round(price * (0.5 + 0.5 * Math.min(sel.rr || 0, 9)));
      const upP = 10 * ((sel.lv || 0) + 1);
      const act = document.createElement('div');
      act.className = 'gear-actions';
      const bWear = document.createElement('button');
      bWear.textContent = old ? '换上（换下' + (GEAR_CN[old.gid] ? GEAR_CN[old.gid].name : '旧的') + '）' : '穿上';
      bWear.onclick = () => gsend({ t: 'gear:wear', uid: sel.uid });
      const bReroll = document.createElement('button');
      bReroll.textContent = '洗练 ' + rerollP + '晶核';
      bReroll.disabled = sel.q === 'white';
      bReroll.onclick = () => gsend({ t: 'gear:reroll', uid: sel.uid });
      const bUp = document.createElement('button');
      bUp.textContent = (sel.lv || 0) >= 5 ? '已满级' : '强化 +' + upP + '晶核';
      bUp.disabled = (sel.lv || 0) >= 5;
      bUp.onclick = () => gsend({ t: 'gear:up', uid: sel.uid });
      const bSelFuse = document.createElement('button');
      const inFuse2 = fuseSel.includes(sel.uid);
      bSelFuse.textContent = inFuse2 ? '移出合成' : '选为合成材料';
      bSelFuse.onclick = () => {
        if (inFuse2) fuseSel = fuseSel.filter(u => u !== sel.uid);
        else if (fuseSel.length < 3) fuseSel = [...fuseSel, sel.uid];
        else toast('最多勾 3 件');
        renderGearPanel();
      };
      const bSell = document.createElement('button');
      bSell.className = 'alt';
      bSell.textContent = '卖掉 +' + price;
      bSell.onclick = () => { if (confirm('卖掉「' + (def ? def.name : sel.gid) + '」换 ' + price + ' 晶核？')) gsend({ t: 'gear:sell', uid: sel.uid }); };
      act.appendChild(bWear);
      act.appendChild(bReroll);
      act.appendChild(bUp);
      act.appendChild(bSelFuse);
      act.appendChild(bSell);
      body.appendChild(act);
    }
  }

  function fmtLeft(ms) {
    const s = Math.max(0, Math.ceil((ms || 0) / 1000));
    const m = Math.floor(s / 60);
    return m > 0 ? (m + ' 分 ' + (s % 60) + ' 秒') : (s + ' 秒');
  }

  function showNext(my) {
    hideTip();
    panelOpen = true;
    panelKey = 'next';
    $('levelup').classList.remove('hidden');
    clearCards();
    /* 选卡完成后该界面仍保留装备排与掉落栏，进入下一关前仍可换装 */
    renderGearPanels(my);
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
    clearCards();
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
    hideTip();   /* 面板整体隐藏时鼠标不会触发 mouseleave，提示会滞留在屏幕上 */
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
    const DEAD = R * 0.15;  // 死区＝半径的15%，轻微抖动不计为输入
    const active = { on: false, id: -1, ox: 0, oy: 0 };

    function place(x, y) {
      stick.style.left = x + 'px';
      stick.style.top = y + 'px';
    }

    function onDown(e) {
      if (active.on) return;
      /* 摇杆仅在左下方起手，右侧保留给暂停键和卡片 */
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

  /* 竖屏提醒：仅在触屏、窄屏且竖屏状态下显示，不支持双指缩放 */
  function checkOrientation() {
    const tip = $('rotatetip');
    if (!tip) return;
    const narrow = Math.min(window.innerWidth, window.innerHeight) < 620;
    const portrait = window.innerHeight > window.innerWidth;
    tip.classList.toggle('hidden', !(IS_TOUCH && narrow && portrait));
  }

  /* 暂停：在捕获阶段监听，避免页面元素拦截按键 */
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
    me.paused = on;                       /* 先本地生效，快照返回后校准 */
    setPauseBox(on);
    if (on) { for (const k in keys) keys[k] = false; showUrl(); }
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'pause', on }));
  }

  /* 旧页面缓存可能缺少该 DOM，取不到时忽略，不得中断按键处理 */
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
    const pal = MAP_PALETTE[stateMp] || MAP_PALETTE[1];
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const [sx, sy] = w2s(gx * tile, gy * tile);
        ctx.fillStyle = ((gx + gy) & 1) ? pal.bg[0] : pal.bg[1];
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
    ctx.strokeStyle = hexToRgba(pal.accent, 0.22);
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

  /* 亮度抖动：f<1 压暗、f>1 提亮，返回 hex（不改全局色板） */
  function shade(hex, f) {
    const h = String(hex).replace('#', '');
    const c = (i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i * 2, i * 2 + 2), 16) * f)));
    return '#' + [c(0), c(1), c(2)].map((n) => n.toString(16).padStart(2, '0')).join('');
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
    // 精灵按视野系数 Z 缩放（以脚下为锚点），场景与精灵同步缩放
    ctx.translate(sx, sy);
    ctx.scale(Z, Z);
    ctx.translate(-sx, -sy);
    shadowAt(sx, sy, dead ? 30 : 21, dead ? 7 : 9);
    const bodyCol = p.flash > 0.5 ? '#ffffff' : (dead ? '#6b6b80' : col);
    // 倒地：整体绕脚下旋转倾倒，仅影响身体/头/眼睛，不影响 isMe 圈等
    if (dead) { ctx.save(); ctx.translate(sx, sy); ctx.rotate(-1.35); ctx.translate(-sx, -sy); }

    // ==== 平面角色主体：发型/手臂摆动/腿分前后 + 配饰（仅改绘制，不影响判定） ====
    const now = performance.now();
    const moving = (p.vx || p.vy) ? 1 : 0;
    const dir = (p.vx || 0) < 0 ? -1 : 1;          // 面朝方向，只做左右镜像
    const walk = Math.sin(now / 140) * 2 * moving; // 腿摆 2px
    const swing = Math.sin(now / 140) * moving;    // 手臂摆 ±0.15 rad
    const look = (p.vx || 0) * 2;                  // 视线偏移
    const dark = shade(bodyCol, 0.5);              // 发型深色
    const mid = shade(bodyCol, 0.7);               // 后腿 / 腰带
    const limb = shade(bodyCol, 0.9);              // 手臂

    // 后腿（压暗 12%，向后摆）
    ctx.fillStyle = mid;
    ctx.beginPath();
    ctx.roundRect(sx - 16 - walk, sy - 26, 12, 26, 5);
    ctx.fill();
    outline(4);
    ctx.stroke();

    // 前腿（亮一档，向前摆）
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.roundRect(sx + 4 + walk, sy - 26, 12, 26, 5);
    ctx.fill();
    ctx.stroke();

    // 躯干（梯形：肩宽 26、髋宽 32，stroke lineJoin=round 圆底角）
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.moveTo(sx - 13, sy - 48);
    ctx.lineTo(sx + 13, sy - 48);
    ctx.lineTo(sx + 16, sy - 26);
    ctx.lineTo(sx - 16, sy - 26);
    ctx.closePath();
    ctx.fill();
    outline(4);
    ctx.stroke();

    // 腰带（队伍色 0.7 亮度横带）
    ctx.fillStyle = mid;
    ctx.fillRect(sx - 14, sy - 40, 28, 5);

    // 手臂（左右两段折线，按移动方向前后摆）+ 拳头
    const sw = swing * 6 * dir;
    ctx.strokeStyle = limb;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx - 13, sy - 44); ctx.lineTo(sx - 17, sy - 28); ctx.lineTo(sx - 14 + sw, sy - 15);
    ctx.moveTo(sx + 13, sy - 44); ctx.lineTo(sx + 17, sy - 28); ctx.lineTo(sx + 14 - sw, sy - 15);
    ctx.stroke();
    ctx.fillStyle = limb;
    ctx.fillRect(sx - 17 + sw, sy - 15, 6, 6);
    ctx.fillRect(sx + 11 - sw, sy - 15, 6, 6);

    // 头（椭圆，顶部非平直）
    ctx.fillStyle = bodyCol;
    ctx.beginPath();
    ctx.ellipse(sx, sy - 58, 13, 12, 0, 0, 7);
    ctx.fill();
    outline(4);
    ctx.stroke();

    // 发型（p.id % 6 六选一，一条 path 内多个分段）
    ctx.fillStyle = dark;
    ctx.beginPath();
    const hair = p.id % 6;
    if (hair === 0) {          // 短刘海：一排锯齿
      ctx.moveTo(sx - 13, sy - 62);
      ctx.lineTo(sx - 9, sy - 70); ctx.lineTo(sx - 4, sy - 63);
      ctx.lineTo(sx + 0, sy - 71); ctx.lineTo(sx + 4, sy - 63);
      ctx.lineTo(sx + 9, sy - 70); ctx.lineTo(sx + 13, sy - 62);
      ctx.closePath();
    } else if (hair === 1) {   // 侧分
      ctx.moveTo(sx - 13, sy - 64);
      ctx.quadraticCurveTo(sx - 6, sy - 74, sx + 7, sy - 64);
      ctx.quadraticCurveTo(sx + 11, sy - 59, sx + 12, sy - 57);
      ctx.lineTo(sx - 13, sy - 60);
      ctx.closePath();
    } else if (hair === 2) {   // 兜帽
      ctx.moveTo(sx - 13, sy - 60);
      ctx.quadraticCurveTo(sx, sy - 76, sx + 13, sy - 60);
      ctx.quadraticCurveTo(sx, sy - 68, sx - 13, sy - 60);
      ctx.closePath();
    } else if (hair === 3) {   // 头巾
      ctx.moveTo(sx - 13, sy - 63);
      ctx.quadraticCurveTo(sx, sy - 72, sx + 13, sy - 63);
      ctx.quadraticCurveTo(sx, sy - 56, sx - 13, sy - 63);
      ctx.closePath();
    } else if (hair === 4) {   // 护目镜（架额头）
      ctx.rect(sx - 12, sy - 68, 24, 7);
    } else {                   // 翘发
      ctx.moveTo(sx, sy - 70);
      ctx.quadraticCurveTo(sx + 8, sy - 81, sx + 3, sy - 85);
      ctx.quadraticCurveTo(sx - 2, sy - 79, sx + 1, sy - 70);
      ctx.closePath();
    }
    ctx.fill();

    // 眼睛（眼白缩小到 4.5，黑瞳 + 视线偏移 + 1px 高光）
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(sx - 6, sy - 60, 4.5, 6, 0, 0, 7);
    ctx.ellipse(sx + 6, sy - 60, 4.5, 6, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#0b0b14';
    ctx.beginPath();
    ctx.arc(sx - 6 + look, sy - 59, 2.2, 0, 7);
    ctx.arc(sx + 6 + look, sy - 59, 2.2, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx - 6 + look + 0.6, sy - 60, 1.2, 1.2);
    ctx.fillRect(sx + 6 + look + 0.6, sy - 60, 1.2, 1.2);

    // 配饰（p.id % 6 四选一，纯装饰）
    const acc = p.id % 6;
    if (acc === 0) {           // 肩甲
      ctx.fillStyle = limb;
      ctx.fillRect(sx - 16, sy - 48, 6, 9);
      ctx.fillRect(sx + 10, sy - 48, 6, 9);
    } else if (acc === 1) {    // 围巾
      ctx.fillStyle = dark;
      ctx.fillRect(sx - 8, sy - 60, 16, 4);
    } else if (acc === 2) {    // 背包
      ctx.fillStyle = mid;
      ctx.fillRect(sx - 5, sy - 46, 10, 13);
    } else if (acc === 3) {    // 腰包
      ctx.fillStyle = mid;
      ctx.fillRect(sx + 9, sy - 38, 8, 6);
    }
    if (dead) ctx.restore();   /* 结束倒地旋转 */

    if (isMe) {
      ctx.strokeStyle = '#ffe94d';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.ellipse(sx, sy, 30, 14, 0, 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    /* 环刃：身周两把绕圈的白刃；四重星环（A 分支）改 4 把、半径 ×1.15 */
    if (p.weapons && p.weapons.orbit > 0 && !dead) {
      const oEvo = p.ev && p.ev.orbit === 1;
      const oN = oEvo ? 4 : 2;
      const oR = 130 * (oEvo ? 1.15 : 1);
      const oa = performance.now() / 1000 * 2.2;
      for (let b = 0; b < oN; b++) {
        const a = oa + b * (Math.PI * 2 / oN);
        const bx = sx + Math.cos(a) * oR;
        const by = sy + Math.sin(a) * oR;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a);
        ctx.fillStyle = oEvo ? '#bfe9ff' : '#ffffff';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(14, 0); ctx.lineTo(-4, -6); ctx.lineTo(-4, 6); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    /* 血怒：描一圈红边 */
    if (rageFlash.get(p.id) > performance.now() && !dead) {
      ctx.strokeStyle = '#ff2e63';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 34, 16, 0, 0, 7);
      ctx.stroke();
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

    // 倒地队友：可救援提示 + 救援进度环
    if (dead) {
      const beingRev = (p.rp || 0) > 0;
      const label = beingRev ? '救援中' : '可救援';
      ctx.font = '800 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0b0b14';
      ctx.fillStyle = beingRev ? '#5bff9d' : '#ffe94d';
      ctx.strokeText(label, sx, sy - 64);
      ctx.fillText(label, sx, sy - 64);
      if (beingRev) {
        const prog = Math.min(1, (p.rp || 0) / 2.5);
        ctx.strokeStyle = '#5bff9d';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sx, sy - 64, 16, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
        ctx.stroke();
      }
    }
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
      /* 大型 Boss */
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
      // 肩甲（两块，分别描边）
      ctx.fillStyle = white ? '#fff' : '#2b2b3d';
      outline(6);
      ctx.beginPath();
      ctx.roundRect(-52, -108, 34, 40, 10);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(18, -108, 34, 40, 10);
      ctx.fill();
      ctx.stroke();
      // 胸甲（上身）
      ctx.fillStyle = white ? '#fff' : '#b3122e';
      ctx.beginPath();
      ctx.roundRect(-44, -104, 88, 56, 14);
      ctx.fill();
      ctx.stroke();
      // 裙甲（下身，更暗）
      ctx.fillStyle = white ? '#fff' : '#7a0e20';
      ctx.beginPath();
      ctx.roundRect(-40, -52, 80, 44, 10);
      ctx.fill();
      ctx.stroke();
      // 胸口核心
      const core = ctx.createRadialGradient(0, -70, 2, 0, -70, 18);
      core.addColorStop(0, '#ffe94d');
      core.addColorStop(.55, '#ff5a2b');
      core.addColorStop(1, '#7a0018');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, -70, 16, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 发光红眼（两层半透明椭圆叠，不用 shadowBlur）
      const eyeGlow = 0.5 + Math.sin(t * 4) * 0.25;
      ctx.fillStyle = 'rgba(255,40,60,' + (0.35 * eyeGlow).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(-18, -88, 11, 8, -0.15, 0, 7);
      ctx.ellipse(18, -88, 11, 8, 0.15, 0, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,90,110,.9)';
      ctx.beginPath();
      ctx.ellipse(-18, -88, 5, 4, -0.15, 0, 7);
      ctx.ellipse(18, -88, 5, 4, 0.15, 0, 7);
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
      if (m.tr >= 2) {
        ctx.font = '600 10px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.fillText(m.tr >= 3 ? '三阶 · 落地冲击' : '二阶 · 双波弹幕', sx, sy - 124);
      }
      return;
    }
    if (m.type === 3) {
      /* spitter 酸液兵：细高身 + 背后圆囊 + 嘴前短吐管，走动轻微前后倾 */
      const ts = performance.now() / 300;
      const lean = Math.sin(ts) * 0.08;
      shadowAt(sx, sy, 16, 7);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(lean);
      ctx.translate(-sx, -sy);
      // 细高身（宽 22、高 40）
      ctx.fillStyle = white ? '#ffffff' : '#3fa65f';
      outline(4);
      ctx.beginPath();
      ctx.ellipse(sx, sy - 20, 11, 20, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 背后圆囊
      ctx.fillStyle = white ? '#fff' : '#2f8a4d';
      ctx.beginPath();
      ctx.arc(sx - 12, sy - 26, 8, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 嘴前短吐管
      ctx.strokeStyle = white ? '#fff' : '#2f8a4d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx + 8, sy - 14); ctx.lineTo(sx + 20, sy - 12);
      ctx.stroke();
      // 单眼
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 30, 6, 7, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(sx + 1, sy - 30, 3, 0, 7);
      ctx.fill();
      ctx.restore();
    } else if (m.type === 1) {
      /* brute 大型怪：宽肩(44)窄髋、头缩进肩、双拳圆角方块、standing 呼吸下压 */
      const tb = performance.now() / 1000;
      const bob = 1 + Math.sin(tb * 2) * 0.03;
      shadowAt(sx, sy, 28, 11);
      ctx.fillStyle = white ? '#ffffff' : '#d7263d';
      outline(4);
      // 宽肩窄髋梯形身
      ctx.beginPath();
      ctx.moveTo(sx - 22, sy - 46 * bob);
      ctx.lineTo(sx + 22, sy - 46 * bob);
      ctx.lineTo(sx + 13, sy);
      ctx.lineTo(sx - 13, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 头（缩进肩膀）
      ctx.fillStyle = white ? '#fff' : '#c2193a';
      ctx.beginPath();
      ctx.arc(sx, sy - 48 * bob, 13, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 两只拳头（圆角方块）
      ctx.fillStyle = white ? '#fff' : '#e8e3d3';
      ctx.beginPath();
      ctx.roundRect(sx - 30, sy - 24, 12, 12, 3);
      ctx.roundRect(sx + 18, sy - 24, 12, 12, 3);
      ctx.fill();
      ctx.stroke();
      // 眼睛（小）
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx - 5, sy - 50 * bob, 3.5, 4, 0, 0, 7);
      ctx.ellipse(sx + 5, sy - 50 * bob, 3.5, 4, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(sx - 5, sy - 50 * bob, 1.8, 0, 7);
      ctx.arc(sx + 5, sy - 50 * bob, 1.8, 0, 7);
      ctx.fill();
    } else if (m.type === 4) {
      /* rime 霜怪：冰晶六边形 + 三尖刺，半透明 0.9 + 亮青 2px 描边 */
      shadowAt(sx, sy, 17, 7);
      ctx.save();
      ctx.globalAlpha = white ? 1 : 0.9;
      ctx.fillStyle = white ? '#ffffff' : '#6b8cff';
      ctx.strokeStyle = '#8ef0ff';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      // 六边形身体
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 3;
        const px = sx + Math.cos(a) * 17, py = sy - 16 + Math.sin(a) * 17;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 三根尖刺
      ctx.fillStyle = white ? '#fff' : '#8ef0ff';
      ctx.beginPath();
      ctx.moveTo(sx - 17, sy - 16); ctx.lineTo(sx - 24, sy - 20); ctx.lineTo(sx - 16, sy - 22);
      ctx.moveTo(sx + 17, sy - 16); ctx.lineTo(sx + 24, sy - 20); ctx.lineTo(sx + 16, sy - 22);
      ctx.moveTo(sx, sy - 33); ctx.lineTo(sx, sy - 42); ctx.lineTo(sx + 4, sy - 31);
      ctx.fill();
      // 眼睛（两点）
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx - 5, sy - 18, 3.5, 4, 0, 0, 7);
      ctx.ellipse(sx + 5, sy - 18, 3.5, 4, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(sx - 5, sy - 18, 1.8, 0, 7);
      ctx.arc(sx + 5, sy - 18, 1.8, 0, 7);
      ctx.fill();
      ctx.restore();
    } else if (m.type === 5) {
      /* bomber 炸弹怪：圆球 + 弯曲引线(末端闪点) + 横向铁箍 */
      const fusing = !!m.fuse;
      const t5 = performance.now() / 1000;
      shadowAt(sx, sy, 15, 6);
      // 身体
      ctx.fillStyle = white ? '#ffffff' : '#e63946';
      outline(4);
      ctx.beginPath();
      ctx.arc(sx, sy - 14, 15, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 横向铁箍
      ctx.strokeStyle = '#3a3a4a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy - 14, 12, -0.2, Math.PI + 0.2);
      ctx.stroke();
      // 顶部弯曲引线
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 28);
      ctx.quadraticCurveTo(sx + 4, sy - 38, sx + 10, sy - 40);
      ctx.stroke();
      // 引线末端闪点
      const hot = fusing ? (Math.sin(t5 * 26) > 0) : true;
      ctx.fillStyle = hot ? '#fff3b0' : '#ff6b35';
      ctx.beginPath();
      ctx.arc(sx + 10, sy - 40, 3.6, 0, 7);
      ctx.fill();
      // 眼睛
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx - 5, sy - 16, 4, 5, 0, 0, 7);
      ctx.ellipse(sx + 5, sy - 16, 4, 5, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(sx - 5, sy - 16, 1.8, 0, 7);
      ctx.arc(sx + 5, sy - 16, 1.8, 0, 7);
      ctx.fill();
    } else if (m.type === 6) {
      /* phase 虚空行者：半透明外圈 + 椭圆身 + 两只细长眼 + 移动残影 */
      const t6 = performance.now() / 1000;
      shadowAt(sx, sy, 17, 7);
      // 移动残影（身后一帧位置，alpha 0.2，不存历史）
      const mvx = (m.tx || m.x) - m.x, mvy = (m.ty || m.y) - m.y;
      const mvl = Math.hypot(mvx, mvy) || 1;
      if (mvl > 0.01) {
        const ox = (mvx / mvl) * 14, oy = (mvy / mvl) * 14;
        ctx.save();
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = '#5a3a9e';
        ctx.beginPath();
        ctx.ellipse(sx - ox, sy - 16 - oy, 11, 15, 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
      // 半透明外圈
      ctx.fillStyle = 'rgba(180,140,255,' + (0.22 + Math.sin(t6 * 3) * 0.08).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(sx, sy - 16, 26, 0, 7);
      ctx.fill();
      // 椭圆身体
      ctx.fillStyle = white ? '#ffffff' : '#5a3a9e';
      outline(4);
      ctx.beginPath();
      ctx.ellipse(sx, sy - 16, 12, 17, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 两只细长眼
      ctx.fillStyle = '#d9b3ff';
      ctx.beginPath();
      ctx.ellipse(sx - 5, sy - 20, 2.5, 6, 0, 0, 7);
      ctx.ellipse(sx + 5, sy - 20, 2.5, 6, 0, 0, 7);
      ctx.fill();
    } else if (m.type === 7) {
      /* 精英：brute 体型放大 1.15 倍 + 暗金 + 王冠 + 脚下光环圈 + 大血条 */
      const t7 = performance.now() / 1000;
      shadowAt(sx, sy, 32, 12);
      // 光环圈（脚下，缩小绘制）
      const ar = m.ar || 0;
      const breathe = 0.6 + 0.4 * Math.sin(t7 * 3);
      const auraCol = m.au === 'haste' ? '255,150,40' : m.au === 'ward' ? '80,170,255' : '180,90,255';
      if (ar > 0) {
        ctx.save();
        ctx.globalAlpha = 0.28 * breathe;
        ctx.fillStyle = 'rgba(' + auraCol + ',1)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, ar, ar * YS, 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1.15, 1.15);
      ctx.translate(-sx, -sy);
      // brute 剪影（宽肩窄髋 + 头缩肩 + 双拳），暗金 + 金色粗描边 4px
      ctx.fillStyle = white ? '#ffffff' : '#b8942e';
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(sx - 22, sy - 46);
      ctx.lineTo(sx + 22, sy - 46);
      ctx.lineTo(sx + 13, sy);
      ctx.lineTo(sx - 13, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 头（缩进肩）
      ctx.beginPath();
      ctx.arc(sx, sy - 48, 13, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 双拳
      ctx.fillStyle = white ? '#fff' : '#e8e3d3';
      ctx.beginPath();
      ctx.roundRect(sx - 30, sy - 24, 12, 12, 3);
      ctx.roundRect(sx + 18, sy - 24, 12, 12, 3);
      ctx.fill();
      ctx.stroke();
      // 眼睛
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx - 5, sy - 50, 3.5, 4, 0, 0, 7);
      ctx.ellipse(sx + 5, sy - 50, 3.5, 4, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#0b0b14';
      ctx.beginPath();
      ctx.arc(sx - 5, sy - 50, 1.8, 0, 7);
      ctx.arc(sx + 5, sy - 50, 1.8, 0, 7);
      ctx.fill();
      // 王冠（三个小三角）
      ctx.fillStyle = white ? '#fff' : '#ffd166';
      ctx.strokeStyle = '#0b0b14';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx - 20, sy - 52); ctx.lineTo(sx - 15, sy - 63); ctx.lineTo(sx - 10, sy - 52);
      ctx.moveTo(sx - 6, sy - 52); ctx.lineTo(sx, sy - 67); ctx.lineTo(sx + 6, sy - 52);
      ctx.moveTo(sx + 10, sy - 52); ctx.lineTo(sx + 15, sy - 63); ctx.lineTo(sx + 20, sy - 52);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();   // 外层视野缩放
      // 大血条（屏幕宽 40%）
      const bw = W * 0.4, bh = 8;
      const bx = sx - bw / 2, by = sy - 90;
      const pct = Math.max(0, m.hp / (m.maxHp || 1));
      ctx.fillStyle = '#0b0b14';
      ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
      ctx.fillStyle = '#3a2030';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(bx, by, bw * pct, bh);
      // 名字
      if (m.name) {
        ctx.font = '900 15px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0b0b14';
        ctx.fillStyle = '#ffe94d';
        ctx.strokeText(m.name, sx, by - 14);
        ctx.fillText(m.name, sx, by - 14);
      }
      return;
    } else if (m.type === 8) {
      /* emberling 焚灵：小型火苗形态，小圆身 + 上飘火舌 + 单只亮眼 */
      const t8 = performance.now() / 120;
      const flick = 1 + Math.sin(t8) * 0.12;
      shadowAt(sx, sy, 13, 5);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1, flick);
      ctx.translate(-sx, -sy);
      ctx.fillStyle = white ? '#ffffff' : '#ff7a2d';
      outline(4);
      ctx.beginPath();
      ctx.arc(sx, sy - 12, 13, 0, 7);
      ctx.fill();
      ctx.stroke();
      // 上飘火舌
      ctx.fillStyle = white ? '#fff' : '#ffd166';
      ctx.beginPath();
      ctx.moveTo(sx - 6, sy - 22); ctx.quadraticCurveTo(sx, sy - 34, sx + 6, sy - 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 单眼
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(sx, sy - 14, 4, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(sx + 1, sy - 14, 2, 0, 7);
      ctx.fill();
      ctx.restore();
    } else if (m.type === 9) {
      /* sentinel 灰烬哨兵：灰黑柱形 + 顶部单眼炮口，原地驻守，不追击 */
      const t9 = performance.now() / 200;
      const spin = Math.sin(t9) * 0.1;
      shadowAt(sx, sy, 20, 9);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(spin);
      ctx.translate(-sx, -sy);
      // 柱身
      ctx.fillStyle = white ? '#ffffff' : '#4a4450';
      outline(4);
      ctx.beginPath();
      ctx.roundRect(sx - 16, sy - 34, 32, 34, 5);
      ctx.fill();
      ctx.stroke();
      // 顶部炮口（单眼）
      ctx.fillStyle = white ? '#fff' : '#2b2730';
      ctx.beginPath();
      ctx.arc(sx, sy - 34, 10, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff9ad5';
      ctx.beginPath();
      ctx.arc(sx, sy - 34, 4.5, 0, 7);
      ctx.fill();
      // 底部基座
      ctx.fillStyle = white ? '#fff' : '#37323d';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 2, 20, 7, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      /* grunt 小杂兵：矮宽三角身 + 单只大眼 + 头顶短角 + 两侧小型镰刀臂 */
      shadowAt(sx, sy, 17, 7);
      ctx.fillStyle = white ? '#ffffff' : '#7b2cbf';
      outline(4);
      // 三角身（底宽 30、高 34）
      ctx.beginPath();
      ctx.moveTo(sx - 15, sy);
      ctx.lineTo(sx + 15, sy);
      ctx.lineTo(sx + 9, sy - 34);
      ctx.lineTo(sx - 9, sy - 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 头顶两只短角
      ctx.fillStyle = white ? '#fff' : '#e8e3d3';
      ctx.beginPath();
      ctx.moveTo(sx - 7, sy - 34); ctx.lineTo(sx - 11, sy - 44); ctx.lineTo(sx - 3, sy - 35);
      ctx.moveTo(sx + 7, sy - 34); ctx.lineTo(sx + 11, sy - 44); ctx.lineTo(sx + 3, sy - 35);
      ctx.fill();
      ctx.stroke();
      // 单只大眼
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 22, 7, 8, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(sx + 1, sy - 22, 3.4, 0, 7);
      ctx.fill();
      // 两只小镰刀臂
      ctx.strokeStyle = white ? '#fff' : '#5a1f92';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx - 14, sy - 18); ctx.lineTo(sx - 24, sy - 10); ctx.lineTo(sx - 18, sy - 4);
      ctx.moveTo(sx + 14, sy - 18); ctx.lineTo(sx + 24, sy - 10); ctx.lineTo(sx + 18, sy - 4);
      ctx.stroke();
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
      /* 光晕用同心圆代替 shadowBlur，节省一次高斯模糊 */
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

  /* 场地环境元素（rubble/ice/lava/rift）：服务端权威，随 hz 快照下发 */
  function drawHazards() {
    const t = performance.now() / 1000;
    for (const h of hzArr) {
      const [sx, sy] = w2s(h.x, h.y);
      const r = h.r * Z;
      ctx.save();
      if (h.t === 'rubble') {
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = 'rgb(140,140,150)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = 'rgba(90,90,100,.5)';
        ctx.fillRect(sx - r * 0.3, sy - r * 0.25 * YS, 14 * Z, 10 * Z);
        ctx.fillRect(sx + r * 0.1, sy + r * 0.05 * YS, 10 * Z, 8 * Z);
        ctx.fillRect(sx - r * 0.05, sy - r * 0.1 * YS, 8 * Z, 7 * Z);
      } else if (h.t === 'ice') {
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = 'rgb(140,220,255)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = 'rgb(180,240,255)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.stroke();
      } else if (h.t === 'lava') {
        const breathe = 0.75 + 0.25 * Math.sin(t * 3);
        ctx.globalAlpha = 0.20 * breathe;
        ctx.fillStyle = 'rgb(255,110,40)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.fill();
      } else if (h.t === 'rift') {
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = 'rgb(170,110,255)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = 'rgb(200,150,255)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const a0 = t * 1.6 + (i / 3) * Math.PI * 2;
          const rr = r * (0.35 + i * 0.25);
          ctx.beginPath();
          ctx.arc(sx, sy, rr, a0, a0 + 1.6);
          ctx.stroke();
        }
      } else if (h.t === 'ash') {
        /* 余烬天穹落灰区：灰粉半透明 + 飘落灰点 */
        const breathe = 0.75 + 0.25 * Math.sin(t * 2.4);
        ctx.globalAlpha = 0.22 * breathe;
        ctx.fillStyle = 'rgb(255,154,213)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = 'rgb(180,130,140)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,154,213,.7)';
        for (let i = 0; i < 5; i++) {
          const ax = sx + (Math.sin(t * 1.4 + i * 2.1) * r * 0.8);
          const ay = sy + (Math.cos(t * 1.2 + i * 1.7) * r * 0.8 * YS);
          ctx.beginPath();
          ctx.arc(ax, ay, 2 * Z, 0, 7);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /* 地面持续实体（地雷/炮台/毒池/陨石预警）：不进快照，靠 effects 事件维护 */
  function drawGroundFx() {
    for (const g of ground) {
      const [sx, sy] = w2s(g.x, g.y);
      if (g.type === 'mine') {
        const blink = Math.sin(performance.now() / 120) > 0;
        const r = 5 * Z;
        ctx.fillStyle = blink ? '#ff5b5b' : '#c22626';
        ctx.beginPath();
        ctx.arc(sx, sy - 6, r, 0, 7);
        ctx.fill();
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (g.type === 'turret') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(Z, Z);
        ctx.fillStyle = '#3a3a4a';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-14, -8, 28, 16, 4);
        ctx.fill(); ctx.stroke();
        ctx.save();
        ctx.rotate(g.ang || 0);
        ctx.fillStyle = '#6a6a7a';
        ctx.beginPath();
        ctx.roundRect(0, -4, 22, 8, 3);
        ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.restore();
      } else if (g.type === 'puddle') {
        ctx.fillStyle = 'rgba(90,230,120,.18)';
        ctx.beginPath();
        ctx.ellipse(sx, sy - 8, g.r * Z, g.r * Z * YS, 0, 0, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,230,120,.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (g.type === 'minefire') {
        /* 连锁爆破的火圈：橙红半透明 + 呼吸效果（不与灰烬领域的暗紫混色） */
        const br = 0.85 + 0.15 * Math.sin(performance.now() / 110);
        const fade = Math.min(1, Math.max(0, (g.life - g.t) / 0.4));   /* 最后 0.4s 淡出 */
        const rr = g.r * Z * br;
        ctx.fillStyle = 'rgba(255,110,40,' + (0.20 * fade).toFixed(2) + ')';
        ctx.beginPath();
        ctx.ellipse(sx, sy - 8, rr, rr * YS, 0, 0, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,150,60,' + (0.65 * fade).toFixed(2) + ')';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,205,80,' + (0.18 * fade).toFixed(2) + ')';
        ctx.beginPath();
        ctx.ellipse(sx, sy - 8, rr * 0.55, rr * 0.55 * YS, 0, 0, 7);
        ctx.fill();
      } else if (g.type === 'meteorwarn') {
        const k = g.t / g.life;
        const r = g.r * (1 - k * 0.9) * Z;
        ctx.strokeStyle = 'rgba(255,122,61,' + (0.4 + k * 0.5).toFixed(2) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 10, r, r * YS, 0, 0, 7);
        ctx.stroke();
      }
    }
    /* 持续地面圈：毒池 / 地雷火已在 effects 层绘制，此处仅补充绽放、余震、灰烬领域三种，
       避免同一圈重复叠加。颜色按 kind 区分，最后 0.4s 按剩余秒数淡出 */
    for (const g of pudArr) {
      const col = g.k === 'bloom' ? '150,255,120' : g.k === 'aftershock' ? '255,170,70' : g.k === 'flame' ? '150,70,255' : '';
      if (!col) continue;
      const [sx, sy] = w2s(g.x, g.y);
      const fade = Math.min(1, Math.max(0, g.l / 0.4));
      const br = 0.9 + 0.1 * Math.sin(performance.now() / 140);
      const rr = g.r * Z * br;
      ctx.fillStyle = 'rgba(' + col + ',' + (0.16 * fade).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(sx, sy - 8, rr, rr * YS, 0, 0, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(' + col + ',' + (0.55 * fade).toFixed(2) + ')';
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
      } else if (pr.kind === 3) {
        /* 冰锥箭：淡蓝三角 + 拖尾 */
        const a = pr.spin || 0;
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(142,240,255,.25)';
        ctx.beginPath(); ctx.ellipse(-12, 0, 16, 4, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#bfefff';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(15, 0); ctx.lineTo(-4, -7); ctx.lineTo(-4, 7); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (pr.kind === 4) {
        /* 回旋镖：旋转的黄绿三叶 */
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(pr.spin || 0);
        ctx.fillStyle = '#b8f05a';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 3; i++) {
          ctx.save();
          ctx.rotate(i * (Math.PI * 2 / 3));
          ctx.beginPath();
          ctx.moveTo(0, 0); ctx.lineTo(20, -8); ctx.lineTo(22, 0); ctx.lineTo(20, 8);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = '#ffe94d';
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (pr.kind === 5) {
        /* 血刃：红色长条 + 血雾 */
        const a = pr.spin || 0;
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(224,30,55,.22)';
        ctx.beginPath(); ctx.ellipse(-16, 0, 22, 8, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#e01e37';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(20, 0); ctx.lineTo(0, -5); ctx.lineTo(-14, -3); ctx.lineTo(-14, 3); ctx.lineTo(0, 5);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (pr.kind === 6) {
        /* 剑刃回旋：绿色剑气弧 */
        const a = pr.spin || 0;
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(91,255,157,.22)';
        ctx.beginPath(); ctx.ellipse(-14, 0, 18, 6, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#5bff9d';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(18, 0); ctx.lineTo(-2, -7); ctx.lineTo(-14, 0); ctx.lineTo(-2, 7);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (pr.kind === 7) {
        /* 穿心弩：木色箭矢 */
        const a = pr.spin || 0;
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(255,159,67,.20)';
        ctx.beginPath(); ctx.ellipse(-12, 0, 16, 3, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff9f43';
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(16, 0); ctx.lineTo(-2, -4); ctx.lineTo(-2, 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(-18, -2, 16, 4);
        ctx.strokeRect(-18, -2, 16, 4);
        ctx.restore();
      } else if (pr.kind === 8) {
        /* 圣光射线：金色锁线激光 */
        const a = pr.spin || 0;
        ctx.save();
        ctx.translate(sx, sy - 22);
        ctx.rotate(a);
        ctx.strokeStyle = 'rgba(255,233,77,.65)';
        ctx.lineWidth = 20;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(560, 0); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(560, 0); ctx.stroke();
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
      /* 敌方弹幕统一为红色，便于辨识 */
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
        ctx.fillStyle = e.orange ? '#ff7a3d' : (e.big ? '#ff9f43' : '#ffd166');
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
      } else if (e.type === 'phase') {
        /* 虚空行者闪现：落地一圈紫影 */
        const r = 20 + k * 26;
        ctx.strokeStyle = 'rgba(180,140,255,' + (1 - k).toFixed(2) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 16, r, r * YS, 0, 0, 7);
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
        if (e.full) {
          /* 火龙卷：360° 环烧 */
          const g = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
          g.addColorStop(0, 'rgba(255,233,77,.7)');
          g.addColorStop(0.7, 'rgba(255,159,67,.35)');
          g.addColorStop(1, 'rgba(240,0,60,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, R, 0, 7);
          ctx.fill();
        } else {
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
        }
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
      } else if (e.type === 'evolve') {
        /* 进化：脚下生成一圈金环 + 飘字 */
        const r = 20 + k * 70;
        ctx.strokeStyle = '#ffe94d';
        ctx.lineWidth = 6 * (1 - k);
        ctx.beginPath();
        ctx.arc(sx, sy - 26, r, 0, 7);
        ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy - 26, r * 0.7, 0, 7);
        ctx.stroke();
        ctx.font = '900 22px "Arial Black", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#0b0b14';
        ctx.fillStyle = '#ffe94d';
        const evyy = sy - 82 - k * 30;
        ctx.strokeText('⚡ ' + (WNAME[e.wid] || e.wid) + ' 进化', sx, evyy);
        ctx.fillText('⚡ ' + (WNAME[e.wid] || e.wid) + ' 进化', sx, evyy);
      } else if (e.type === 'roar') {
        const r = 46 + k * 150;
        ctx.strokeStyle = 'rgba(255,46,99,' + (1 - k).toFixed(2) + ')';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(sx, sy - 70, r, 0, 7);
        ctx.stroke();
      } else if (e.type === 'storm') {
        const r = (e.r || 260) * Z * (0.7 + k * 0.3);
        ctx.strokeStyle = 'rgba(142,240,255,' + (1 - k).toFixed(2) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r, r * YS, 0, 0, 7);
        ctx.stroke();
        if (e.pts && e.pts.length > 1) {
          ctx.strokeStyle = 'rgba(142,240,255,.5)';
          ctx.lineWidth = 2;
          for (let i = 1; i < e.pts.length; i++) {
            const [px, py] = w2s(e.pts[i].x, e.pts[i].y);
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            const jx = sx + (px - sx) * (0.6 + Math.random() * 0.3);
            const jy = sy + (py - sy) * (0.6 + Math.random() * 0.3);
            ctx.lineTo(jx, jy);
            ctx.lineTo(px, py - 20);
            ctx.stroke();
          }
        }
      } else if (e.type === 'meteor') {
        const r = (e.r || 150) * Z * (0.3 + k * 1.2);
        ctx.fillStyle = 'rgba(255,122,61,' + (1 - k).toFixed(2) + ')';
        ctx.beginPath();
        ctx.ellipse(sx, sy - 10, r, r * YS, 0, 0, 7);
        ctx.fill();
        ctx.strokeStyle = '#0b0b14';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (e.type === 'heal') {
        ctx.fillStyle = 'rgba(90,230,120,' + (1 - k).toFixed(2) + ')';
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const rr = 8 + k * 30;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(a) * rr, sy - 30 - k * 50, 3, 0, 7);
          ctx.fill();
        }
      } else if (e.type === 'revivecross') {
        /* 金色十字：救援成功 */
        const s = 10 + k * 18;
        ctx.strokeStyle = '#ffe94d';
        ctx.lineWidth = 6 * (1 - k);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 30 - s); ctx.lineTo(sx, sy - 30 + s);
        ctx.moveTo(sx - s, sy - 30); ctx.lineTo(sx + s, sy - 30);
        ctx.stroke();
      } else if (e.type === 'turretshoot') {
        const [tx, ty] = w2s(e.tx, e.ty);
        ctx.strokeStyle = 'rgba(255,233,77,.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 8);
        ctx.lineTo(tx, ty - 16);
        ctx.stroke();
      } else if (e.type === 'blood') {
        const r = 10 + k * 22;
        ctx.fillStyle = 'rgba(224,30,55,' + (0.4 * (1 - k)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy - 20, r, 0, 7);
        ctx.fill();
      } else if (e.type === 'iceshatter') {
        /* 裂霜棱镜：冰蓝扩散环 + 3~5 根短冰刺 */
        const R = (e.r || 90) * Z * (0.35 + k * 0.75);
        ctx.strokeStyle = 'rgba(142,240,255,' + (0.9 * (1 - k)).toFixed(2) + ')';
        ctx.lineWidth = 4 * (1 - k) + 1;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 10, R, R * YS, 0, 0, 7);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(191,239,255,' + (0.85 * (1 - k)).toFixed(2) + ')';
        ctx.lineWidth = 3;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + k * 1.2;
          const r0 = R * 0.35, r1 = R * (0.75 + 0.25 * (i % 2));
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * r0, sy - 10 + Math.sin(a) * r0 * YS);
          ctx.lineTo(sx + Math.cos(a) * r1, sy - 10 + Math.sin(a) * r1 * YS);
          ctx.stroke();
        }
      } else if (e.type === 'bloodheal') {
        /* 噬血之刃回血：绿色加号往上飘 */
        const s = 7 * (1 - k * 0.3);
        const yy = sy - 40 - k * 34;
        ctx.strokeStyle = 'rgba(90,230,120,' + (1 - k).toFixed(2) + ')';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, yy - s); ctx.lineTo(sx, yy + s);
        ctx.moveTo(sx - s, yy); ctx.lineTo(sx + s, yy);
        ctx.stroke();
      } else if (e.type === 'slam') {
        /* 落地冲击波：由 0 扩到 r 的半透明白环 */
        const R = (e.r || 150) * Z * Math.max(0.05, k);
        ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k).toFixed(2) + ')';
        ctx.lineWidth = 5 * (1 - k);
        ctx.beginPath();
        ctx.ellipse(sx, sy - 10, R, R * YS, 0, 0, 7);
        ctx.stroke();
      } else if (e.type === 'gearing') {
        /* 拾取装备：套装色地面光环 + 三颗上升粒子（颜色取自 GEAR_CN → SET_CN） */
        const def = GEAR_CN[e.gid];
        const col = (def && SET_CN[def.set]) ? SET_CN[def.set].color : '#ffe94d';
        const R = (26 + k * 34) * Z;
        ctx.strokeStyle = hexToRgba(col, (1 - k) * 0.9);
        ctx.lineWidth = 4 * (1 - k);
        ctx.beginPath();
        ctx.ellipse(sx, sy - 6, R, R * YS, 0, 0, 7);
        ctx.stroke();
        ctx.fillStyle = hexToRgba(col, (1 - k) * 0.85);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + k * 2.4;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(a) * R * 0.55, sy - 12 - k * 40 - i * 6, 3.2 * (1 - k) + 1, 0, 7);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  /* ================= 主循环 ================= */
  function stepEntities(dt) {
    /* interpTau 通常为 1/16，ping 超过 200ms 时放宽至 0.08~0.35，
       避免高延迟下快照位置逐跳修正 */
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
    for (let i = ground.length - 1; i >= 0; i--) {
      ground[i].t += dt;
      if (ground[i].t >= ground[i].life) ground.splice(i, 1);
    }
    if (hurtFlash > 0) hurtFlash = Math.max(0, hurtFlash - dt * 2.6);
    if (eliteBannerT > 0) eliteBannerT = Math.max(0, eliteBannerT - dt);
    if (freezeFlash > 0) freezeFlash = Math.max(0, freezeFlash - dt);
    if (rageFlash.size) {
      const now = performance.now();
      for (const [k, v] of rageFlash) if (v < now) rageFlash.delete(k);
    }
  }

  /* 每帧为每个单位 new 包装对象，200 个怪物时徒增 GC 压力，此处复用 */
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
    drawHazards();
    drawOrbs();
    drawGroundFx();

    const actors = collectActors();
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      if (a.p) drawPlayer(a.p, a.p.id === myId);
      else drawMonster(a.m);
    }

    drawProjectiles();
    drawMBullets();
    drawFx();

    // 精英击杀飘字（屏幕上方 1/4，1.2 秒淡出）
    if (eliteBannerT > 0) {
      const a = Math.min(1, eliteBannerT / 0.3);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '900 26px "Arial Black", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0b0b14';
      ctx.fillStyle = '#ffe94d';
      ctx.strokeText('精英击杀 · 获得一次强化', W / 2, H * 0.25);
      ctx.fillText('精英击杀 · 获得一次强化', W / 2, H * 0.25);
      ctx.restore();
    }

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
    if (freezeFlash > 0) {
      /* 冰封：全屏淡蓝滤镜 */
      ctx.fillStyle = `rgba(142,240,255,${Math.min(0.3, freezeFlash * 0.3)})`;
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

    /* 帧率：每 0.5 秒计算一次，仅在开启显示时访问 DOM */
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
    { id: 'standard', name: '主线', desc: '四张图 · 40 关通关' },
    { id: 'horde', name: '狂潮', desc: '无限 · Boss 每 5 关' },
    { id: 'onelife', name: '一命', desc: '无复活 · 40 关' },
  ];
  const CHDEFS = [
    { id: 'swarm', name: '群体', desc: '每关怪数量 +40%' },
    { id: 'frenzy', name: '狂暴', desc: '怪攻速 +25%' },
    { id: 'tank', name: '铁皮', desc: '怪生命 +35%' },
    { id: 'greed', name: '贪婪', desc: '掉落 +1，怪生命 +25%' },
    { id: 'burnout', name: '燃尽', desc: '技能冷却 +30%' },
    { id: 'fragile', name: '脆皮', desc: '最大生命 −25%' },
    { id: 'rush', name: '速通', desc: '每关限时 75 秒，超时扣分' },
    { id: 'elite', name: '精英狂潮', desc: '精英出现概率 ×2' },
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

    /* 挑战词条：房主可选 0~3 个，数量越多结算分越高；rush 与狂潮互斥 */
    const chbox = $('challenges');
    if (chbox) {
      chbox.innerHTML = '';
      const sel = (hub && hub.ch) || [];
      const hordeMode = cur === 'horde';
      for (const c of CHDEFS) {
        const on = sel.includes(c.id);
        const locked = hordeMode && c.id === 'rush';
        const b = document.createElement('button');
        b.className = 'mode' + (on ? ' on' : '') + (locked ? ' off' : '');
        b.textContent = c.name + (on ? ' ✓' : '');
        b.title = locked ? (c.desc + '（狂潮互斥）') : c.desc;
        b.disabled = locked;
        b.onclick = () => {
          if (!isHost()) { toast('房主决定词条'); return; }
          const nx = on ? sel.filter(x => x !== c.id) : [...sel, c.id];
          if (nx.length > 3) { toast('最多勾 3 个词条'); return; }
          if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'ch', list: nx }));
        };
        chbox.appendChild(b);
      }
    }
    const chBestEl = $('chBest');
    if (chBestEl && hub && hub.best) {
      const b = hub.best;
      chBestEl.textContent = '挑战最高分 · 主线 ' + (b.standard || 0) + ' · 一命 ' + (b.onelife || 0) + ' · 狂潮 ' + (b.horde || 0);
    }

    /* 地图选择：主线/一命可选，决定起始地图与关卡；狂潮固定第 1 关，不可选 */
    const maprow = $('maprow');
    const showMaps = !!cur && cur !== 'horde';
    if (maprow) maprow.classList.toggle('hidden', !showMaps);
    const mapbox = $('maps');
    if (mapbox) {
      mapbox.innerHTML = '';
      const maps = hub && hub.maps ? hub.maps : 1;
      const curMap = hub && hub.mapIdx ? hub.mapIdx : 1;
      for (let mi = 1; mi <= 5; mi++) {
        const mp = MAP_PALETTE[mi];
        const locked = mi > maps;
        const b = document.createElement('button');
        b.className = 'mode' + (curMap === mi ? ' on' : '');
        b.textContent = (locked ? '🔒 ' : '') + mp.name;
        b.disabled = locked;
        b.onclick = () => {
          if (!isHost()) { toast('房主决定地图'); return; }
          if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'map', idx: mi }));
        };
        mapbox.appendChild(b);
      }
    }
    const mapHintEl = $('mapHint');
    if (mapHintEl && showMaps) {
      const curMap = hub && hub.mapIdx ? hub.mapIdx : 1;
      const mp = MAP_PALETTE[curMap] || MAP_PALETTE[1];
      mapHintEl.textContent = '从 ' + mp.name + ' · 第 ' + ((curMap - 1) * 10 + 1) + ' 关 开始';
    }

    const me = P.get(myId);
    const ready = hub && hub.readyMap ? !!hub.readyMap[myId] : !!(me && me.ready);
    const rb = $('readyBtn');
    rb.textContent = ready ? '取消准备' : '准备';
    rb.disabled = !cur;
    const hint = $('modeHint');
    if (!cur) hint.textContent = '先选模式';
    else if (isHost()) hint.textContent = '当前模式：' + (MODEDEFS.find(m => m.id === cur) || {}).name + (cur === 'horde' ? '（狂潮固定第 1 关，不选图）' : '') + (ready ? '（已准备，等其他人）' : '');
    else hint.textContent = '房主选模式，等 TA 开始';
  }

  function onRunover(s) {
    $('deadnote').classList.add('hidden');
    if (s.win) {
      $('roTitle').textContent = '通关！';
      const info = mapInfoOf(s.stage);
      $('roStageLine').textContent = info.name + ' · ' + info.inner + ' / 10';
    } else {
      $('roTitle').textContent = '本局结束';
      $('roStageLine').textContent = '到达第 ' + s.stage + ' 关';
    }
    $('roKills').textContent = s.kills;
    $('roBoss').textContent = s.bossKills;
    $('roDowns').textContent = s.downs || 0;
    const scoreEl = $('roScore');
    if (scoreEl) scoreEl.textContent = (s.score || 0) + ((s.mods && s.mods.length) ? '（词条 ×' + s.mods.length + '）' : '');
    const secs = Math.max(0, s.secs || 0);
    $('roTime').textContent = Math.floor(secs / 60) + ' 分 ' + (secs % 60) + ' 秒';
    $('roCores').textContent = '+' + s.cores;
    $('roTotal').textContent = s.totalCores;
    const bags = s.bags || 0;
    $('roGear').textContent = '装备库 ' + bags + '/60' + (s.bagFull ? '（已满，带不出的会丢）' : '');
    $('roIns').textContent = '已登记回保 ×' + (s.insuredN || 0) + (s.insuredN ? '（30 分钟后返还）' : '') + ' · 遗失 ×' + (s.lostN || 0);
    $('runover').classList.remove('hidden');
    setInputLock(true);
    gearInv = null;   /* 回基地后重新请求装备库 */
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

  /* 启动时读取视野存档；默认值依赖 IS_TOUCH，故在 initTouch() 之后调用 */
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
    initHudItemTips();
    checkOrientation();
    restoreMute();
    restoreVolume();
    showUrl();
    initZoom();
    requestAnimationFrame(frame);

    const copyBtn = $('copybtn');
    if (copyBtn) copyBtn.addEventListener('click', copyUrl);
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

    /* 基地：装备库 / 人物 面板 */
    const bc = $('btnChar'), bb = $('btnBag');
    if (bc) bc.addEventListener('click', () => openGearPanel('char'));
    if (bb) bb.addEventListener('click', () => openGearPanel('bag'));
    const tabC = $('gearTabChar'), tabB = $('gearTabBag');
    if (tabC) tabC.addEventListener('click', () => { gearTab = 'char'; gearSel = null; renderGearPanel(); hideTip(); });
    if (tabB) tabB.addEventListener('click', () => { gearTab = 'bag'; renderGearPanel(); hideTip(); });
    const gclose = $('gearClose');
    if (gclose) gclose.addEventListener('click', closeGearPanel);

    /* 设置（视野 / 音量 / 音效） */
    const setbtn = $('setbtn');
    if (setbtn) setbtn.addEventListener('click', () => $('setbox').classList.toggle('hidden'));
    const zoomSlider = $('zoomslider');
    if (zoomSlider) zoomSlider.addEventListener('input', (e) => applyZoom(parseFloat(e.target.value)));
    const zoomReset = $('zoomreset');
    if (zoomReset) zoomReset.addEventListener('click', () => applyZoom(IS_TOUCH ? Z_DEF_TOUCH : Z_DEF_DESK));
    const volSlider = $('volslider');
    if (volSlider) {
      volSlider.value = String(Math.round((window.SFX && SFX.getVolume ? SFX.getVolume() : 1) * 100));
      volSlider.addEventListener('input', (e) => applyVolume(e.target.value, true));
      volSlider.addEventListener('change', (e) => applyVolume(e.target.value));
    }
    const sfxBtn = $('sfxbtn');
    if (sfxBtn) sfxBtn.addEventListener('click', toggleMute);
    const setclose = $('setclose');
    if (setclose) setclose.addEventListener('click', () => $('setbox').classList.add('hidden'));
    document.addEventListener('click', (e) => {
      const box = $('setbox');
      if (box && !box.classList.contains('hidden') && e.target && !e.target.closest('#setbox') && !e.target.closest('#setbtn')) {
        box.classList.add('hidden');
      }
    });

    /* 暂停面板中的「退出本局」：按阵亡处理；一命模式直接出局，单人模式直接结算并返回基地 */
    const quitBtn = $('quitbtn');
    if (quitBtn) quitBtn.addEventListener('click', () => {
      $('pausebox').classList.add('hidden');
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'quit' }));
    });

    window.addEventListener('resize', () => { resize(); makeHalftone(); checkOrientation(); });
    toast(IS_TOUCH ? '左下摇杆走动，右下暂停，攻击是自动的' : '按 WASD 或方向键移动，攻击是自动的');

    connect();
  }

  boot();
})();
