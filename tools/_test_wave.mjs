import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8799);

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
  /* 前端错误上报：唯一新增的 HTTP 路由，仅接受 POST，body 超过 4KB 截断 */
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
      } catch (e) { /* 日志写入失败不得导致服务端崩溃 */ }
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
const TICK_MS = 50;
const DT = TICK_MS / 1000;
let tickN = 0;
let seq = 1;

const players = new Map();   // id -> player
const sockets = new Map();   // id -> ws
let monsters = [];
let orbs = [];
let effects = [];
let projectiles = [];

const rnd = (a, b) => a + Math.random() * (b - a);
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };

const BOSS_STAGE_EVERY = Math.max(1, Number(process.env.BOSS_EVERY) || 10);
const stageIsBoss = (stage) => stage % BOSS_STAGE_EVERY === 0;
const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : Math.min(34, 10 + (stage - 1) * 2);
const STAGE_SETTLE = 2;          /* 击杀最后一个怪物后，等待 2 秒再结算 */
let waveStage = 0, waveLeft = 0; /* 每关固定的出怪额度 */

function makePlayer(id, name) {
  return {
    id, name: String(name || '无名氏').slice(0, 12),
    x: rnd(-120, 120), y: rnd(-120, 120),
    dirx: 0, diry: 0, vx: 0, vy: 0,
    hp: 120, maxHp: 120, speed: 260,
    dmg: 14, atkSpeed: 2.1, range: 280, crit: 0.06,
    exp: 0, need: 10, level: 1, kills: 0,
    stage: 1, stageKills: 0, stageNeed: stageNeedFor(1),
    intermission: false, pending: 0, pendingTotal: 0, rerolls: 0, paused: false,
    clearT: 0,
    alive: true, respawnT: 0, up: false, offers: [],
    cd: 0, flash: 0,
    weapons: {},
    cdShield: 0.6, cdChain: 1.2, cdBurst: 0.2, cdFlame: 0.8, cdFrost: 1.0, cdDagger: 1.4,
  };
}

/* 关卡结算：暂停全场，将累积经验一次性兑换为升级次数 */
function clearStage(p) {
  if (p.intermission) return;
  p.clearT = 0;
  p.intermission = true;
  p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
  for (const o of orbs) {
    if (!o.got && d2(p, o) < 1200 * 1200) { o.got = true; p.exp += o.v; }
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

function nextStage(p) {
  p.stage++;
  p.stageKills = 0;
  p.stageNeed = stageNeedFor(p.stage);
  p.intermission = false;
  p.clearT = 0;
  p.pending = 0;
  p.pendingTotal = 0;
  p.up = false; p.offers = [];
  effects.push({ k: 'stage', x: p.x, y: p.y, id: p.id, stage: p.stage });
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
  for (const c of STAT_CARDS) pool.push({ card: c, w: 1 });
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
    case 'u:crit': p.crit = Math.min(0.75, p.crit + 0.12); break;
  }
}

function avgStage() {
  let s = 0, n = 0;
  for (const p of players.values()) { s += p.stage; n++; }
  return n ? s / n : 1;
}

/* 场上存活怪物上限：按关卡决定，不按服务器运行时长 */
function monsterTarget() {
  const bossFight = monsters.some(m => !m.dead && m.kind === 'boss');
  if (bossFight) return Math.min(24, 6 + players.size * 3);
  return Math.min(60, 8 + players.size * 4 + Math.round((avgStage() - 1) * 7));
}

/* 每关固定出怪额度：额度用尽后不再补充，清空后等待结算 */
function ensureWave() {
  const st = Math.max(1, Math.ceil(avgStage()));
  if (waveStage === st) return;
  waveStage = st;
  waveLeft = stageIsBoss(st) ? 0 : stageNeedFor(st) - 2;
}

function spawnMonster() {
  const alive = [...players.values()].filter(p => p.alive);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const r = rnd(520, 640);
  const st = avgStage();
  const roll = Math.random();
  /* 远程怪（酸液兵）此前刷新过多，降低概率并限制同屏数量 */
  const spitChance = st >= 2 ? Math.min(0.16, 0.03 + st * 0.012) : 0;
  const bruteChance = Math.min(0.3, 0.02 + st * 0.03);
  let kind = roll < spitChance ? 'spitter' : roll < spitChance + bruteChance ? 'brute' : 'grunt';
  if (kind === 'spitter') {
    const spitters = monsters.filter(m => !m.dead && m.kind === 'spitter').length;
    const spitCap = Math.min(6, 1 + Math.floor(st / 2));
    if (spitters >= spitCap) kind = 'grunt';
  }
  const m = {
    id: seq++,
    x: c.x + Math.cos(ang) * r,
    y: c.y + Math.sin(ang) * r,
    hp: kind === 'spitter' ? 34 + st * 9 : kind === 'brute' ? 60 + st * 18 : 24 + st * 8,
    kind,
    spd: kind === 'spitter' ? rnd(54, 68) : kind === 'brute' ? rnd(45, 58) : rnd(72, 92),
    r: kind === 'spitter' ? 16 : kind === 'brute' ? 26 : 17,
    cd: 0, dead: false, flash: 0, slowT: 0,
    shootCd: rnd(1.2, 2.6),
  };
  m.maxHp = m.hp;
  monsters.push(m);
}

/* ================= Boss ================= */
const BOSS_NAMES = ['铁皮暴君', '连环重炮', '钢筋屠夫', '血色公爵', '钢齿巨兽'];
const BOSS_HP_MUL = Math.max(0.05, Number(process.env.BOSS_HP_MUL) || 1);

function spawnBoss(stage) {
  const alive = [...players.values()].filter(p => p.alive);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const hp = Math.round((700 + stage * 180) * BOSS_HP_MUL);
  const m = {
    id: seq++, kind: 'boss',
    x: c.x + Math.cos(ang) * 600, y: c.y + Math.sin(ang) * 600,
    hp, maxHp: hp, r: 46, spd: 66,
    name: BOSS_NAMES[(stage / BOSS_STAGE_EVERY - 1) % BOSS_NAMES.length],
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
    if (!p.alive || p.intermission || p.paused) continue;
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
      if (!m.dashHit) { m.dashHit = true; hurtPlayer(best, 18); }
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
      mbullets.push({ id: seq++, x: m.x, y: m.y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 3.2, dmg: 10 });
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
    if (m.cd <= 0) { m.cd = 1.6; hurtPlayer(best, 14); }
  }
}

let mbullets = [];
function tickMBullets() {
  for (const b of mbullets) {
    b.x += b.vx * DT; b.y += b.vy * DT; b.life -= DT;
    if (b.life <= 0) { b.dead = true; continue; }
    for (const p of players.values()) {
      if (!p.alive || p.intermission || p.paused) continue;
      const hitR = b.r ? b.r + 18 : 32;
      if (d2(b, p) < hitR * hitR) { hurtPlayer(p, b.dmg); b.dead = true; break; }
    }
    if (Math.abs(b.x) > WORLD_R || Math.abs(b.y) > WORLD_R) b.dead = true;
  }
  mbullets = mbullets.filter(b => !b.dead);
}

function hurtPlayer(p, dmg) {
  p.hp -= dmg;
  p.flash = 1;
  effects.push({ k: 'hurt', x: p.x, y: p.y, id: p.id });
  if (p.hp <= 0) {
    p.hp = 0; p.alive = false; p.respawnT = 3.5;
    effects.push({ k: 'dead', x: p.x, y: p.y, id: p.id });
  }
}

/* ================= 伤害与击杀 ================= */
function rollDmg(p, mul) {
  const crit = Math.random() < p.crit;
  return { dmg: Math.max(1, Math.round(p.dmg * mul * (crit ? 2 : 1) * rnd(0.9, 1.1))), crit };
}

function killMonster(m, p) {
  m.dead = true;
  if (m.kind === 'boss') {
    effects.push({ k: 'boom', x: m.x, y: m.y, big: true, boss: true });
    for (let i = 0; i < 14; i++) orbs.push({ x: m.x + rnd(-40, 40), y: m.y + rnd(-40, 40), v: 4, id: seq++ });
    for (const pp of players.values()) {
      if (pp.intermission || pp.paused) continue;
      if (stageIsBoss(pp.stage)) { pp.stageKills = pp.stageNeed; if (pp.clearT <= 0) pp.clearT = STAGE_SETTLE; }
    }
    return;
  }
  p.kills++;
  effects.push({ k: 'boom', x: m.x, y: m.y, big: m.kind === 'brute' });
  const n = m.kind === 'brute' ? 4 : m.kind === 'spitter' ? 3 : 2;
  for (let i = 0; i < n; i++) orbs.push({ x: m.x + rnd(-14, 14), y: m.y + rnd(-14, 14), v: 2, id: seq++ });
  if (!stageIsBoss(p.stage)) {
    /* 多人同关时进度共享：击杀计入仍留在本关的玩家，避免有人停留在 3/10 无法结算 */
    for (const pp of players.values()) {
      if (pp.intermission || pp.paused) continue;
      if (pp.stage !== p.stage) continue;
      if (pp.stageKills < pp.stageNeed) pp.stageKills++;
      if (pp.stageKills >= pp.stageNeed && pp.clearT <= 0) pp.clearT = STAGE_SETTLE;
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
    if (!owner || !owner.alive) { pr.dead = true; continue; }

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

  /* ---- 全场暂停：所有玩家处于结算面板或已按 ESC，世界停止 ---- */
  const pArr = [...players.values()];
  if (pArr.length > 0 && pArr.every(p => p.intermission || p.paused)) {
    for (const p of pArr) if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
    return;
  }

  /* ---- Boss 出场：仅跟随仍在挑战它的关卡，玩家离开或进入下一关即撤回 ---- */
  const boss = monsters.find(m => !m.dead && m.kind === 'boss');
  if (boss && ![...players.values()].some(p => p.stage === boss.stage)) boss.dead = true;
  const needBoss = [...players.values()].find(p => !p.intermission && !p.paused && p.alive && stageIsBoss(p.stage));
  if (!boss && needBoss) spawnBoss(needBoss.stage);

  /* ---- 玩家 ---- */
  for (const p of players.values()) {
    if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
    if (p.intermission || p.paused) { p.vx = 0; p.vy = 0; continue; }
    if (p.clearT > 0) {
      p.clearT -= DT;
      if (p.clearT <= 0) clearStage(p);
      if (p.intermission) continue;
    }
    if (!p.alive) {
      p.respawnT -= DT;
      if (p.respawnT <= 0) {
        p.alive = true; p.hp = p.maxHp;
        p.x = rnd(-150, 150); p.y = rnd(-150, 150);
        p.up = false; p.offers = [];
      }
      continue;
    }
    const len = Math.hypot(p.dirx, p.diry);
    if (len > 0) {
      p.x += (p.dirx / len) * p.speed * DT;
      p.y += (p.diry / len) * p.speed * DT;
      p.vx = p.dirx / len; p.vy = p.diry / len;
    } else { p.vx = 0; p.vy = 0; }
    const rr = Math.hypot(p.x, p.y);
    if (rr > WORLD_R) { p.x *= WORLD_R / rr; p.y *= WORLD_R / rr; }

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
      if (!p.alive || p.intermission || p.paused) continue;
      const dd = d2(m, p);
      if (dd < bs) { bs = dd; best = p; }
    }
    if (m.slowT > 0) m.slowT -= DT;
    const spdMul = m.slowT > 0 ? 0.55 : 1;
    if (best) {
      const d = Math.sqrt(bs) || 1;
      const ux = (best.x - m.x) / d, uy = (best.y - m.y) / d;
      if (m.kind === 'spitter') {
        /* 远程：距离过远则接近，过近则后退，中距原地攻击 */
        let mv = 0;
        if (d > 340) mv = 1;
        else if (d < 230) mv = -0.75;
        if (mv) { m.x += ux * m.spd * spdMul * DT * mv; m.y += uy * m.spd * spdMul * DT * mv; }
        m.shootCd -= DT;
        if (d < 470 && m.shootCd <= 0) {
          m.shootCd = rnd(2.6, 3.6);
          mbullets.push({
            id: seq++, x: m.x, y: m.y, vx: ux * 320, vy: uy * 320,
            life: 2.0, dmg: 7, r: 8, k: 1,
          });
          effects.push({ k: 'spit', x: m.x, y: m.y });
        }
        continue;
      }
      m.x += ux * m.spd * spdMul * DT;
      m.y += uy * m.spd * spdMul * DT;
      m.cd -= DT;
      if (d < m.r + 22 && m.cd <= 0) {
        m.cd = 1.2;
        hurtPlayer(best, m.kind === 'brute' ? 10 : 5);
      }
    }
  }
  monsters = monsters.filter(m => !m.dead);

  /* ---- 经验球：向最近玩家移动 ---- */
  for (const o of orbs) {
    if (o.got) continue;
    let best = null, bs = Infinity;
    for (const p of players.values()) {
      if (!p.alive || p.intermission || p.paused) continue;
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

  /* ---- 刷怪：每关固定额度，用尽后不再补充 ---- */
  ensureWave();
  if (waveLeft > 0 && monsters.length < monsterTarget()) { spawnMonster(); waveLeft--; }

  /* 额度用尽且场上清空即判定本关结束：即使因漏杀/离场导致计数不足，也不得停留在 8/10 */
  if (waveLeft <= 0 && monsters.length === 0 && !stageIsBoss(waveStage)) {
    for (const p of players.values()) {
      if (p.intermission || p.paused) continue;
      if (p.stage !== waveStage) continue;
      if (p.stageKills < p.stageNeed) p.stageKills = p.stageNeed;
      if (p.clearT <= 0) p.clearT = STAGE_SETTLE;
    }
  }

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
      d: p.dmg, s: Math.round(p.speed), rg: Math.round(p.range),
      cr: +p.crit.toFixed(3), at: Math.round(p.atkSpeed * 100) / 100, ct: +p.clearT.toFixed(1),
      st: p.stage, sk: p.stageKills, skn: p.stageNeed,
      im: p.intermission ? 1 : 0, pd: p.pending, pdt: p.pendingTotal, wp: p.weapons,
      rr: p.rerolls, pz: p.paused ? 1 : 0,
      bs: stageIsBoss(p.stage) ? 1 : 0,
    });
  }
  const ms = monsters.map(m => ({
    i: m.id, x: Math.round(m.x), y: Math.round(m.y), hp: Math.round(m.hp),
    type: m.kind === 'boss' ? 2 : m.kind === 'brute' ? 1 : m.kind === 'spitter' ? 3 : 0,
    nm: m.name || '', mh: Math.round(m.maxHp), f: +m.flash.toFixed(2),
  }));
  const os = orbs.map(o => ({ i: o.id, x: Math.round(o.x), y: Math.round(o.y) }));
  const mbs = mbullets.map(b => ({ i: b.id, x: Math.round(b.x), y: Math.round(b.y), k: b.k ? 1 : 0 }));
  const prs = projectiles.map(pr => ({
    i: pr.id, k: pr.kind === 'shield' ? 0 : pr.kind === 'dagger' ? 2 : 1,
    x: Math.round(pr.x), y: Math.round(pr.y),
    a: +(pr.kind === 'shield' ? (pr.spin || 0) : Math.atan2(pr.vy, pr.vx)).toFixed(2),
  }));
  return {
    t: 'state', tick: tickN,
    p: ps, m: ms, o: os, mbs, pr: prs, ef: effects,
  };
}

function broadcast() {
  if (wss.clients.size) {
    const msg = JSON.stringify(snapshot());
    for (const ws of wss.clients) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }
  /* 无连接时仍需清理，否则 effects 持续累积导致内存增长 */
  effects = [];
}

/* 最后一名玩家离开后清空世界，避免将上一局的怪物与 Boss 留给后续玩家 */
function resetWorld() {
  monsters = [];
  mbullets = [];
  projectiles = [];
  orbs = [];
  effects = [];
  tickN = 0;
  waveStage = 0; waveLeft = 0;
}

/* ================= 网络 ================= */
wss.on('connection', (ws) => {
  ws.id = null;

  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch { return; }

    if (msg.t === 'join') {
      if (ws.id && players.has(ws.id)) {
        const old = players.get(ws.id);
        players.delete(ws.id);
        sockets.delete(ws.id);
        effects.push({ k: 'left', name: old.name });
      }
      const id = seq++;
      const p = makePlayer(id, msg.name);
      players.set(id, p);
      sockets.set(id, ws);
      ws.id = id;
      ws.send(JSON.stringify({ t: 'welcome', id, world: WORLD_R }));
      effects.push({ k: 'join', name: p.name, x: p.x, y: p.y });
      return;
    }

    /* 延迟探测：仅返回 pong，原样带回时间戳，不影响任何游戏状态。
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
        /* 避免刷新结果与上一轮完全相同，无法抽到不同卡时接受原结果 */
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
    } else if (msg.t === 'next') {
      if (p.intermission && !p.up) nextStage(p);
    }
  });

  ws.on('close', () => {
    if (ws.id && players.has(ws.id)) {
      const p = players.get(ws.id);
      players.delete(ws.id);
      sockets.delete(ws.id);
      effects.push({ k: 'left', name: p.name });
      if (players.size === 0) resetWorld();
    }
  });
});

setInterval(() => {
  tick();
  broadcast();
}, TICK_MS);

server.listen(PORT, () => {
  console.log(`MARVEL ROGUE server on http://localhost:${PORT}`);
});
