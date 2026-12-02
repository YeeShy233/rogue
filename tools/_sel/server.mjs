import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8731);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  /* 极轻量健康检查：隧道守护和排障用的，不走 snapshot、不碰游戏状态 */
  if ((req.url || '').split('?')[0] === '/healthz') {
    const body = JSON.stringify({ ok: true, players: players.size, uptime: Math.round(process.uptime()) });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }

  /* 压测计时结果：PERF=1 才有数据，正常跑返回 enabled:false */
  if ((req.url || '').split('?')[0] === '/perf') {
    const n = perfTicks.length;
    let p50 = 0, p99 = 0, max = 0;
    if (n) {
      const s = perfTicks.slice().sort((a, b) => a - b);
      p50 = s[Math.floor(n * 0.5)];
      p99 = s[Math.min(n - 1, Math.floor(n * 0.99))];
      max = s[n - 1];
    }
    const body = JSON.stringify({ enabled: PERF, n, p50: +p50.toFixed(2), p99: +p99.toFixed(2), max: +max.toFixed(2) });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }

  /* 前端错误上报：唯一新增的 HTTP 路由，只收 POST，body 超过 4KB 截断 */
  if (req.method === 'POST' && (req.url || '').split('?')[0] === '/client-log') {
    let body = '';
    let cut = false;
    req.on('data', (c) => {
      if (body.length >= 4096) { cut = true; return; }
      body += c.toString('utf8');
      if (body.length > 4096) { body = body.slice(0, 4096); cut = true; }
    });
    req.on('end', () => {
      const text = body.replace(/\s+/g, ' ');
      const line = new Date().toISOString() + ' ' + (cut ? '[cut] ' : '') + text + '\n';
      try {
        const dir = path.join(ROOT, 'tools', 'logs');
        fs.mkdirSync(dir, { recursive: true });
        const d = new Date();
        const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
        fs.appendFileSync(path.join(dir, 'client-' + stamp + '.log'), line);
      } catch (e) { /* 日志写不进去也不能把服务端带崩 */ }
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
    });
    req.on('error', () => { try { res.writeHead(400); res.end(); } catch (e) { /* 已断开 */ } });
    return;
  }

  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  const file = path.resolve(PUB, '.' + url);
  if (!file.startsWith(PUB)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });

/* ================= 游戏状态 ================= */
const WORLD_R = 1600;
const BASE_R = 300;               /* 基地圆形平台的活动半径 */
const TICK_MS = 50;
/* Windows 上 setInterval(50) 实际是 ~62ms 一跳（15.6ms 定时器粒度），
   如果 DT 写死 0.05，整局游戏只有八成速度。所以 DT 按真实间隔算，跳得慢就一步走远点。 */
let DT = TICK_MS / 1000;
let lastLoopAt = Date.now();
let tickN = 0;
let seq = 1;

/* 压测计时：PERF=1 才记录每 tick 实际耗时，正常跑零开销 */
const PERF = process.env.PERF === '1';
const perfTicks = [];

const players = new Map();   // id -> player
const sockets = new Map();   // id -> ws
let monsters = [];
let orbs = [];
let effects = [];
let projectiles = [];

const rnd = (a, b) => a + Math.random() * (b - a);
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };

/* 四张主线图：服务端按绝对关卡算难度，客户端只拿名字/两色/强调色 */
const MAPS = [
  { id: 1, name: '锈铁城郊', start: 1,  end: 10, bg: ['#241647', '#1b1033'], accent: '#ffe94d' },
  { id: 2, name: '冻雾矿坑', start: 11, end: 20, bg: ['#16283a', '#0d1a26'], accent: '#8ef0ff' },
  { id: 3, name: '熔血裂谷', start: 21, end: 30, bg: ['#2e1414', '#1b0b0b'], accent: '#ff7a3d' },
  { id: 4, name: '虚空王座', start: 31, end: 40, bg: ['#1a0f2b', '#0c0716'], accent: '#b48cff' },
];
const mapIdxOf = (st) => Math.max(1, Math.min(4, Math.ceil(st / 10)));

const BOSS_EVERY_OVERRIDE = Number(process.env.BOSS_EVERY) || 0;   /* 环境变量仍可覆盖（给 8800 加速服留着） */
let bossEvery = 10;               /* 每局开局按 mode 设定：standard 10 / horde 5 / onelife 10 */
let mode = null;                  /* 'standard' | 'horde' | 'onelife' | null(未选) */
let mapIdx = 1;                   /* 房主选中的图下标（1~4），只有主线模式用它起步 */
let phase = 'hub';                /* 'hub'(基地) | 'playing'(局内) */
let settlePending = false;        /* 全灭后本 tick 收尾结算 */
let revivedStage = false;         /* 本关是否已经跑过复活 */
const stageIsBoss = (stage) => stage % bossEvery === 0;
const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : Math.round((10 + (stage - 1) * 2) * (mode === 'horde' ? 1.25 : 1));
const STAGE_SETTLE = 2;          /* 打完最后一怪，等 2 秒再结算 */
let waveStage = 0, waveLeft = 0; /* 每关固定的出怪额度 */
let bossStageDone = 0;           /* 已经打过的 Boss 关，防结算窗口内又刷一只满血 Boss */
let hostId = null;               /* 房主＝第一个进来的人，关卡进度跟着他走 */
const SEAT_TTL = 10 * 60 * 1000; /* 断线后角色留 10 分钟，回来还是原来那个 */
const seats = new Map();         /* token -> { p, wasHost, at } */
function hostPlayer() {
  const h = hostId !== null ? players.get(hostId) : null;
  if (h) return h;
  /* 原房主走了：交给等级最高的那个，等级一样就随机挑一个 */
  let top = 0;
  const pool = [];
  for (const p of players.values()) {
    if (p.level > top) { top = p.level; pool.length = 0; pool.push(p); }
    else if (p.level === top) pool.push(p);
  }
  const best = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  hostId = best ? best.id : null;
  return best;
}

function makePlayer(id, name) {
  return {
    id, name: String(name || '无名氏').slice(0, 12),
    user: '', token: '',
    x: rnd(-120, 120), y: rnd(-120, 120),
    dirx: 0, diry: 0, vx: 0, vy: 0,
    hp: 120, maxHp: 120, speed: 260,
    dmg: 14, atkSpeed: 2.1, range: 280, crit: 0.06, critMul: 2,
    exp: 0, need: 10, level: 1, kills: 0, bossKills: 0, stageExp: 0,
    stage: 1, stageKills: 0, stageNeed: stageNeedFor(1), ready: false,
    intermission: false, pending: 0, pendingTotal: 0, rerolls: 0, paused: false,
    clearT: 0,
    alive: true, up: false, offers: [],
    inGame: false,
    cd: 0, flash: 0, slowT: 0,
    weapons: {},
    cdShield: 0.6, cdChain: 1.2, cdBurst: 0.2, cdFlame: 0.8, cdFrost: 1.0, cdDagger: 1.4,
  };
}

/* ================= 局外：账号 / 晶核 / 升级项 ================= */
const DATA_DIR = path.join(ROOT, 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');

const META_UP = {
  atk:   { name: '力量', desc: '初始攻击 +2',    max: 10, price: (lv) => 25 + 15 * lv },
  hp:    { name: '体魄', desc: '最大生命 +15',   max: 10, price: (lv) => 25 + 15 * lv },
  spd:   { name: '身法', desc: '移速 +3%',       max: 8,  price: (lv) => 40 + 20 * lv },
  range: { name: '精研', desc: '攻击范围 +12',   max: 8,  price: (lv) => 30 + 15 * lv },
  crit:  { name: '锋刃', desc: '暴击率 +2%',     max: 8,  price: (lv) => 45 + 25 * lv },
  cdmg:  { name: '重击', desc: '暴击伤害 +0.1倍', max: 6,  price: (lv) => 60 + 30 * lv },
};
const MODES = {
  standard: { name: '主线', mul: 1.0, cap: 40 },
  horde:    { name: '狂潮', mul: 1.3, cap: 0 },   /* 0 = 不封顶 */
  onelife:  { name: '一命', mul: 1.5, cap: 40 },
};

let accounts = { v: 1, users: Object.create(null) };
function loadAccounts() {
  try {
    const j = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
    /* users 一律转成无原型的表：这样 '__proto__' 之类的键存进来也只是一条普通账号，
       不会去改原型（改原型会让"用户名已存在"全判重、登录还会拿到奇怪的 u） */
    if (j && j.users && typeof j.users === 'object') {
      const users = Object.create(null);
      for (const k of Object.keys(j.users)) users[k] = j.users[k];
      j.users = users;
      accounts = j;
    }
  } catch (e) { accounts = { v: 1, users: Object.create(null) }; }  /* 文件坏/不存在就当空档，别崩 */
}
function saveAccounts() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = ACCOUNTS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(accounts));
    fs.renameSync(tmp, ACCOUNTS_FILE);
  } catch (e) { console.error('[accounts] 写盘失败', e.message); }
}
function metaOf(u) {
  return u ? { cores: u.cores, totalCores: u.totalCores, up: u.up, bestStage: u.bestStage, bestKills: u.bestKills, runs: u.runs } : null;
}
function applyMeta(p, meta) {
  const up = (meta && meta.up) || {};
  p.dmg += (up.atk || 0) * 2;
  p.maxHp += (up.hp || 0) * 15; p.hp = p.maxHp;
  p.speed = Math.round(p.speed * (1 + (up.spd || 0) * 0.03));
  p.range += (up.range || 0) * 12;
  p.crit = Math.min(1, p.crit + (up.crit || 0) * 0.02);
  p.critMul += (up.cdmg || 0) * 0.1;
}

const SESSION_TTL = 30 * 24 * 3600 * 1000;
const validUserRe = /^[\u4e00-\u9fa5A-Za-z0-9_]{2,16}$/;
/* __proto__/constructor 这类名字本身能过字符校验，但拿来当账号键会踩到对象原型链，
   要么把 users 的原型改掉，要么让 scryptSync 拿到 undefined 直接抛——一律挡在门外 */
const RESERVED_USERS = new Set(['__proto__', 'constructor', 'prototype']);
function validUser(s) { return validUserRe.test(s) && !RESERVED_USERS.has(s); }
/* 账号表一律按"自有键"查，别让原型链上的东西混进来 */
function getUser(name) {
  return (accounts.users && Object.prototype.hasOwnProperty.call(accounts.users, name)) ? accounts.users[name] : null;
}
function newSessionId() { return crypto.randomBytes(32).toString('hex'); }
function findUserBySession(session) {
  for (const [name, u] of Object.entries(accounts.users)) {
    for (const s of (u.sessions || [])) {
      if (s.id === session && Date.now() - s.at < SESSION_TTL) return { name, u };
    }
  }
  return null;
}
function addSession(u) {
  u.sessions = u.sessions || [];
  const sid = newSessionId();
  u.sessions.push({ id: sid, at: Date.now() });
  u.sessions = u.sessions.filter((s) => Date.now() - s.at < SESSION_TTL).slice(-5);
  return sid;
}

/* 关卡结算：暂停全场，把攒下的经验一次性兑成升级次数 */
function clearStage(p) {
  if (p.intermission) return;
  monsters = []; mbullets = [];   /* 结算这一刻场上清干净，别带着怪进选卡 */
  p.ready = false;
  p.clearT = 0;
  p.intermission = true;
  /* 打通某张图的最后一关（该图 end 关）→ 解锁下一张图（上限 4）。
     两个条件：只在主线里算；而且得是这个玩家本来就有权限打这张图——
     跟着房主蹭别人的图可以玩，但打完不给自己解锁，想开后面的图得自己开局再打一遍 */
  const mpEnd = MAPS[mapIdxOf(p.stage) - 1];
  if (mode === 'standard' && mpEnd && p.stage === mpEnd.end) {
    const u = accounts.users[p.user];
    if (u && (u.maps || 1) >= mapIdx) {
      u.maps = Math.max(u.maps || 1, Math.min(4, mapIdxOf(p.stage) + 1));
    }
  }
  p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
  /* 清关复活：本关第一次结算时，把所有倒地的队友拉起来（一命模式不复活） */
  if (!revivedStage) { revivedStage = true; reviveDeadPlayers(); }
  for (const o of orbs) {
    if (!o.got && d2(p, o) < 1200 * 1200) { o.got = true; p.exp += o.v; p.stageExp += o.v; }
  }
  let ups = 0;
  while (p.exp >= p.need) {
    p.exp -= p.need;
    p.level++;
    p.need = Math.round(10 + p.level * 4.5);
    ups++;
  }
  p.pending = ups;
  p.pendingTotal = ups;
  p.up = ups > 0;
  p.rerolls = ups > 0 ? REROLL_MAX : 0;
  p.offers = ups > 0 ? rollOffers(p) : [];
  effects.push({ k: 'clear', x: p.x, y: p.y, id: p.id, stage: p.stage, ups });
}

function advanceTo(p, stage) {
  p.stage = stage;
  p.stageKills = 0;
  p.stageNeed = stageNeedFor(stage);
  p.stageExp = 0;
  p.slowT = 0;
  p.intermission = false;
  p.clearT = 0;
  p.ready = false;
  p.pending = 0;
  p.pendingTotal = 0;
  p.up = false; p.offers = [];
  revivedStage = false;
  effects.push({ k: 'stage', x: p.x, y: p.y, id: p.id, stage: p.stage });
}

/* 下一关要屋里所有人都点过「进入下一关」才放行 */
function advanceIfAllReady() {
  /* 有人暂停时谁也不许推进，别把暂停的人留在上一关 */
  if ([...players.values()].some(p => p.paused)) return;
  const list = [...players.values()].filter(p => p.inGame && !p.paused);
  if (!list.length) return;
  if (!list.every(p => p.intermission && !p.up && p.ready)) return;
  const host = hostPlayer() || list[0];
  const target = host.stage + 1;
  const cap = (MODES[mode] || MODES.standard).cap;
  if (cap > 0 && target > cap) {
    /* 封顶：清完最后一关就不再推进，走通关结算 */
    for (const p of list) p.ready = false;
    settleRun(true);
    return;
  }
  for (const p of list) advanceTo(p, Math.max(p.stage + 1, target));
}

const STAT_CARDS = [
  { id: 'u:dmg', name: '重拳', desc: '攻击力 +5', ic: '✊' },
  { id: 'u:rate', name: '快刀', desc: '攻速 +15%', ic: '⚡' },
  { id: 'u:spd', name: '轻身', desc: '移速 +10%', ic: '👟' },
  { id: 'u:hp', name: '铁皮', desc: '最大生命 +20', ic: '🛡️' },
  { id: 'u:heal', name: '回春', desc: '回复 35 生命', ic: '💚' },
  { id: 'u:range', name: '长臂', desc: '攻击范围 +22', ic: '🎯' },
  { id: 'u:crit', name: '暴击', desc: '暴击率 +12%', ic: '💥' },
];

const HIGH_CARDS = [
  { id: 'u:dmg2', name: '铁拳', desc: '攻击力 +10', ic: '🥊' },
  { id: 'u:rate2', name: '疾风', desc: '攻速 +25%', ic: '🌀' },
  { id: 'u:crit2', name: '弱点', desc: '暴击率 +25%', ic: '🎯' },
  { id: 'u:cdmg', name: '暴伤', desc: '暴击伤害 +0.5 倍', ic: '💢' },
];

const WEAPON_SLOTS = 4;
const REROLL_MAX = 2;
const WEAPONS = {
  shield: { name: '回旋盾', ic: '🛡️', maxLv: 5, desc: (lv) => `飞出去再绕回来，穿透，伤害 ×${(1 + 0.25 * (lv - 1)).toFixed(2)}` },
  chain: { name: '闪电链', ic: '⚡', maxLv: 5, desc: (lv) => `锁最近 3 只劈一串，伤害 ×${(1 + 0.25 * (lv - 1)).toFixed(2)}` },
  burst: { name: '三连发', ic: '🔫', maxLv: 5, desc: (lv) => `扇形撒三颗子弹，伤害 ×${(1 + 0.25 * (lv - 1)).toFixed(2)}` },
  flame: { name: '喷火', ic: '🔥', maxLv: 5, desc: (lv) => `近身扇形灼烧，伤害 ×${(1 + 0.25 * (lv - 1)).toFixed(2)}` },
  frost: { name: '冰霜圈', ic: '❄️', maxLv: 5, desc: (lv) => `脚下寒气，伤害并减速，伤害 ×${(1 + 0.25 * (lv - 1)).toFixed(2)}` },
  dagger: { name: '追踪飞刀', ic: '🗡️', maxLv: 5, desc: (lv) => `单体追踪高伤，伤害 ×${(1 + 0.25 * (lv - 1)).toFixed(2)}` },
};

const lvDmg = (lv) => 1 + (lv - 1) * 0.25;
const lvCd = (lv) => Math.pow(0.9, lv - 1);

function ownedWeapons(p) {
  let n = 0;
  for (const k in p.weapons) if (p.weapons[k] > 0) n++;
  return n;
}

function rollOffers(p) {
  const owned = ownedWeapons(p);
  const pool = [];
  const wpool = [];
  const highOK = p.stage >= 8;
  const baseW = highOK ? Math.max(0.35, 1 - (p.stage - 8) * 0.05) : 1;
  for (const c of STAT_CARDS) pool.push({ card: c, w: baseW });
  if (highOK) for (const c of HIGH_CARDS) pool.push({ card: c, w: 1 });
  for (const [id, def] of Object.entries(WEAPONS)) {
    const lv = p.weapons[id] || 0;
    let item = null;
    if (lv === 0) {
      if (owned < WEAPON_SLOTS) {
        item = { card: { id: 'w:' + id, name: def.name, desc: '新武器 · ' + def.desc(1), ic: def.ic, fresh: true }, w: 1.7 };
      }
    } else if (lv < def.maxLv) {
      item = { card: { id: 'w:' + id, name: def.name + ' Lv.' + (lv + 1), desc: def.desc(lv + 1), ic: def.ic, fresh: false }, w: 1.25 };
    }
    if (item) { pool.push(item); wpool.push(item); }
  }
  const out = [];
  for (let n = 0; n < 3 && pool.length; n++) {
    const src = (n === 0 && owned === 0 && wpool.length) ? wpool : pool;
    let total = 0;
    for (const it of src) total += it.w;
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < src.length - 1; idx++) { r -= src[idx].w; if (r <= 0) break; }
    const pick = src.splice(idx, 1)[0];
    const pi = pool.indexOf(pick);
    if (pi >= 0) pool.splice(pi, 1);
    out.push(pick.card);
  }
  return out;
}

function applyUpgrade(p, id) {
  if (id.startsWith('w:')) {
    const wid = id.slice(2);
    if (!WEAPONS[wid]) return;
    p.weapons[wid] = (p.weapons[wid] || 0) + 1;
    const cdKey = 'cd' + wid[0].toUpperCase() + wid.slice(1);
    if (cdKey in p) p[cdKey] = 0.3;
    effects.push({ k: 'weapon', x: p.x, y: p.y, id: p.id, wid });
    return;
  }
  switch (id) {
    case 'u:dmg': p.dmg += 5; break;
    case 'u:rate': p.atkSpeed *= 1.15; break;
    case 'u:spd': p.speed *= 1.10; break;
    case 'u:hp': p.maxHp += 20; p.hp += 20; break;
    case 'u:heal': p.hp = Math.min(p.maxHp, p.hp + 35); break;
    case 'u:range': p.range += 22; break;
    case 'u:crit': p.crit = Math.min(1, p.crit + 0.12); break;
    case 'u:dmg2': p.dmg += 10; break;
    case 'u:rate2': p.atkSpeed *= 1.25; break;
    case 'u:crit2': p.crit = Math.min(1, p.crit + 0.25); break;
    case 'u:cdmg': p.critMul += 0.5; break;
  }
}

function avgStage() {
  let s = 0, n = 0;
  for (const p of players.values()) { if (p.inGame) { s += p.stage; n++; } }
  return n ? s / n : 1;
}

/* 场上活怪上限：按关卡走，别按服务器活了多久 */
function monsterTarget() {
  const active = [...players.values()].filter(p => p.inGame).length;
  const bossFight = monsters.some(m => !m.dead && m.kind === 'boss');
  if (bossFight) return Math.min(24, 6 + active * 3);
  return Math.min(60, 8 + active * 4 + Math.round((avgStage() - 1) * 7));
}

/* 每关固定出怪额度：额度放完就不再补，清干净后等结算 */
function ensureWave(st) {
  if (waveStage === st) return;
  waveStage = st;
  waveLeft = stageIsBoss(st) ? 0 : stageNeedFor(st);
  monsters = []; mbullets = [];
}

function spawnMonster() {
  const alive = [...players.values()].filter(p => p.alive && p.inGame);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const r = rnd(520, 640);
  const st = avgStage();
  const mp = mapIdxOf(st);
  const roll = Math.random();
  /* 远程怪（酸液兵）以前刷得太凶，压低概率并限制同屏数量 */
  const spitChance = st >= 2 ? Math.min(0.16, 0.03 + st * 0.012) : 0;
  const bruteChance = Math.min(0.3, 0.02 + st * 0.03);
  let kind = roll < spitChance ? 'spitter' : roll < spitChance + bruteChance ? 'brute' : 'grunt';
  /* 专属怪：第 2/3/4 张图各 0.2 概率，第 1 张图 0 */
  if (mp >= 2 && mp <= 4 && Math.random() < 0.2) kind = mp === 2 ? 'rime' : mp === 3 ? 'bomber' : 'phase';
  if (kind === 'spitter') {
    const spitters = monsters.filter(m => !m.dead && m.kind === 'spitter').length;
    const spitCap = Math.min(6, 1 + Math.floor(st / 2));
    if (spitters >= spitCap) kind = 'grunt';
  }
  /* 专属怪同屏上限（跟 spitCap 一个思路，取 6） */
  if (kind === 'rime' || kind === 'bomber' || kind === 'phase') {
    if (monsters.filter(m => !m.dead && m.kind === kind).length >= 6) kind = 'grunt';
  }
  const spdMul = Math.min(1.3, 1 + (st - 1) * 0.01);
  let base = 32, hpMul = 1, spd = rnd(72, 92) * spdMul, rad = 17;
  if (kind === 'spitter') { base = 43; spd = rnd(54, 68) * spdMul; rad = 16; }
  else if (kind === 'brute') { base = 78; spd = rnd(45, 58) * spdMul; rad = 26; }
  else if (kind === 'rime') { hpMul = 0.8; spd = rnd(72, 92) * spdMul * 0.9; rad = 17; }
  else if (kind === 'bomber') { hpMul = 0.7; spd = rnd(72, 92) * spdMul * 1.15; rad = 15; }
  else if (kind === 'phase') { hpMul = 0.9; spd = rnd(72, 92) * spdMul * 1.1; rad = 17; }
  const m = {
    id: seq++,
    x: c.x + Math.cos(ang) * r,
    y: c.y + Math.sin(ang) * r,
    kind,
    spd, r: rad,
    cd: 0, dead: false, flash: 0, slowT: 0,
    shootCd: rnd(1.2, 2.6),
    fuse: 0, blinkT: 4,
  };
  /* 复利从 1.14 压到 1.10：玩家的攻击是 +5/+10 的线性长，1.14 到三十几关就爬不动了 */
  m.hp = Math.max(1, Math.round(base * Math.pow(1.10, st - 1) * (mode === 'horde' ? 0.85 : 1) * hpMul));
  m.maxHp = m.hp;
  monsters.push(m);
}

/* ================= Boss ================= */
const BOSS_NAMES = ['铁皮暴君', '连环重炮', '钢筋屠夫', '血色公爵', '钢齿巨兽'];
const BOSS_HP_MUL = Math.max(0.05, Number(process.env.BOSS_HP_MUL) || 1);

function spawnBoss(stage) {
  const alive = [...players.values()].filter(p => p.alive && p.inGame);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const hp = Math.round((700 + stage * 180) * BOSS_HP_MUL);
  const m = {
    id: seq++, kind: 'boss',
    x: c.x + Math.cos(ang) * 600, y: c.y + Math.sin(ang) * 600,
    hp, maxHp: hp, r: 46, spd: 66,
    name: BOSS_NAMES[(stage / bossEvery - 1) % BOSS_NAMES.length],
    stage, cd: 0, dead: false, flash: 0, slowT: 0,
    dashT: 0, dashHit: false, dvx: 0, dvy: 0,
    cdDash: 4, cdShot: 3, cdSummon: 6,
  };
  monsters.push(m);
  effects.push({ k: 'bossborn', x: m.x, y: m.y, name: m.name });
  return m;
}

function spawnGruntAround(m) {
  const ang = Math.random() * Math.PI * 2, r = rnd(80, 170);
  const g = {
    id: seq++, kind: 'grunt',
    x: m.x + Math.cos(ang) * r, y: m.y + Math.sin(ang) * r,
    hp: 26, spd: rnd(72, 92), r: 17, cd: 0, dead: false, flash: 0, slowT: 0,
  };
  g.maxHp = g.hp;
  monsters.push(g);
}

function bossTick(m) {
  let best = null, bs = Infinity;
  for (const p of players.values()) {
    if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
    const dd = d2(m, p);
    if (dd < bs) { bs = dd; best = p; }
  }
  const enraged = m.hp < m.maxHp * 0.5;
  const rate = enraged ? 0.62 : 1;
  if (m.slowT > 0) m.slowT -= DT;
  const slowMul = m.slowT > 0 ? 0.55 : 1;

  if (m.dashT > 0) {
    m.dashT -= DT;
    m.x += m.dvx * DT; m.y += m.dvy * DT;
    if (best && d2(m, best) < (m.r + 24) * (m.r + 24)) {
      if (!m.dashHit) { m.dashHit = true; hurtPlayer(best, stageDmg(18, best.stage)); }
    }
  } else {
    m.cdDash -= DT;
    if (best && m.cdDash <= 0) {
      const dx = best.x - m.x, dy = best.y - m.y;
      const d = Math.hypot(dx, dy) || 1;
      m.dashT = 0.85; m.dashHit = false;
      m.dvx = (dx / d) * 520; m.dvy = (dy / d) * 520;
      m.cdDash = enraged ? 4.2 : 6.5;
      effects.push({ k: 'roar', x: m.x, y: m.y });
    } else if (best) {
      const d = Math.hypot(best.x - m.x, best.y - m.y) || 1;
      const spd = m.spd * (enraged ? 1.25 : 1) * slowMul;
      m.x += ((best.x - m.x) / d) * spd * DT;
      m.y += ((best.y - m.y) / d) * spd * DT;
    }
  }

  m.cdShot -= DT;
  if (m.cdShot <= 0 && best) {
    m.cdShot = 3.4 * rate;
    const base = Math.atan2(best.y - m.y, best.x - m.x);
    const n = enraged ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.22;
      mbullets.push({ id: seq++, x: m.x, y: m.y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 3.2, dmg: stageDmg(10, m.stage) });
    }
    effects.push({ k: 'shoot', x: m.x, y: m.y });
  }

  m.cdSummon -= DT;
  if (m.cdSummon <= 0) {
    m.cdSummon = 11 * rate;
    if (monsters.length < monsterTarget()) {
      for (let i = 0; i < 3; i++) spawnGruntAround(m);
    }
  }

  if (best && bs < (m.r + 30) * (m.r + 30)) {
    m.cd -= DT;
    if (m.cd <= 0) { m.cd = 1.6; hurtPlayer(best, stageDmg(14, best.stage)); }
  }
}

let mbullets = [];
function tickMBullets() {
  for (const b of mbullets) {
    b.x += b.vx * DT; b.y += b.vy * DT; b.life -= DT;
    if (b.life <= 0) { b.dead = true; continue; }
    for (const p of players.values()) {
      if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
      const hitR = b.r ? b.r + 18 : 32;
      if (d2(b, p) < hitR * hitR) { hurtPlayer(p, b.dmg); b.dead = true; break; }
    }
    if (Math.abs(b.x) > WORLD_R || Math.abs(b.y) > WORLD_R) b.dead = true;
  }
  mbullets = mbullets.filter(b => !b.dead);
}

const stageDmg = (base, st, mul = 1) => Math.round((base + (st - 1) * base * 0.07) * mul);

function hurtPlayer(p, dmg) {
  p.hp -= dmg;
  p.flash = 1;
  effects.push({ k: 'hurt', x: p.x, y: p.y, id: p.id });
  if (p.hp <= 0) {
    p.hp = 0; p.alive = false;
    effects.push({ k: 'dead', x: p.x, y: p.y, id: p.id });
    /* 一命模式：倒地即出局；标准/狂潮：倒地进观战等队友清关复活 */
    if (phase === 'playing' && p.inGame) checkRunOver();
  }
}

/* ================= 伤害与击杀 ================= */
function rollDmg(p, mul) {
  const crit = Math.random() < p.crit;
  return { dmg: Math.max(1, Math.round(p.dmg * mul * (crit ? p.critMul : 1) * rnd(0.9, 1.1))), crit };
}

function killMonster(m, p) {
  m.dead = true;
  if (m.kind === 'boss') {
    bossStageDone = m.stage;
    effects.push({ k: 'boom', x: m.x, y: m.y, big: true, boss: true });
    for (let i = 0; i < 14; i++) orbs.push({ x: m.x + rnd(-40, 40), y: m.y + rnd(-40, 40), v: 4, id: seq++ });
    const host = hostPlayer();
    for (const pp of players.values()) {
      if (!pp.inGame || pp.paused || pp.intermission) continue;
      if (pp.alive) pp.bossKills = (pp.bossKills || 0) + 1;   /* 还站着的都记一次 Boss 击杀 */
      if (host) { pp.stage = host.stage; pp.stageNeed = host.stageNeed; }
      if (stageIsBoss(pp.stage)) { pp.stageKills = pp.stageNeed; if (pp.clearT <= 0) pp.clearT = STAGE_SETTLE; }
    }
    return;
  }
  p.kills++;
  effects.push({ k: 'boom', x: m.x, y: m.y, big: m.kind === 'brute', orange: m.kind === 'bomber' });
  const n = m.kind === 'brute' ? 4 : m.kind === 'spitter' ? 3 : 2;
  for (let i = 0; i < n; i++) orbs.push({ x: m.x + rnd(-14, 14), y: m.y + rnd(-14, 14), v: 2, id: seq++ });
  /* 进度只记在房主身上：其他人跟着他的关卡和计数，谁打死的都算同一份进度 */
  const host = hostPlayer();
  if (host && !stageIsBoss(host.stage)) {
    if (host.stageKills < host.stageNeed) host.stageKills++;
    for (const pp of players.values()) {
      if (pp === host || !pp.inGame || pp.paused || pp.intermission) continue;
      pp.stage = host.stage;
      pp.stageNeed = host.stageNeed;
      pp.stageKills = host.stageKills;
    }
    if (host.stageKills >= host.stageNeed) {
      for (const pp of players.values()) {
        if (!pp.inGame || pp.paused || pp.intermission) continue;
        if (pp.stage !== host.stage) continue;
        if (pp.clearT <= 0) pp.clearT = STAGE_SETTLE;
      }
    }
  }
}

function damageMonster(m, p, dmg, crit) {
  m.hp -= dmg;
  m.flash = 1;
  effects.push({ k: 'hit', x: m.x, y: m.y, dmg, crit: !!crit });
  if (m.hp <= 0 && !m.dead) killMonster(m, p);
}

function nearestMonster(p, maxR) {
  let best = null, bs = maxR * maxR;
  for (const m of monsters) {
    if (m.dead) continue;
    const dd = d2(p, m);
    if (dd < bs) { bs = dd; best = m; }
  }
  return best;
}

function nearestMonsters(p, maxR, n) {
  const arr = [];
  for (const m of monsters) {
    if (m.dead) continue;
    const dd = d2(p, m);
    if (dd < maxR * maxR) arr.push({ m, dd });
  }
  arr.sort((a, b) => a.dd - b.dd);
  return arr.slice(0, n).map(o => o.m);
}

/* ================= 武器 ================= */
const WEAPON = {
  meleeBase: 280,
  shieldCd: 2.2, shieldSpeed: 620, shieldRange: 420, shieldRet: 820, shieldMul: 0.8,
  chainCd: 3.0, chainRange: 520, chainN: 3, chainMul: 0.6,
  burstCd: 2.6, burstSpeed: 900, burstRange: 520, burstMul: 0.7,
  flameCd: 0.45, flameRange: 240, flameArc: 0.7, flameMul: 0.45,
  frostCd: 0.6, frostRange: 190, frostMul: 0.3,
  daggerCd: 1.6, daggerSpeed: 760, daggerMul: 1.3,
};

function tickProjectiles() {
  for (const pr of projectiles) {
    if (pr.dead) continue;
    const owner = players.get(pr.owner);
    if (!owner || !owner.alive || !owner.inGame) { pr.dead = true; continue; }

    if (pr.kind === 'shield') {
      pr.spin = (pr.spin || 0) + DT * 16;
      if (pr.phase === 0) {
        pr.x += pr.vx * DT; pr.y += pr.vy * DT;
        pr.dist += Math.hypot(pr.vx, pr.vy) * DT;
        if (pr.dist >= pr.maxDist) pr.phase = 1;
      } else {
        const dx = owner.x - pr.x, dy = owner.y - pr.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 24) { pr.dead = true; continue; }
        pr.x += (dx / d) * pr.retSpd * DT;
        pr.y += (dy / d) * pr.retSpd * DT;
      }
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      for (const m of monsters) {
        if (m.dead) continue;
        const dd = d2(pr, m);
        if (dd < (24 + m.r) * (24 + m.r)) {
          const last = pr.hits[m.id] || -99;
          if (tickN - last > 6) {
            pr.hits[m.id] = tickN;
            damageMonster(m, owner, pr.dmg, false);
          }
        }
      }
    } else if (pr.kind === 'dagger') {
      pr.spin = (pr.spin || 0) + DT * 22;
      const tgt = monsters.find(x => x.id === pr.target && !x.dead);
      if (tgt) {
        const dx = tgt.x - pr.x, dy = tgt.y - pr.y;
        const dd = Math.hypot(dx, dy) || 1;
        pr.vx = (dx / dd) * WEAPON.daggerSpeed;
        pr.vy = (dy / dd) * WEAPON.daggerSpeed;
      }
      pr.x += pr.vx * DT; pr.y += pr.vy * DT;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(pr, m) < (18 + m.r) * (18 + m.r)) {
          damageMonster(m, owner, pr.dmg, false);
          pr.dead = true;
          break;
        }
      }
    } else {
      // bullet
      pr.x += pr.vx * DT; pr.y += pr.vy * DT;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      for (const m of monsters) {
        if (m.dead) continue;
        const dd = d2(pr, m);
        if (dd < (10 + m.r) * (10 + m.r)) {
          damageMonster(m, owner, pr.dmg, false);
          pr.dead = true;
          break;
        }
      }
    }
  }
  projectiles = projectiles.filter(p => !p.dead);
}

function fireWeapons(p) {
  const W = p.weapons || {};

  /* 回旋盾 */
  p.cdShield -= DT;
  if ((W.shield || 0) > 0 && p.cdShield <= 0) {
    const lv = W.shield;
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdShield = WEAPON.shieldCd * lvCd(lv);
      const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      projectiles.push({
        id: seq++, kind: 'shield', owner: p.id,
        x: p.x, y: p.y,
        vx: Math.cos(ang) * WEAPON.shieldSpeed, vy: Math.sin(ang) * WEAPON.shieldSpeed,
        dist: 0, maxDist: WEAPON.shieldRange, phase: 0, retSpd: WEAPON.shieldRet,
        spin: 0, life: 3, dmg: rollDmg(p, WEAPON.shieldMul * lvDmg(lv)).dmg, hits: {},
        dead: false,
      });
      effects.push({ k: 'throw', x: p.x, y: p.y, id: p.id });
    } else p.cdShield = 0.4;
  }

  /* 闪电链 */
  p.cdChain -= DT;
  if ((W.chain || 0) > 0 && p.cdChain <= 0) {
    const lv = W.chain;
    const targets = nearestMonsters(p, WEAPON.chainRange, WEAPON.chainN);
    if (targets.length) {
      p.cdChain = WEAPON.chainCd * lvCd(lv);
      effects.push({ k: 'chain', id: p.id, pts: [{ x: p.x, y: p.y }, ...targets.map(m => ({ x: m.x, y: m.y }))] });
      const mul = WEAPON.chainMul * lvDmg(lv);
      for (const m of targets) damageMonster(m, p, rollDmg(p, mul).dmg, false);
    } else p.cdChain = 0.4;
  }

  /* 三连发 */
  p.cdBurst -= DT;
  if ((W.burst || 0) > 0 && p.cdBurst <= 0) {
    const lv = W.burst;
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdBurst = WEAPON.burstCd * lvCd(lv);
      const mul = WEAPON.burstMul * lvDmg(lv);
      const base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      for (let k = -1; k <= 1; k++) {
        const a = base + k * 0.22;
        projectiles.push({
          id: seq++, kind: 'bullet', owner: p.id,
          x: p.x, y: p.y,
          vx: Math.cos(a) * WEAPON.burstSpeed, vy: Math.sin(a) * WEAPON.burstSpeed,
          life: WEAPON.burstRange / WEAPON.burstSpeed,
          dmg: rollDmg(p, mul).dmg, dead: false,
        });
      }
      effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
    } else p.cdBurst = 0.4;
  }

  /* 喷火 */
  p.cdFlame -= DT;
  if ((W.flame || 0) > 0 && p.cdFlame <= 0) {
    const lv = W.flame;
    /* 长臂也撑喷火：按近战范围的增长比例放大 */
    const fRange = WEAPON.flameRange * (p.range / WEAPON.meleeBase);
    const tgt = nearestMonster(p, fRange);
    if (tgt) {
      p.cdFlame = WEAPON.flameCd * lvCd(lv);
      const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      const mul = WEAPON.flameMul * lvDmg(lv);
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(p, m) > fRange * fRange) continue;
        const ma = Math.atan2(m.y - p.y, m.x - p.x);
        const diff = Math.abs(Math.atan2(Math.sin(ma - ang), Math.cos(ma - ang)));
        if (diff < WEAPON.flameArc) damageMonster(m, p, rollDmg(p, mul).dmg, false);
      }
      effects.push({ k: 'flame', x: p.x, y: p.y, a: +ang.toFixed(2), r: Math.round(fRange), lv, id: p.id });
    } else p.cdFlame = 0.3;
  }

  /* 冰霜圈 */
  p.cdFrost -= DT;
  if ((W.frost || 0) > 0 && p.cdFrost <= 0) {
    const lv = W.frost;
    p.cdFrost = WEAPON.frostCd * lvCd(lv);
    const mul = WEAPON.frostMul * lvDmg(lv);
    const fzRange = WEAPON.frostRange * (p.range / WEAPON.meleeBase);
    let hit = false;
    for (const m of monsters) {
      if (m.dead) continue;
      if (d2(p, m) < fzRange * fzRange) {
        damageMonster(m, p, rollDmg(p, mul).dmg, false);
        m.slowT = 1.2;
        hit = true;
      }
    }
    if (hit) effects.push({ k: 'frost', x: p.x, y: p.y, r: Math.round(fzRange), id: p.id });
  }

  /* 追踪飞刀 */
  p.cdDagger -= DT;
  if ((W.dagger || 0) > 0 && p.cdDagger <= 0) {
    const lv = W.dagger;
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdDagger = WEAPON.daggerCd * lvCd(lv);
      const n = Math.min(3, 1 + Math.floor((lv - 1) / 2));
      const mul = WEAPON.daggerMul * lvDmg(lv);
      for (let i = 0; i < n; i++) {
        projectiles.push({
          id: seq++, kind: 'dagger', owner: p.id,
          x: p.x, y: p.y, vx: 0, vy: 0, target: tgt.id, spin: 0,
          life: 1.8, dmg: rollDmg(p, mul).dmg, dead: false,
        });
      }
      effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
    } else p.cdDagger = 0.4;
  }
}

function tick() {
  tickN++;

  /* ---- 暂停即冻结：任意一人按了 ESC，全世界都停下（怪/弹幕/clearT/经验球全停） ---- */
  const pArr = [...players.values()];
  if (pArr.length > 0 && pArr.some(p => p.paused)) {
    for (const p of pArr) if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
    return;
  }

  /* ---- 基地阶段：没怪、不刷怪、不结算，只让玩家在平台上走动 ---- */
  if (phase === 'hub') {
    for (const p of pArr) {
      if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
      const len = Math.hypot(p.dirx, p.diry);
      if (len > 0) {
        p.x += (p.dirx / len) * p.speed * DT;
        p.y += (p.diry / len) * p.speed * DT;
        p.vx = p.dirx / len; p.vy = p.diry / len;
      } else { p.vx = 0; p.vy = 0; }
      const rr = Math.hypot(p.x, p.y);
      if (rr > BASE_R) { p.x *= BASE_R / rr; p.y *= BASE_R / rr; }
    }
    return;
  }

  /* ---- Boss 出场：只跟着还在打它的那一关，人走了/进下一关就撤 ---- */
  /* 全灭兜底：上个 tick 就全倒了（比如观战位的人离线后座位过期）也结算 */
  if (!anyAliveInRun()) { settlePending = true; }
  const boss = monsters.find(m => !m.dead && m.kind === 'boss');
  if (boss && ![...players.values()].some(p => p.stage === boss.stage)) boss.dead = true;
  const needBoss = [...players.values()].find(p => !p.intermission && !p.paused && p.alive && p.inGame && stageIsBoss(p.stage) && p.clearT <= 0 && p.stage !== bossStageDone);
  if (!boss && needBoss) spawnBoss(needBoss.stage);

  /* ---- 玩家 ---- */
  for (const p of players.values()) {
    if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
    if (p.slowT > 0) p.slowT -= DT;
    if (p.intermission || p.paused) { p.vx = 0; p.vy = 0; continue; }
    if (p.clearT > 0) {
      p.clearT -= DT;
      if (p.clearT <= 0) clearStage(p);
      if (p.intermission) continue;
    }
    if (!p.alive) continue;   /* 倒地进观战，等队友清关复活，不再自动复活 */

    const len = Math.hypot(p.dirx, p.diry);
    const pSlow = p.slowT > 0 ? 0.6 : 1;
    if (len > 0) {
      p.x += (p.dirx / len) * p.speed * pSlow * DT;
      p.y += (p.diry / len) * p.speed * pSlow * DT;
      p.vx = p.dirx / len; p.vy = p.diry / len;
    } else { p.vx = 0; p.vy = 0; }
    const rr = Math.hypot(p.x, p.y);
    if (rr > WORLD_R) { p.x *= WORLD_R / rr; p.y *= WORLD_R / rr; }

    /* 局中进来观战的新人（inGame=false）：能动，但不打怪、不吃经验 */
    if (!p.inGame) continue;

    // 自动攻击（近战）
    p.cd -= DT;
    if (p.cd <= 0) {
      let best = null, bs = Infinity;
      for (const m of monsters) {
        if (m.dead) continue;
        const dd = d2(p, m);
        if (dd < (p.range + m.r) * (p.range + m.r) && dd < bs) { bs = dd; best = m; }
      }
      if (best) {
        p.cd = 1 / p.atkSpeed;
        effects.push({ k: 'atk', x: p.x, y: p.y, id: p.id });
        const r = rollDmg(p, 1);
        damageMonster(best, p, r.dmg, r.crit);
      }
    }

    // 另外三把武器
    fireWeapons(p);

    // 拾取经验
    for (const o of orbs) {
      if (o.got) continue;
      if (d2(p, o) < 60 * 60) {
        o.got = true;
        p.exp += o.v;
        p.stageExp += o.v;
        effects.push({ k: 'orb', x: o.x, y: o.y });
      }
    }
    // 升级不在打怪时弹，留到关卡结算
  }

  /* ---- 投射物 ---- */
  tickProjectiles();
  tickMBullets();

  /* ---- 怪物 ---- */
  for (const m of monsters) {
    if (m.dead) continue;
    if (m.flash > 0) m.flash = Math.max(0, m.flash - DT * 5);
    if (m.kind === 'boss') { bossTick(m); continue; }
    let best = null, bs = Infinity;
    for (const p of players.values()) {
      if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
      const dd = d2(m, p);
      if (dd < bs) { bs = dd; best = p; }
    }
    if (m.slowT > 0) m.slowT -= DT;
    const spdMul = m.slowT > 0 ? 0.55 : 1;
    if (best) {
      const d = Math.sqrt(bs) || 1;
      const ux = (best.x - m.x) / d, uy = (best.y - m.y) / d;
      if (m.kind === 'spitter') {
        /* 远程：太远就凑近，太近就退，中间站着吐 */
        let mv = 0;
        if (d > 340) mv = 1;
        else if (d < 230) mv = -0.75;
        if (mv) { m.x += ux * m.spd * spdMul * DT * mv; m.y += uy * m.spd * spdMul * DT * mv; }
        m.shootCd -= DT;
        if (d < 470 && m.shootCd <= 0) {
          m.shootCd = rnd(2.6, 3.6);
          mbullets.push({
            id: seq++, x: m.x, y: m.y, vx: ux * 320, vy: uy * 320,
            life: 2.0, dmg: stageDmg(7, avgStage()), r: 8, k: 1,
          });
          effects.push({ k: 'spit', x: m.x, y: m.y });
        }
        continue;
      }
      if (m.kind === 'rime') {
        /* 霜噬：小兵一样的追打，打中给玩家挂减速（移动 ×0.6） */
        m.x += ux * m.spd * spdMul * DT;
        m.y += uy * m.spd * spdMul * DT;
        m.cd -= DT;
        if (d < m.r + 22 && m.cd <= 0) {
          m.cd = 1.2;
          hurtPlayer(best, stageDmg(5, best.stage));
          best.slowT = 1.2;
        }
        continue;
      }
      if (m.kind === 'bomber') {
        if (m.fuse > 0) {
          /* 引信倒计时：停住、闪红，到点爆炸 */
          m.fuse -= DT;
          m.flash = 1;
          if (m.fuse <= 0) {
            for (const p of players.values()) {
              if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
              if (d2(p, m) < 90 * 90) hurtPlayer(p, stageDmg(22, p.stage));
            }
            const cred = best || hostPlayer();
            if (cred) killMonster(m, cred);   /* 算击杀、给经验球 */
            else m.dead = true;
          }
          continue;
        }
        if (d < 70) { m.fuse = 0.6; m.flash = 1; }   /* 贴到 70 单位内停住、点火 */
        else { m.x += ux * m.spd * spdMul * DT; m.y += uy * m.spd * spdMul * DT; }
        continue;
      }
      if (m.kind === 'phase') {
        /* 虚空行者：约每 4 秒朝玩家瞬移 160，保留 40 单位间距，落地一圈紫影 */
        m.blinkT -= DT;
        if (m.blinkT <= 0 && d > 40) {
          m.blinkT = 4;
          const step = Math.min(160, d - 40);
          m.x += ux * step;
          m.y += uy * step;
          effects.push({ k: 'phase', x: m.x, y: m.y });
        } else {
          m.x += ux * m.spd * spdMul * DT;
          m.y += uy * m.spd * spdMul * DT;
        }
        m.cd -= DT;
        if (d < m.r + 22 && m.cd <= 0) {
          m.cd = 1.2;
          hurtPlayer(best, stageDmg(5, best.stage));
        }
        continue;
      }
      m.x += ux * m.spd * spdMul * DT;
      m.y += uy * m.spd * spdMul * DT;
      m.cd -= DT;
      if (d < m.r + 22 && m.cd <= 0) {
        m.cd = 1.2;
        hurtPlayer(best, stageDmg(m.kind === 'brute' ? 10 : 5, best.stage));
      }
    }
  }
  monsters = monsters.filter(m => !m.dead);

  /* ---- 经验球：向最近的人漂过去 ---- */
  for (const o of orbs) {
    if (o.got) continue;
    let best = null, bs = Infinity;
    for (const p of players.values()) {
      if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
      const dd = d2(o, p);
      if (dd < bs) { bs = dd; best = p; }
    }
    if (best && bs < 900 * 900) {
      const d = Math.sqrt(bs) || 1;
      const step = Math.min(340 * DT, Math.max(0, d - 6));
      o.x += ((best.x - o.x) / d) * step;
      o.y += ((best.y - o.y) / d) * step;
    }
  }
  orbs = orbs.filter(o => !o.got && Math.abs(o.x) < WORLD_R * 1.4 && Math.abs(o.y) < WORLD_R * 1.4);

  /* ---- 刷怪：每关固定额度，放完不补 ---- */
  const host = hostPlayer();
  if (host) ensureWave(host.stage);
  if (host && waveLeft > 0 && monsters.length < monsterTarget()) { spawnMonster(); waveLeft--; }

  /* 额度放完、场上也清干净了，就算这一关打完：哪怕计数因为漏杀/离场差几刀，也不许卡在 8/10 */
  if (host && waveLeft <= 0 && monsters.length === 0 && !stageIsBoss(host.stage)) {
    if (host.stageKills < host.stageNeed) host.stageKills = host.stageNeed;
    for (const p of players.values()) {
      if (!p.inGame || p.paused || p.intermission) continue;
      if (p.stage !== host.stage) continue;
      if (p.clearT <= 0) p.clearT = STAGE_SETTLE;
    }
  }

  /* ---- 全灭收尾：本 tick 处理结算（改 phase、复活、清场） ---- */
  if (settlePending) { settlePending = false; settleRun(); }

  /* ---- 特效清理（只发新产生的） ---- */
}

function snapshot() {
  const ps = [];
  for (const p of players.values()) {
    ps.push({
      i: p.id, n: p.name, x: Math.round(p.x), y: Math.round(p.y),
      h: Math.round(p.hp), mh: p.maxHp, e: Math.round(p.exp), ne: p.need,
      lv: p.level, a: p.alive, up: p.up, of: p.offers,
      k: p.kills, f: +p.flash.toFixed(2),
      d: p.dmg, s: Math.round(p.speed * (p.slowT > 0 ? 0.6 : 1)), rg: Math.round(p.range),
      cr: +p.crit.toFixed(3), at: Math.round(p.atkSpeed * 100) / 100, ct: +p.clearT.toFixed(1),
      st: p.stage, sk: p.stageKills, skn: p.stageNeed,
      im: p.intermission ? 1 : 0, pd: p.pending, pdt: p.pendingTotal, wp: p.weapons,
      rr: p.rerolls, pz: p.paused ? 1 : 0,
      bs: stageIsBoss(p.stage) ? 1 : 0, hd: p.id === hostId ? 1 : 0,
      rdy: p.ready ? 1 : 0,
      se: p.stageExp, bk: p.bossKills, ig: p.inGame ? 1 : 0,
    });
  }
  const ms = monsters.map(m => ({
    i: m.id, x: Math.round(m.x), y: Math.round(m.y), hp: Math.round(m.hp),
    type: m.kind === 'boss' ? 2 : m.kind === 'brute' ? 1 : m.kind === 'spitter' ? 3 : m.kind === 'rime' ? 4 : m.kind === 'bomber' ? 5 : m.kind === 'phase' ? 6 : 0,
    nm: m.name || '', mh: Math.round(m.maxHp), f: +m.flash.toFixed(2), fu: m.fuse > 0 ? 1 : 0,
  }));
  const os = orbs.map(o => ({ i: o.id, x: Math.round(o.x), y: Math.round(o.y) }));
  const mbs = mbullets.map(b => ({ i: b.id, x: Math.round(b.x), y: Math.round(b.y), k: b.k ? 1 : 0 }));
  const prs = projectiles.map(pr => ({
    i: pr.id, k: pr.kind === 'shield' ? 0 : pr.kind === 'dagger' ? 2 : 1,
    x: Math.round(pr.x), y: Math.round(pr.y),
    a: +(pr.kind === 'shield' ? (pr.spin || 0) : Math.atan2(pr.vy, pr.vx)).toFixed(2),
  }));
  const host0 = hostPlayer();
  return {
    t: 'state', tick: tickN,
    ph: phase === 'playing' ? 1 : 0, md: mode || '',
    mp: host0 ? mapIdxOf(host0.stage) : 1,
    p: ps, m: ms, o: os, mbs, pr: prs, ef: effects,
  };
}

let hubFrame = 0;
function broadcast() {
  /* 基地里没必要 20Hz 推全量快照：挂机也在白吃隧道带宽。
     基地降到 4Hz（每 5 个 tick 发一次），位置由客户端插值补；局内照旧每 tick 发 */
  if (phase !== 'playing') {
    hubFrame++;
    if (hubFrame % 5 !== 0) return;   /* 跳过时不发也不必清 effects，攒到下一帧一起带上 */
  }
  if (wss.clients.size) {
    const msg = JSON.stringify(snapshot());
    for (const ws of wss.clients) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }
  /* 没人连的时候也要清，不然 effects 会一直堆着涨内存 */
  effects = [];
}

/* 最后一个人走了就把世界清干净，别把上一局的怪和 Boss 留给下个人 */
function resetWorld() {
  monsters = [];
  mbullets = [];
  projectiles = [];
  orbs = [];
  effects = [];
  tickN = 0;
  waveStage = 0; waveLeft = 0;
  bossStageDone = 0;
}

/* ================= 局外：基地大厅 / 开局 / 结算 ================= */
function resetToHubState(p) {
  p.alive = true;
  p.hp = p.maxHp;
  p.intermission = false; p.pending = 0; p.pendingTotal = 0; p.up = false; p.offers = []; p.rerolls = 0;
  p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
  p.clearT = 0; p.stageExp = 0;
  p.slowT = 0;
  p.inGame = false;
  p.level = 1; p.exp = 0; p.need = 10; p.kills = 0; p.bossKills = 0;
  p.stage = 1; p.stageKills = 0; p.stageNeed = stageNeedFor(1);
}

function hubMsg(ws) {
  const readyMap = {};
  for (const p of players.values()) readyMap[p.id] = !!p.ready;
  const u = ws && ws.user ? accounts.users[ws.user] : null;
  return { t: 'hub', phase, mode: mode || null, readyMap, hostId, canPick: true, maps: u ? (u.maps || 1) : 1, mapIdx };
}
function broadcastHub() {
  for (const ws of wss.clients) {
    if (ws.readyState === 1 && ws.id) ws.send(JSON.stringify(hubMsg(ws)));
  }
}
function sendMeta(ws) {
  const u = ws.user ? accounts.users[ws.user] : null;
  if (!u) return;
  try { ws.send(JSON.stringify({ t: 'meta', ...metaOf(u) })); } catch (e) {}
}

function reviveDeadPlayers() {
  if (mode === 'onelife') return;   /* 一命：清关也不复活 */
  const dead = [...players.values()].filter(p => !p.alive && p.inGame);
  if (!dead.length) return;
  const aliveSum = [...players.values()].filter(p => p.alive && p.inGame).reduce((s, p) => s + (p.stageExp || 0), 0);
  const reviveExp = Math.round(0.7 * aliveSum);
  for (const p of dead) {
    p.hp = Math.ceil(p.maxHp * 0.5);
    p.alive = true;
    p.exp += reviveExp;             /* 升级交给各自的 clearStage 顺带兑掉 */
    effects.push({ k: 'revive', x: p.x, y: p.y, id: p.id, exp: reviveExp });
  }
}

function anyAliveInRun() {
  for (const p of players.values()) if (p.inGame && p.alive) return true;
  for (const s of seats.values()) if (s.p && s.p.inGame && s.p.alive) return true;   /* 离线座位也算 */
  return false;
}
function checkRunOver() {
  if (phase !== 'playing') return;
  if (anyAliveInRun()) return;
  settlePending = true;
}

function settleRun(win) {
  const mul = (MODES[mode] || MODES.standard).mul;
  for (const p of players.values()) {
    if (!p.inGame) continue;
    const raw = p.stage * 4 + (p.bossKills || 0) * 12 + Math.floor((p.kills || 0) / 5);
    let cores = Math.round(raw * mul);
    if (win) cores += 50;   /* 通关额外 +50（只在 win 时给） */
    const u = accounts.users[p.user];
    if (u) {
      u.cores += cores;
      u.totalCores += cores;
      u.runs = (u.runs || 0) + 1;
      if (win) u.clears = (u.clears || 0) + 1;
      if (p.stage > (u.bestStage || 0)) u.bestStage = p.stage;
      if ((p.kills || 0) > (u.bestKills || 0)) u.bestKills = p.kills;
    }
    const ws = sockets.get(p.id);
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ t: 'runover', stage: p.stage, kills: p.kills || 0, bossKills: p.bossKills || 0, cores, totalCores: u ? u.cores : 0, win: win ? 1 : 0 }));
      sendMeta(ws);   /* 结算后立刻把新晶核/累计/最佳推给基地面板 */
    }
  }
  saveAccounts();
  backToHub();
}

function backToHub() {
  phase = 'hub';
  resetWorld();
  for (const p of players.values()) {
    resetToHubState(p);
    p.ready = false;
    p.x = rnd(-120, 120); p.y = rnd(-120, 120);
  }
  broadcastHub();
}

function startGame() {
  resetWorld();
  bossEvery = BOSS_EVERY_OVERRIDE > 0 ? BOSS_EVERY_OVERRIDE : (mode === 'horde' ? 5 : 10);
  const startStage = mode === 'standard' ? (MAPS[mapIdx - 1] ? MAPS[mapIdx - 1].start : 1) : 1;
  for (const id of [...players.keys()]) {
    const old = players.get(id);
    const p = makePlayer(id, old.name);
    p.token = old.token;
    p.user = old.user;
    p.inGame = true;
    p.stage = startStage;               /* 选第 N 张图 = 直接从该图 start 关开始 */
    p.stageNeed = stageNeedFor(startStage);
    applyMeta(p, metaOf(accounts.users[old.user]));
    players.set(id, p);
  }
  phase = 'playing';
  broadcastHub();
}

function maybeStart() {
  if (phase !== 'hub' || !mode) return;
  const list = [...players.values()];
  if (!list.length) return;
  if (!list.every(p => p.ready)) return;
  startGame();
}

/* ================= 认证（注册/登录/session） ================= */
/* scrypt 一次要 40~60ms。原来用同步版，几十个登录请求就能把 tick 循环卡住（谁都能重连着重试）。
   改成异步：让 libuv 线程池去算，主循环照跑；再加个全局闸，10 秒内超过 40 次就直接拒。 */
const AUTH_WINDOW = 10000;
const AUTH_MAX = 40;
let authHits = [];
function authThrottled() {
  const now = Date.now();
  authHits = authHits.filter((t) => now - t < AUTH_WINDOW);
  if (authHits.length >= AUTH_MAX) return true;
  authHits.push(now);
  return false;
}
function scryptAsync(pass, salt) {
  return new Promise((res, rej) => {
    crypto.scrypt(pass, salt, 64, (e, k) => (e ? rej(e) : res(k)));
  });
}
async function handleAuth(ws, msg) {
  /* 已经带着角色了就别再换账号：不然 ws.user 和角色身上的 user 会对不上，
     结算记到谁头上就说不清了 */
  if (ws.id && players.has(ws.id)) {
    try { ws.send(JSON.stringify({ t: 'auth:err', msg: '你已经在局里了' })); } catch (e) {}
    return;
  }
  if (authThrottled()) {
    try { ws.send(JSON.stringify({ t: 'auth:err', msg: '登录太频繁，喘口气再来' })); } catch (e) {}
    return;
  }
  const now = Date.now();
  if (!ws._authWin || now - ws._authWin > 10000) { ws._authWin = now; ws._authFails = 0; }
  const fail = (m) => {
    ws._authFails++;
    if (ws._authFails > 5) {   /* 10 秒内失败超 5 次就断开，防穷举 */
      try { ws.send(JSON.stringify({ t: 'auth:err', msg: '尝试次数过多，已断开' })); } catch (e) {}
      try { ws.terminate(); } catch (e) {}
      return;
    }
    try { ws.send(JSON.stringify({ t: 'auth:err', msg: m })); } catch (e) {}
  };
  const ok = (name, u) => {
    const sid = addSession(u);
    ws.user = name;
    ws._authWin = 0; ws._authFails = 0;
    try { ws.send(JSON.stringify({ t: 'auth:ok', user: name, session: sid, token: u.lastToken || '', meta: metaOf(u) })); } catch (e) {}
    saveAccounts();
  };

  if (msg.mode === 'register') {
    const user = String(msg.user || '').trim();
    const pass = String(msg.pass || '');
    if (!validUser(user)) return fail('用户名需 2~16 位，只含中文、字母、数字、下划线');
    if (pass.length < 4 || pass.length > 32) return fail('密码需 4~32 位');
    if (getUser(user)) return fail('用户名已存在');
    const salt = crypto.randomBytes(16).toString('hex');
    let hash;
    try { hash = (await scryptAsync(pass, salt)).toString('hex'); }
    catch (e) { return fail('服务器忙，稍后再试'); }
    if (getUser(user)) return fail('用户名已存在');   /* 算哈希的这段时间别人可能先注册了 */
    accounts.users[user] = {
      salt, hash, created: Date.now(), sessions: [], lastToken: '',
      cores: 0, totalCores: 0,
      up: { atk: 0, hp: 0, spd: 0, range: 0, crit: 0, cdmg: 0 },
      runs: 0, bestStage: 0, bestKills: 0,
      maps: 1, clears: 0,
    };
    ok(user, accounts.users[user]);
    return;
  }
  if (msg.mode === 'login') {
    const user = String(msg.user || '').trim();
    const pass = String(msg.pass || '');
    const u = getUser(user);
    if (!u) return fail('用户名或密码不对');
    let hash;
    try { hash = (await scryptAsync(pass, u.salt)).toString('hex'); }
    catch (e) { return fail('服务器忙，稍后再试'); }
    if (hash !== u.hash) return fail('用户名或密码不对');
    ok(user, u);
    return;
  }
  if (msg.mode === 'session') {
    const found = findUserBySession(String(msg.session || ''));
    if (!found) return fail('登录已过期');
    ok(found.name, found.u);
    return;
  }
  fail('未知的登录方式');
}

/* ================= 网络 ================= */
wss.on('connection', (ws) => {
  ws.id = null;

  /* 隧道那头偶尔会甩个非法关闭帧（1006 之类），ws 会把它当致命错误抛出来，
     不接住整个进程就没了——单个连接出事只掐它自己 */
  ws.on('error', (e) => {
    console.warn('[ws] 连接出错，掐掉这条:', e.code || e.message);
    try { ws.terminate(); } catch (err) { /* 已经断了 */ }
  });

  ws.on('message', (buf) => {
    /* 单条消息处理出错只丢掉这条、记一行日志：别让一个畸形包把进程带走 */
    try { onMessage(ws, buf); }
    catch (e) { console.error('[msg] 处理出错（这条已丢弃）:', (e && e.stack) || e); }
  });

  function onMessage(ws, buf) {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch { return; }

    if (msg.t === 'auth') { handleAuth(ws, msg).catch((e) => console.error('[auth]', (e && e.stack) || e)); return; }

    if (msg.t === 'join') {
      if (!ws.user) {
        try { ws.send(JSON.stringify({ t: 'auth:err', msg: '请先登录' })); } catch (e) {}
        return;
      }
      const sentToken = String(msg.token || '').slice(0, 64);
      /* 客户端第一次进来没有 token，这里发一个：断线重连、换设备都靠它认同一个角色。
         以前只读不发，lastToken 永远是空串，重连就只能变出个新角色，座位表还全挤在空 key 上。 */
      let token = sentToken || crypto.randomUUID();
      /* 这个 token 要是挂在别人名下（别人正在用，或者座位上还躺着别人的角色），
         就当没带 token，另发一个新的——不然两个人共用一个 token，座位表又乱套 */
      if (sentToken) {
        let foreign = false;
        for (const q of players.values()) if (q.token === sentToken && q.user && q.user !== ws.user) { foreign = true; break; }
        const s0 = seats.get(sentToken);
        if (s0 && s0.p && s0.p.user && s0.p.user !== ws.user) { foreign = true; seats.delete(sentToken); }
        if (foreign) token = crypto.randomUUID();
      }
      /* 同一个 token 还活着又连一次：接走旧 socket、复用同一个角色，别在世界里变出两个人 */
      let live = null;
      if (sentToken) for (const q of players.values()) if (q.token === sentToken && (!q.user || q.user === ws.user)) { live = q; break; }
      if (live) {
        const oldWs = sockets.get(live.id);
        /* 先把座位指到新连接再掐旧的：旧连接的 close 回调有 sockets 守卫，不会把角色塞进座位表 */
        sockets.set(live.id, ws);
        ws.id = live.id;
        if (oldWs && oldWs !== ws) { try { oldWs.terminate(); } catch (e) { /* 已断 */ } }
        live.name = ws.user;
        live.user = ws.user;
        live.paused = false; live.dirx = 0; live.diry = 0; live.vx = 0; live.vy = 0;
        if (phase === 'hub') resetToHubState(live);
        if (token) { const u = accounts.users[ws.user]; if (u) u.lastToken = token; }
        ws.send(JSON.stringify({ t: 'welcome', id: live.id, world: WORLD_R, resumed: 1, token }));
        sendMeta(ws);
        broadcastHub();
        return;
      }
      const seatRaw = sentToken ? seats.get(sentToken) : null;
      /* 座位只还给同一个账号：token 万一漏出去，别人也接不走你的角色和这局进度 */
      if (seatRaw && seatRaw.p && seatRaw.p.user && seatRaw.p.user !== ws.user) seats.delete(sentToken);
      const seat = (seatRaw && seatRaw.p && (!seatRaw.p.user || seatRaw.p.user === ws.user)) ? seatRaw : null;
      if (seat && seat.p) {
        seats.delete(sentToken);
        if (ws.id && players.has(ws.id) && sockets.get(ws.id) === ws) {
          const old = players.get(ws.id);
          players.delete(ws.id);
          sockets.delete(ws.id);
          effects.push({ k: 'left', name: old.name });
        }
        const p = seat.p;
        /* 名字一律用账号名：以前接客户端 msg.name，改一下包就能顶着别人的名字进房间 */
        p.name = ws.user;
        p.user = ws.user;
        p.paused = false; p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
        players.set(p.id, p);
        sockets.set(p.id, ws);
        ws.id = p.id;
        if (phase === 'hub') {
          resetToHubState(p);
          p.ready = false;
        } else {
          const host = hostPlayer();
          if (seat.wasHost && (!host || host === p || p.stage >= host.stage)) {
            hostId = p.id;
          } else if (host && host !== p) {
            p.stage = host.stage;
            p.stageKills = host.stageKills;
            p.stageNeed = host.stageNeed;
            if (host.intermission) { p.intermission = true; p.up = false; p.offers = []; p.ready = false; }
          }
        }
        if (token) { const u = accounts.users[ws.user]; if (u) u.lastToken = token; }
        ws.send(JSON.stringify({ t: 'welcome', id: p.id, world: WORLD_R, resumed: 1, token }));
        sendMeta(ws);
        effects.push({ k: 'join', name: p.name, x: p.x, y: p.y });
        broadcastHub();
        return;
      }
      if (ws.id && players.has(ws.id)) {
        const old = players.get(ws.id);
        players.delete(ws.id);
        sockets.delete(ws.id);
        effects.push({ k: 'left', name: old.name });
      }
      /* 房间挂在 playing、但场上已经没有在局的活人了（上把的人都掉线、躺进 10 分钟座位）：
         新来的人不该只能干看着，先把房间拉回基地，让他能选模式开局 */
      if (phase === 'playing' && ![...players.values()].some((q) => q.inGame)) backToHub();
      const id = seq++;
      const p = makePlayer(id, ws.user);   /* 名字来自账号，不信任客户端的 msg.name */
      p.token = token;
      p.user = ws.user;
      p.inGame = false;              /* 局中进来只落观战位，下一局再带上 */
      players.set(id, p);
      sockets.set(id, ws);
      if (phase === 'playing') {
        /* 局进行中进来的新人：别同步房主进度，就待在基地观战 */
      } else {
        const hp0 = hostPlayer();
        if (hp0 && hp0 !== p) { /* hub 阶段无所谓，占位即可 */ }
      }
      if (token) { const u = accounts.users[ws.user]; if (u) u.lastToken = token; }
      ws.id = id;
      ws.send(JSON.stringify({ t: 'welcome', id, world: WORLD_R, token }));
      sendMeta(ws);
      effects.push({ k: 'join', name: p.name, x: p.x, y: p.y });
      broadcastHub();
      return;
    }

    /* 延迟探测：只回一个 pong，原样带回时间戳，不碰任何游戏状态。
       join 之前也允许发（客户端刚连上就能先量一次）。 */
    if (msg.t === 'ping') {
      try { ws.send(JSON.stringify({ t: 'pong', ts: msg.ts })); } catch (e) { /* 连接已断 */ }
      return;
    }

    if (!ws.id || !players.has(ws.id)) return;
    const p = players.get(ws.id);

    if (msg.t === 'input') {
      const dx = Math.max(-1, Math.min(1, Number(msg.dx) || 0));
      const dy = Math.max(-1, Math.min(1, Number(msg.dy) || 0));
      if (Number.isFinite(dx)) p.dirx = dx;
      if (Number.isFinite(dy)) p.diry = dy;
    } else if (msg.t === 'upgrade') {
      if (p.up && p.offers.some(o => o.id === msg.id)) {
        applyUpgrade(p, msg.id);
        p.pending--;
        if (p.pending > 0) {
          p.offers = rollOffers(p);
          p.rerolls = REROLL_MAX;   /* 每一轮三选一都有两次刷新 */
        } else { p.up = false; p.offers = []; p.rerolls = 0; }
        effects.push({ k: 'pick', x: p.x, y: p.y, name: p.name });
      }
    } else if (msg.t === 'reroll') {
      if (p.up && p.rerolls > 0) {
        const was = p.offers.map(o => o.id).join(',');
        /* 别刷出来跟上一轮一模一样，抽不到不同的就认了 */
        for (let i = 0; i < 10; i++) {
          const next = rollOffers(p);
          p.offers = next;
          if (next.map(o => o.id).join(',') !== was) break;
        }
        p.rerolls--;
        effects.push({ k: 'reroll', x: p.x, y: p.y });
      }
    } else if (msg.t === 'pause') {
      p.paused = !!msg.on;
      p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
      /* 取消暂停时兜底：自己掉队了（关卡跟房主不一致）就对齐房主，别永远卡在上一关 */
      if (!msg.on) {
        const host = hostPlayer();
        if (host && host !== p && p.stage !== host.stage) {
          p.stage = host.stage;
          p.stageKills = host.stageKills;
          p.stageNeed = host.stageNeed;
          p.clearT = 0;
          p.pending = 0;
          p.ready = false;
          p.up = false;
          p.offers = [];
          p.intermission = host.intermission;
        }
      }
    } else if (msg.t === 'quit') {
      /* 主动退出本局，一律按阵亡算：倒地进观战（队友清关才复活）；一命模式直接出局；
         场上没有活人了就正常结算回基地——单人退出等于立刻结束本局 */
      if (phase === 'playing' && p.inGame && p.alive) {
        p.paused = false;
        p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
        p.hp = 0;
        p.alive = false;
        effects.push({ k: 'dead', x: p.x, y: p.y, id: p.id });
        checkRunOver();
      }
    } else if (msg.t === 'next') {
      if (p.intermission && !p.up) { p.ready = true; advanceIfAllReady(); }
    } else if (msg.t === 'mode') {
      if (phase !== 'hub') return;
      const host = hostPlayer();
      if (!host || host.id !== p.id) { ws.send(JSON.stringify(hubMsg(ws))); return; }   /* 非房主拒 */
      const m = String(msg.mode || '');
      if (!MODES[m]) return;
      mode = m;
      for (const q of players.values()) q.ready = false;   /* 房主换模式，所有人准备清零 */
      broadcastHub();
    } else if (msg.t === 'map') {
      if (phase !== 'hub') { try { ws.send(JSON.stringify({ t: 'map:err', msg: '现在不能换图' })); } catch (e) {} return; }
      const host = hostPlayer();
      if (!host || host.id !== p.id) { try { ws.send(JSON.stringify({ t: 'map:err', msg: '现在不能换图' })); } catch (e) {} return; }
      const idx = Number(msg.idx);
      const u = ws.user ? accounts.users[ws.user] : null;
      const maps = u ? (u.maps || 1) : 1;
      if (!Number.isInteger(idx) || idx < 1 || idx > 4) { try { ws.send(JSON.stringify({ t: 'map:err', msg: '这张图还没解锁' })); } catch (e) {} return; }
      if (idx > maps) { try { ws.send(JSON.stringify({ t: 'map:err', msg: '这张图还没解锁' })); } catch (e) {} return; }
      mapIdx = idx;
      for (const q of players.values()) q.ready = false;   /* 房主换图，所有人准备清零 */
      broadcastHub();
    } else if (msg.t === 'ready') {
      if (phase !== 'hub' || !mode) return;
      p.ready = !!msg.on;
      broadcastHub();
      maybeStart();
    } else if (msg.t === 'restart') {
      if (phase !== 'hub') return;
      p.ready = false;
      resetToHubState(p);
      broadcastHub();
    } else if (msg.t === 'meta:buy') {
      const id = String(msg.id || '');
      /* 只认自己的键：用 hasOwnProperty 挡住 '__proto__'/'constructor' 这类原型链名字，
         否则 def 会取到 Object.prototype，def.price 不是函数，直接把读消息的回调抛崩 */
      const def = Object.prototype.hasOwnProperty.call(META_UP, id) ? META_UP[id] : null;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!def || !u) { try { ws.send(JSON.stringify({ t: 'meta:err', msg: '没有这个升级项' })); } catch (e) {} return; }
      const lv = u.up[id] || 0;
      if (lv >= def.max) { try { ws.send(JSON.stringify({ t: 'meta:err', msg: '已满级' })); } catch (e) {} return; }
      const cost = def.price(lv);
      if (u.cores < cost) { try { ws.send(JSON.stringify({ t: 'meta:err', msg: '晶核不够' })); } catch (e) {} return; }
      u.cores -= cost;
      u.up[id] = lv + 1;
      saveAccounts();
      sendMeta(ws);
    }
  }

  ws.on('close', () => {
    if (!ws.id || !players.has(ws.id)) return;
    if (sockets.get(ws.id) !== ws) return;   /* 这个座位已经被新连接接走了 */
    const p = players.get(ws.id);
    players.delete(ws.id);
    sockets.delete(ws.id);
    effects.push({ k: 'left', name: p.name });
    const wasHost = ws.id === hostId;
    if (p.token) {
      seats.set(p.token, { p, wasHost, at: Date.now() });
      setTimeout(() => {
        const st = seats.get(p.token);
        if (st && st.p === p) seats.delete(p.token);
        /* 所有人离线且座位也过期了：把卡在 playing 的房间拉回基地 */
        if (players.size === 0 && seats.size === 0 && phase === 'playing') { phase = 'hub'; mode = null; }
      }, SEAT_TTL);
    }
    if (wasHost) { hostId = null; hostPlayer(); }
    if (players.size === 0) resetWorld();
  });
});

setInterval(() => {
  const now = Date.now();
  DT = Math.min(0.15, Math.max(0.005, (now - lastLoopAt) / 1000));
  lastLoopAt = now;
  const t0 = PERF ? process.hrtime.bigint() : 0;
  tick();
  broadcast();
  if (PERF) perfTicks.push(Number(process.hrtime.bigint() - t0) / 1e6);
}, TICK_MS);

loadAccounts();
server.listen(PORT, () => {
  console.log(`MARVEL ROGUE server on http://localhost:${PORT}`);
});

/* 兜底：任何没接住的异常都只记一笔，别把整屋人踢下线 */
process.on('uncaughtException', (e) => {
  console.error('[uncaught]', (e && e.stack) || e);
});
process.on('unhandledRejection', (e) => {
  console.error('[unhandledRejection]', (e && e.stack) || e);
});
