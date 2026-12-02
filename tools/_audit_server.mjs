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
  /* 极轻量健康检查：用于隧道守护与排障，不读取 snapshot、不影响游戏状态 */
  if ((req.url || '').split('?')[0] === '/healthz') {
    const body = JSON.stringify({ ok: true, players: players.size, uptime: Math.round(process.uptime()) });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
    return;
  }

  /* 压测计时结果：仅 PERF=1 时记录数据，正常运行返回 enabled:false */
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

  /* 前端错误上报：唯一新增的 HTTP 路由，仅接受 POST，body 超过 4KB 时截断 */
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
const BASE_R = 300;               /* 基地圆形平台的活动半径 */
const TICK_MS = 50;
/* Windows 上 setInterval(50) 实际间隔约 62ms（定时器粒度 15.6ms）；
   若 DT 固定为 0.05，游戏速度仅为正常的八成。因此 DT 按实际间隔计算，间隔偏大时单步位移相应增大。 */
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
let minions = [];       /* 地面实体：地雷 / 炮台 / 陨石预告（不进快照，靠 effects 通知客户端） */
let puddles = [];       /* 毒池 */
let freezeT = 0;        /* 全屏冰封剩余秒数 */

const rnd = (a, b) => a + Math.random() * (b - a);
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; };

/* 五张主线地图：服务端按绝对关卡计算难度，客户端仅获取名称、背景双色与强调色 */
const MAPS = [
  { id: 1, name: '锈铁城郊', start: 1,  end: 10, bg: ['#241647', '#1b1033'], accent: '#ffe94d' },
  { id: 2, name: '冻雾矿坑', start: 11, end: 20, bg: ['#16283a', '#0d1a26'], accent: '#8ef0ff' },
  { id: 3, name: '熔血裂谷', start: 21, end: 30, bg: ['#2e1414', '#1b0b0b'], accent: '#ff7a3d' },
  { id: 4, name: '虚空王座', start: 31, end: 40, bg: ['#1a0f2b', '#0c0716'], accent: '#b48cff' },
  { id: 5, name: '余烬天穹', start: 41, end: 50, bg: ['#2a1a1f', '#140a10'], accent: '#ff9ad5' },
];
const mapIdxOf = (st) => Math.max(1, Math.min(5, Math.ceil(st / 10)));

const BOSS_EVERY_OVERRIDE = Number(process.env.BOSS_EVERY) || 0;   /* 环境变量仍可覆盖（保留用于 8800 加速服） */
let bossEvery = 10;               /* 每局开局按 mode 设定：standard 10 / horde 5 / onelife 10 */
let mode = null;                  /* 'standard' | 'horde' | 'onelife' | null(未选) */
let curChallenges = [];           /* 本局挑战词条 id 列表（房主开局前勾 0~3 个，只影响本局） */
let mapIdx = 1;                   /* 房主选中的图下标（1~4），三种模式都用它定起始关 */
let phase = 'hub';                /* 'hub'(基地) | 'playing'(局内) */
let settlePending = false;        /* 全灭后本 tick 收尾结算 */
let revivedStage = false;         /* 本关是否已经跑过复活 */
const stageIsBoss = (stage) => stage % bossEvery === 0;
const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : Math.round((10 + (stage - 1) * 2) * (mode === 'horde' ? 1.25 : 1) * (curChallenges.includes('swarm') ? 1.4 : 1));
const STAGE_SETTLE = 2;          /* 击败最后一只怪物后等待 2 秒再结算 */
let waveStage = 0, waveLeft = 0; /* 每关固定的出怪额度 */
let eliteQueue = [];             /* 精英待刷队列：{ aura, t }，t 为剩余延迟秒数 */
let hazards = [];                /* 场地环境元素：{ t, x, y, r, life? } */
let riftT = 12;                  /* 虚空裂隙生成倒计时 */
let riftRand = null;             /* map4 裂隙伪随机（确定性） */
let lavaTick = 0;                /* 岩浆每秒扣血累加器 */
let bossStageDone = 0;           /* 已经打过的 Boss 关，防止结算窗口内再次生成满血 Boss */
let hostId = null;               /* 房主为第一个进入的玩家，关卡进度以其为准 */
const SEAT_TTL = 10 * 60 * 1000; /* 断线后角色保留 10 分钟，重连后仍为原角色 */
const seats = new Map();         /* token -> { p, wasHost, at } */
function hostPlayer() {
  const h = hostId !== null ? players.get(hostId) : null;
  if (h) return h;
  /* 原房主离开后：移交给等级最高的玩家，等级相同时随机选择 */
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

/* ================= 装备与套装 ================= */
const GEAR_SLOTS = ['head', 'chest', 'boots', 'neck', 'gloves', 'relic'];
const BAG_CAP = 60;
const INS_DELAY = 30 * 60 * 1000;   /* 回保 30 分钟返还 */

const QUAL = ['white', 'green', 'blue', 'purple', 'gold', 'red'];
const QUAL_CN = { white: '白', green: '绿', blue: '蓝', purple: '紫', gold: '金', red: '红' };
const QUAL_COLOR = { white: '#cfd4e0', green: '#5fdc7a', blue: '#4fa8ff', purple: '#b46bff', gold: '#ffcf4d', red: '#ff5a5a' };
const QUAL_MUL = { white: 1, green: 1.2, blue: 1.45, purple: 1.75, gold: 2.15, red: 2.6 };
const QUAL_PRICE = { white: 5, green: 12, blue: 30, purple: 80, gold: 200, red: 500 };

/* 装备属性名（用于 desc 实时拼接） */
const MOD_NAME = { dmg: '伤害', atk: '攻速', spd: '移速', cd: '技能冷却', crit: '暴击率', cdmg: '暴击伤害', range: '射程', hp: '最大生命', exp: '经验', core: '晶核', leech: '击杀回血' };

/* 六套套装：件数跨部位算，同套最多 6 件。eff 里 dmg/atk/spd/cd/crit/range/hp/exp/core/burn
   落 gm 字段；slowT/frostDmg/freezeAdd/skillDmg/gift/maxHpMul/healOnHit/reviveAdd/reroll 是特殊效果 */
const SETS = {
  lava: { name: '熔岩之誓', color: '#ff7a3d', tiers: [
    { n: 2, desc: '伤害 +8%', eff: { dmg: 0.08 } },
    { n: 4, desc: '灼烧伤害 ×1.25', eff: { burn: 0.25 } },
    { n: 6, desc: '暴击率 +15%', eff: { crit: 0.15 } },
  ] },
  frost: { name: '霜语行者', color: '#8ef0ff', tiers: [
    { n: 2, desc: '减速时长 +20%', eff: { slowT: 0.20 } },
    { n: 4, desc: '被减速的怪受伤 +10%', eff: { frostDmg: 0.10 } },
    { n: 6, desc: '冰冻效果 +1s', eff: { freezeAdd: 1 } },
  ] },
  wild: { name: '荒野猎手', color: '#5bff9d', tiers: [
    { n: 2, desc: '移速 +8%', eff: { spd: 0.08 } },
    { n: 4, desc: '攻速 +12%', eff: { atk: 0.12 } },
    { n: 6, desc: '射程 +15%', eff: { range: 0.15 } },
  ] },
  void: { name: '虚空低语', color: '#b48cff', tiers: [
    { n: 2, desc: '技能冷却 -10%', eff: { cd: 0.10 } },
    { n: 4, desc: '技能伤害 +20%', eff: { skillDmg: 0.20 } },
    { n: 6, desc: '每 20 秒随机刷一次三选一', eff: { gift: 1 } },
  ] },
  bone: { name: '亡者遗骨', color: '#cfd4e0', tiers: [
    { n: 2, desc: '最大生命 +12%', eff: { maxHpMul: 0.12 } },
    { n: 4, desc: '受击回血 2%/次', eff: { healOnHit: 0.02 } },
    { n: 6, desc: '清关复活 +20 个百分点', eff: { reviveAdd: 0.20 } },
  ] },
  royal: { name: '王庭圣物', color: '#ffcf4d', tiers: [
    { n: 2, desc: '经验 +15%', eff: { exp: 0.15 } },
    { n: 4, desc: '晶核 +15%', eff: { core: 0.15 } },
    { n: 6, desc: '清点多一次刷新', eff: { reroll: 1 } },
  ] },
};

/* 36 件装备：六部位 × 六套各一件。mods 一律白装值，实际生效 = 白值 × QUAL_MUL[q]。
   range/hp 是整数固定值；crit/cdmg 是累加系数；其余是乘算系数。 */
const GEAR = {
  /* 头：射程 / 暴击 */
  g_head_lava:  { slot: 'head', set: 'lava',  name: '炎冠',     mods: { crit: 0.08 } },
  g_head_frost: { slot: 'head', set: 'frost', name: '霜语兜帽', mods: { range: 30 } },
  g_head_wild:  { slot: 'head', set: 'wild',  name: '猎手兜帽', mods: { range: 30 } },
  g_head_void:  { slot: 'head', set: 'void',  name: '虚空眼罩', mods: { crit: 0.08 } },
  g_head_bone:  { slot: 'head', set: 'bone',  name: '颅骨盔',   mods: { crit: 0.08 } },
  g_head_royal: { slot: 'head', set: 'royal', name: '王冠',     mods: { range: 30 } },
  /* 胸甲：最大生命 */
  g_chest_lava:  { slot: 'chest', set: 'lava',  name: '熔壳',     mods: { hp: 20 } },
  g_chest_frost: { slot: 'chest', set: 'frost', name: '冰鳞甲',   mods: { hp: 20 } },
  g_chest_wild:  { slot: 'chest', set: 'wild',  name: '猎手皮甲', mods: { hp: 20 } },
  g_chest_void:  { slot: 'chest', set: 'void',  name: '虚空长袍', mods: { hp: 20 } },
  g_chest_bone:  { slot: 'chest', set: 'bone',  name: '肋骨甲',   mods: { hp: 20 } },
  g_chest_royal: { slot: 'chest', set: 'royal', name: '王庭胸甲', mods: { hp: 20 } },
  /* 鞋子：移速 / 攻速 */
  g_boots_lava:  { slot: 'boots', set: 'lava',  name: '熔足',     mods: { spd: 0.06 } },
  g_boots_frost: { slot: 'boots', set: 'frost', name: '霜履',     mods: { spd: 0.06 } },
  g_boots_wild:  { slot: 'boots', set: 'wild',  name: '猎手长靴', mods: { atk: 0.10 } },
  g_boots_void:  { slot: 'boots', set: 'void',  name: '虚空步履', mods: { spd: 0.06 } },
  g_boots_bone:  { slot: 'boots', set: 'bone',  name: '骨足',     mods: { atk: 0.10 } },
  g_boots_royal: { slot: 'boots', set: 'royal', name: '王庭靴',   mods: { spd: 0.06 } },
  /* 项链：技能冷却 */
  g_neck_lava:  { slot: 'neck', set: 'lava',  name: '熔链',     mods: { cd: 0.08 } },
  g_neck_frost: { slot: 'neck', set: 'frost', name: '霜语吊坠', mods: { cd: 0.08 } },
  g_neck_wild:  { slot: 'neck', set: 'wild',  name: '猎手护符', mods: { cd: 0.08 } },
  g_neck_void:  { slot: 'neck', set: 'void',  name: '虚空坠饰', mods: { cd: 0.08 } },
  g_neck_bone:  { slot: 'neck', set: 'bone',  name: '骨链',     mods: { cd: 0.08 } },
  g_neck_royal: { slot: 'neck', set: 'royal', name: '王庭项链', mods: { cd: 0.08 } },
  /* 手套：伤害 / 暴击伤害 */
  g_gloves_lava:  { slot: 'gloves', set: 'lava',  name: '熔拳',     mods: { dmg: 0.08 } },
  g_gloves_frost: { slot: 'gloves', set: 'frost', name: '霜握',     mods: { cdmg: 0.25 } },
  g_gloves_wild:  { slot: 'gloves', set: 'wild',  name: '猎手手套', mods: { dmg: 0.08 } },
  g_gloves_void:  { slot: 'gloves', set: 'void',  name: '虚空手甲', mods: { cdmg: 0.25 } },
  g_gloves_bone:  { slot: 'gloves', set: 'bone',  name: '骨爪',     mods: { dmg: 0.08 } },
  g_gloves_royal: { slot: 'gloves', set: 'royal', name: '王庭手套', mods: { cdmg: 0.25 } },
  /* 圣遗物：经验 / 晶核 */
  g_relic_lava:  { slot: 'relic', set: 'lava',  name: '熔心',     mods: { core: 0.10 } },
  g_relic_frost: { slot: 'relic', set: 'frost', name: '霜核',     mods: { exp: 0.10 } },
  g_relic_wild:  { slot: 'relic', set: 'wild',  name: '猎手徽记', mods: { exp: 0.10 } },
  g_relic_void:  { slot: 'relic', set: 'void',  name: '虚空之瞳', mods: { core: 0.10 } },
  g_relic_bone:  { slot: 'relic', set: 'bone',  name: '亡者骨灰', mods: { exp: 0.10 } },
  g_relic_royal: { slot: 'relic', set: 'royal', name: '王庭圣杯', mods: { core: 0.10 } },
};

/* 装备词条池：k 用 MOD_NAME 键 + leech（击杀回血）。min/max 是白装基准值，生成时按品质 × QUAL_MUL[q]。
   fixed 表示固定整数值（range/hp 经 Math.round 取整），其余为百分比系数。 */
const AFFIX_POOL = {
  dmg:   { name: '伤害',     min: 0.04, max: 0.08, fixed: false },
  atk:   { name: '攻速',     min: 0.04, max: 0.08, fixed: false },
  spd:   { name: '移速',     min: 0.04, max: 0.08, fixed: false },
  cd:    { name: '技能冷却', min: 0.04, max: 0.08, fixed: false },
  crit:  { name: '暴击率',   min: 0.03, max: 0.06, fixed: false },
  cdmg:  { name: '暴击伤害', min: 0.10, max: 0.20, fixed: false },
  range: { name: '射程',     min: 12,   max: 24,   fixed: true },
  hp:    { name: '最大生命', min: 10,   max: 20,   fixed: true },
  exp:   { name: '经验',     min: 0.05, max: 0.10, fixed: false },
  core:  { name: '晶核',     min: 0.05, max: 0.10, fixed: false },
  leech: { name: '击杀回血', min: 0.005, max: 0.01, fixed: false },
};
/* 各品质词条条数：白 0 / 绿 1 / 蓝 1 / 紫 2 / 金 2 / 红 2 */
const AFFIX_COUNT = { white: 0, green: 1, blue: 1, purple: 2, gold: 2, red: 2 };

/* 生成一件装备的词条：条数按品质决定，键不重复，v 按品质 × QUAL_MUL[q]（fixed 取整，其余保留 3 位小数） */
function rollAffixes(q) {
  const n = AFFIX_COUNT[q] || 0;
  if (n <= 0) return [];
  const keys = Object.keys(AFFIX_POOL);
  const out = [];
  const used = new Set();
  for (let i = 0; i < n; i++) {
    let k = keys[Math.floor(Math.random() * keys.length)];
    let guard = 0;
    while (used.has(k) && guard++ < 20) k = keys[Math.floor(Math.random() * keys.length)];
    if (used.has(k)) continue;
    used.add(k);
    const def = AFFIX_POOL[k];
    const base = def.min + Math.random() * (def.max - def.min);
    const v = base * (QUAL_MUL[q] || 1);
    out.push({ k, v: def.fixed ? Math.round(v) : round3(v) });
  }
  return out;
}

/* 单条词条的展示文案：固定值「射程 +18」、百分比「暴击率 +4.5%」、暴伤「+0.20 倍」 */
function affixText(k, v) {
  const name = (AFFIX_POOL[k] && AFFIX_POOL[k].name) || MOD_NAME[k] || k;
  if (k === 'range' || k === 'hp') return name + ' +' + Math.round(v);
  if (k === 'cdmg') return name + ' +' + (Math.round(v * 100) / 100) + ' 倍';
  return name + ' +' + (Math.round(v * 1000) / 10) + '%';
}

function emptyGm() {
  return {
    dmg: 0, atk: 0, spd: 0, cd: 0, crit: 0, cdmg: 0, range: 0, hp: 0, exp: 0, core: 0, burn: 0, leech: 0,
    skillDmg: 0, slowT: 0, frostDmg: 0, freezeAdd: 0, maxHpMul: 0, healOnHit: 0, reviveAdd: 0, gift: 0, reroll: 0,
  };
}
function round3(x) { return Math.round(x * 1000) / 1000; }

/* 装备实例的完整拷贝（uid/gid/q + 词条 a + 强化 lv + 洗练次数 rr + 来源 src）。
   穿/卸/带出/回保等转移场景均须使用 cloneGear，不得仅复制 {uid,gid,q} 而丢失词条与强化数据；
   旧存档装备缺少 a/lv/rr 时按默认值处理，不得报错。 */
function cloneGear(g) {
  const o = { uid: g.uid, gid: g.gid, q: g.q };
  if (g.a && g.a.length) o.a = g.a.map(x => ({ k: x.k, v: x.v }));
  if (g.lv) o.lv = g.lv;
  if (g.rr) o.rr = g.rr;
  if (g.src) o.src = g.src;
  return o;
}

/* 装备变动后重算：先回退累加字段（crit/cdmg/range/hp），清零 gm，遍历六个部位累加单件 mods，
   再按套装件数应用档位；乘算字段存入 gm 供钩子读取，累加字段直接合并回 p。 */
function recalcGear(p) {
  p.crit = Math.max(0, p.crit - (p._gmCrit || 0));
  p.critMul = p.critMul - (p._gmCdmg || 0);
  p.range = p.range - (p._gmRange || 0);
  if ((p._gmHp || 0) || (p._gmMaxHpMul || 0)) {
    p.maxHp = Math.max(1, Math.round((p.maxHp - (p._gmHp || 0)) / (1 + (p._gmMaxHpMul || 0))));
  }
  p.hp = Math.min(p.hp, p.maxHp);

  const gm = emptyGm();
  const setCount = {};
  for (const slot of GEAR_SLOTS) {
    const g = p.gear[slot];
    if (!g || !g.gid) continue;
    const def = GEAR[g.gid];
    if (!def) continue;
    const lvMul = 1 + 0.05 * (g.lv || 0);        /* 强化倍率：0~5 级 → 1~1.25 */
    const mul = (QUAL_MUL[g.q] || 1) * lvMul;
    for (const k in def.mods) {
      const v = def.mods[k];
      if (k === 'range' || k === 'hp') gm[k] += Math.round(v * mul);   /* 固定值 */
      else gm[k] = round3(gm[k] + v * mul);                            /* 系数 */
    }
    /* 词条：v 生成时已乘品质，这里再乘强化倍率 */
    for (const a of (g.a || [])) {
      const vv = a.v * lvMul;
      if (a.k === 'range' || a.k === 'hp') gm[a.k] += Math.round(vv);
      else gm[a.k] = round3((gm[a.k] || 0) + vv);
    }
    setCount[def.set] = (setCount[def.set] || 0) + 1;
  }
  /* 套装档位（2/4/6 件分别触发，件数满足即全部应用） */
  for (const sid in setCount) {
    const n = setCount[sid];
    const set = SETS[sid];
    if (!set) continue;
    for (const tier of set.tiers) {
      if (n >= tier.n) for (const k in tier.eff) gm[k] = (gm[k] || 0) + tier.eff[k];
    }
  }
  p.gm = gm;
  p.gs = setCount;

  p._gmCrit = gm.crit;
  p._gmCdmg = gm.cdmg;
  p._gmRange = gm.range;
  p._gmHp = gm.hp;
  p._gmMaxHpMul = gm.maxHpMul;
  p.crit = Math.min(1, p.crit + gm.crit);
  p.critMul = p.critMul + gm.cdmg;
  p.range = p.range + gm.range;
  p.maxHp = Math.round(p.maxHp * (1 + gm.maxHpMul)) + gm.hp;
  p.hp = Math.min(p.hp, p.maxHp);
}

/* 单件装备的实时描述（不写死数字）：白装「射程 +30」、红装「射程 +78」 */
function gearDesc(gid, q) {
  const def = GEAR[gid];
  if (!def) return '';
  const mul = QUAL_MUL[q] || 1;
  const parts = [];
  for (const k in def.mods) {
    const v = def.mods[k] * mul;
    if (k === 'range' || k === 'hp') parts.push(MOD_NAME[k] + ' +' + Math.round(v));
    else if (k === 'cdmg') parts.push(MOD_NAME[k] + ' +' + (Math.round(v * 100) / 100) + ' 倍');
    else parts.push(MOD_NAME[k] + ' +' + (Math.round(v * 1000) / 10) + '%');
  }
  return parts.join(' · ');
}

/* 账号级 uid 自增（格式 'g'+n，全局唯一；调用方随后 saveAccounts 持久化 gearSeq） */
function newGearUid(u) {
  u.gearSeq = (u.gearSeq || 0) + 1;
  return 'g' + u.gearSeq;
}

/* 装备实例 → 客户端可展示的完整信息 */
function gearItem(g) {
  const def = GEAR[g.gid];
  const lv = g.lv || 0;
  const affix = (g.a || []).map(x => ({ k: x.k, v: x.v, cn: (AFFIX_POOL[x.k] && AFFIX_POOL[x.k].name) || MOD_NAME[x.k] || x.k }));
  let desc = def ? gearDesc(g.gid, g.q) : '';
  if (affix.length) desc += '　词条：' + affix.map(x => affixText(x.k, x.v)).join(' · ');
  return {
    uid: g.uid, gid: g.gid, q: g.q,
    name: def ? (def.name + (lv ? ' +' + lv : '')) : g.gid,
    desc,
    affix,
    lv,
    rr: g.rr || 0,
    slot: def ? def.slot : '',
    set: def ? def.set : '',
    setCn: def && SETS[def.set] ? SETS[def.set].name : '',
    color: def && SETS[def.set] ? SETS[def.set].color : '',
    qcn: QUAL_CN[g.q] || g.q,
    qcolor: QUAL_COLOR[g.q] || '#fff',
  };
}

/* 推送装备库面板快照（先结算回保） */
function sendGearInv(ws, u) {
  const back = claimInsurance(u);
  const bag = (u.bag || []).map(gearItem);
  const worn = {};
  for (const slot of GEAR_SLOTS) {
    const w = (u.worn && u.worn[slot]);
    worn[slot] = w ? gearItem(w) : null;
  }
  try {
    ws.send(JSON.stringify({ t: 'gear:inv', bag, worn, cores: u.cores, cap: BAG_CAP, insured: u.insured || [], claims: u.claims || [] }));
    if (back.length) ws.send(JSON.stringify({ t: 'gear:back', items: back }));
  } catch (e) {}
  if (back.length) saveAccounts();
}

/* 穿 / 卸 / 卖 / 回保 抽为纯函数，便于 vm 直接测试（返回 {err} 或 {ok}） */
function gearWear(u, uid) {
  if ((u.claims || []).some(c => c.uid === uid)) return { err: '回保中的装备不能穿' };
  const idx = (u.bag || []).findIndex(g => g.uid === uid);
  if (idx < 0) return { err: '库里没有这件' };
  const g = u.bag[idx];
  const def = GEAR[g.gid];
  if (!def) return { err: '装备不存在' };
  const slot = def.slot;
  const old = u.worn[slot];
  u.bag.splice(idx, 1);
  if (old) {
    if (u.bag.length >= BAG_CAP) { u.bag.splice(idx, 0, g); return { err: '装备库已满' }; }
    u.bag.push(cloneGear(old));
  }
  u.worn[slot] = cloneGear(g);
  return { ok: true };
}
function gearOff(u, slot) {
  if (!GEAR_SLOTS.includes(slot)) return { err: '槽位不存在' };
  const w = u.worn[slot];
  if (!w) return { err: '该部位没穿装备' };
  if ((u.bag || []).length >= BAG_CAP) return { err: '装备库已满' };
  u.bag.push(cloneGear(w));
  u.worn[slot] = null;
  return { ok: true };
}
function gearSell(u, uid) {
  for (const slot of GEAR_SLOTS) if (u.worn[slot] && u.worn[slot].uid === uid) return { err: '穿在身上的不能卖' };
  if ((u.claims || []).some(c => c.uid === uid)) return { err: '回保中的装备不能卖' };
  const idx = (u.bag || []).findIndex(g => g.uid === uid);
  if (idx < 0) return { err: '库里没有这件' };
  const g = u.bag[idx];
  u.bag.splice(idx, 1);
  u.cores += QUAL_PRICE[g.q] || 5;
  return { ok: true };
}

/* 洗练费用：QUAL_PRICE[q] * (0.5 + 0.5 * min(rr, 9))，rr 到 9 封顶 */
function rerollCost(g) {
  return Math.round((QUAL_PRICE[g.q] || 5) * (0.5 + 0.5 * Math.min(g.rr || 0, 9)));
}
/* 洗练：重新随机该件装备的全部词条。校验条件：在背包中、非白装、晶核充足 */
function gearReroll(u, uid) {
  const idx = (u.bag || []).findIndex(g => g.uid === uid);
  if (idx < 0) return { err: '库里没有这件' };
  const g = u.bag[idx];
  if (g.q === 'white') return { err: '白装没有词条' };
  const cost = rerollCost(g);
  if (u.cores < cost) return { err: '晶核不够' };
  u.cores -= cost;
  g.rr = Math.min(9, (g.rr || 0) + 1);
  g.a = rollAffixes(g.q);
  return { ok: true, cost };
}

/* 合成：3 件同品质同部位 → 1 件同部位、品质升一级（红色不可合成）。新装备 src:'fuse'，词条重新随机。 */
function gearFuse(u, uids) {
  if (!Array.isArray(uids) || uids.length !== 3) return { err: '需要正好 3 件' };
  const items = [];
  for (const uid of uids) {
    const idx = (u.bag || []).findIndex(g => g.uid === uid);
    if (idx < 0) return { err: '有件不在库里' };
    items.push({ g: u.bag[idx], idx });
  }
  const def0 = GEAR[items[0].g.gid];
  if (!def0) return { err: '装备不存在' };
  const slot = def0.slot, q = items[0].g.q;
  for (const it of items) {
    const def = GEAR[it.g.gid];
    if (!def || def.slot !== slot) return { err: '三件部位要相同' };
    if (it.g.q !== q) return { err: '三件品质要相同' };
  }
  if (q === 'red') return { err: '红色无法合成' };
  /* 合成净减 2 格（去 3 加 1），不会撑满，这里只做防御性校验 */
  if ((u.bag || []).length - 3 + 1 > BAG_CAP) return { err: '装备库已满' };
  items.sort((a, b) => b.idx - a.idx);
  for (const it of items) u.bag.splice(it.idx, 1);
  const nextQ = QUAL[QUAL.indexOf(q) + 1] || q;
  const pool = Object.keys(GEAR).filter(gid => GEAR[gid].slot === slot);
  const gid = pool.length ? pool[Math.floor(Math.random() * pool.length)] : items[0].g.gid;
  const g = { uid: newGearUid(u), gid, q: nextQ, src: 'fuse', a: rollAffixes(nextQ) };
  u.bag.push(g);
  return { ok: true, uid: g.uid };
}

/* 强化：费用 10*(lv+1)，lv 0~5；达到 5 时拒绝 */
function gearUp(u, uid) {
  const idx = (u.bag || []).findIndex(g => g.uid === uid);
  if (idx < 0) return { err: '库里没有这件' };
  const g = u.bag[idx];
  const lv = g.lv || 0;
  if (lv >= 5) return { err: '已强化到顶' };
  const cost = 10 * (lv + 1);
  if (u.cores < cost) return { err: '晶核不够' };
  u.cores -= cost;
  g.lv = lv + 1;
  return { ok: true, cost };
}
/* 基地「人物」面板：丢弃当前穿戴的装备并直接销毁（不入库、不返还晶核） */
function gearTrash(u, slot) {
  if (!GEAR_SLOTS.includes(slot)) return { err: '槽位不存在' };
  const w = u.worn[slot];
  if (!w) return { err: '该部位没穿装备' };
  u.insured = (u.insured || []).filter(x => x !== w.uid);
  u.worn[slot] = null;
  return { ok: true };
}
function gearInsure(u, slot, on) {
  if (!GEAR_SLOTS.includes(slot)) return { err: '槽位不存在' };
  const w = u.worn[slot];
  if (!w) return { err: '该部位没穿装备' };
  u.insured = u.insured || [];
  const has = u.insured.includes(w.uid);
  if (on && !has) u.insured.push(w.uid);
  else if (!on && has) u.insured = u.insured.filter(x => x !== w.uid);
  return { ok: true };
}

/* 品质按关卡随机抽取（权重百分比，白/绿/蓝/紫/金/红） */
function rollQual(st) {
  const table = st <= 5 ? [70, 25, 5, 0, 0, 0]
    : st <= 10 ? [50, 30, 15, 5, 0, 0]
    : st <= 20 ? [30, 32, 25, 10, 3, 0]
    : st <= 30 ? [15, 25, 30, 20, 8, 2]
    : [8, 18, 28, 26, 15, 5];
  let r = Math.random() * 100;
  for (let i = 0; i < 6; i++) { r -= table[i]; if (r < 0) return QUAL[i]; }
  return 'white';
}

function weightedPick(pool, wfn) {
  let total = 0;
  for (const g of pool) total += wfn(g);
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const g of pool) { r -= wfn(g); if (r < 0) return g; }
  return pool[pool.length - 1];
}

/* 清关时随机生成装备掉落（独立机会，不占三选一；同 id 不重复，同部位已穿戴权重减半） */
function rollGearDrops(p) {
  const st = p.stage;
  const shift = st >= 21 ? 2 : st >= 11 ? 1 : 0;
  const r = Math.random();
  let n = r < [0.45, 0.35, 0.30][shift] ? 0
        : r < [0.85, 0.75, 0.68][shift] ? 1
        : r < [0.98, 0.94, 0.92][shift] ? 2 : 3;
  if (stageIsBoss(st)) n += 1;   /* Boss 关多掉一件 */
  n = Math.min(3, n);
  if (curChallenges.includes('greed')) n += 1;   /* 贪婪词条：掉落件数 +1（上限提到 4） */
  const u = accounts.users[p.user];
  const pool = Object.keys(GEAR);
  for (let i = 0; i < n; i++) {
    if (!pool.length) break;
    const gid = weightedPick(pool, (g) => p.gear[GEAR[g].slot] ? 0.5 : 1);
    if (!gid) break;
    const q = rollQual(st);
    p.gd.push({ uid: newGearUid(u), gid, q, src: 'drop', a: rollAffixes(q) });
    pool.splice(pool.indexOf(gid), 1);
  }
  p.gearTaken = false;
}

/* 回保返还：到期且库未满时回库，返回 back 列表（库满则保留在 claims，下次再试） */
function claimInsurance(u) {
  const now = Date.now();
  const back = [];
  const remain = [];
  u.claims = u.claims || [];
  u.bag = u.bag || [];
  for (const c of u.claims) {
    if (now >= c.readyAt && u.bag.length < BAG_CAP) { u.bag.push(cloneGear(c)); back.push(c); }
    else remain.push(c);
  }
  u.claims = remain;
  return back;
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
    clearT: 0, rushT: 75, rushOver: 0,
    alive: true, up: false, offers: { w: [], s: [] },
    downs: 0, downT: 0, revProg: 0, revBy: null, invT: 0, eliteUps: 0,
    inGame: false,
    cd: 0, flash: 0, slowT: 0,
    weapons: {}, evolved: {},
    cards: {}, dmgTakenMul: 1, cdMul: 1,
    gear: { head: null, chest: null, boots: null, neck: null, gloves: null, relic: null },
    gm: emptyGm(), gearOwned: {}, gd: [], gearTaken: false, loose: [], voidGiftT: 0,
    skills: {}, skCd: {}, rageEnd: 0, hotT: 0, orbitHits: {},
    cdShield: 0.6, cdChain: 1.2, cdBurst: 0.2, cdFlame: 0.8, cdFrost: 1.0, cdDagger: 1.4,
    cdIce: 0.5, cdBoom: 0.5, cdMine: 0.5, cdBlood: 0.5, cdTurret: 0.5,
    cdBlade: 0.5, cdCrossbow: 0.5, cdHammer: 0.5, cdFang: 0.5, cdBeam: 0.5, cdSpike: 0.5,
  };
}

/* ================= 局外：账号 / 晶核 / 升级项 ================= */
/* 测试副本（8799/8800）通过 DATA_DIR=<目录> 指向其他目录，避免测试账号写入线上 data/accounts.json */
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');

const META_UP = {
  atk:   { name: '力量', desc: '初始攻击 +2',    max: 10, price: (lv) => 25 + 15 * lv },
  hp:    { name: '体魄', desc: '最大生命 +15',   max: 10, price: (lv) => 25 + 15 * lv },
  spd:   { name: '身法', desc: '移速 +3%',       max: 8,  price: (lv) => 40 + 20 * lv },
  range: { name: '精研', desc: '攻击范围 +12',   max: 8,  price: (lv) => 30 + 15 * lv },
  crit:  { name: '锋刃', desc: '暴击率 +2%',     max: 8,  price: (lv) => 45 + 25 * lv },
  cdmg:  { name: '重击', desc: '暴击伤害 +0.1 倍', max: 6,  price: (lv) => 60 + 30 * lv },
};
const MODES = {
  standard: { name: '主线', mul: 1.0, cap: 50 },
  horde:    { name: '狂潮', mul: 1.3, cap: 0 },   /* 0 = 不封顶 */
  onelife:  { name: '一命', mul: 1.5, cap: 50 },
};

/* 挑战词条：局内难度修饰，只影响本局，不写账号存档（除"最高分"）。
   数值口径见任务单；rush 与狂潮互斥（ch 消息后端回落）。 */
const CHALLENGES = {
  swarm:   { name: '群体',     desc: '每关怪数量 +40%' },
  frenzy:  { name: '狂暴',     desc: '怪攻速 +25%' },
  tank:    { name: '铁皮',     desc: '怪生命 +35%' },
  greed:   { name: '贪婪',     desc: '掉落件数 +1，怪生命 +25%' },
  burnout: { name: '燃尽',     desc: '玩家技能冷却 +30%' },
  fragile: { name: '脆皮',     desc: '玩家最大生命 −25%' },
  rush:    { name: '速通',     desc: '每关限时 75 秒，超时不结束只扣分' },
  elite:   { name: '精英狂潮', desc: '精英出现概率 ×2' },
};
/* 挑战词条对怪生命的倍率（tank +35%、greed +25%，叠加） */
const challengeHpMul = () => (curChallenges.includes('tank') ? 1.35 : 1) * (curChallenges.includes('greed') ? 1.25 : 1);
/* 挑战词条对怪攻速的冷却倍率（frenzy：攻击间隔 ×0.8） */
const challengeCdMul = () => (curChallenges.includes('frenzy') ? 0.8 : 1);
/* 挑战分：关卡数 ×100 ×(1+0.25×词条数) + 击杀 ×2；速通超时扣 min(关卡×50, 超时秒×5)，最低 0 */
function challengeScore(stage, kills, rushOver, chList) {
  const n = chList.length;
  let s = stage * 100 * (1 + 0.25 * n) + kills * 2;
  if (chList.includes('rush')) s -= Math.min(stage * 50, Math.floor(rushOver || 0) * 5);
  return Math.max(0, Math.round(s));
}

let accounts = { v: 1, users: Object.create(null) };
function loadAccounts() {
  try {
    const j = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
    /* users 一律转为无原型对象：'__proto__' 等键存入后仅为普通账号，
       不会修改原型（修改原型会导致"用户名已存在"全部误判、登录返回异常 u） */
    if (j && j.users && typeof j.users === 'object') {
      const users = Object.create(null);
      for (const k of Object.keys(j.users)) {
        const u = j.users[k];
        /* 为旧账号补齐装备字段，避免因字段缺失报错 */
        u.bag = u.bag || [];
        u.worn = u.worn || {};
        u.gearSeq = u.gearSeq || 0;
        u.insured = u.insured || [];
        u.claims = u.claims || [];
        u.best = u.best || {};   /* 挑战最高分按模式存 */
        users[k] = u;
      }
      j.users = users;
      accounts = j;
    }
  } catch (e) { accounts = { v: 1, users: Object.create(null) }; }  /* 文件损坏或不存在时按空数据初始化，避免崩溃 */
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
/* __proto__/constructor 等名称本身可通过字符校验，但用作账号键会触发对象原型链问题：
   可能改写 users 原型，或使 scryptSync 收到 undefined 直接抛出异常——一律拒绝 */
const RESERVED_USERS = new Set(['__proto__', 'constructor', 'prototype']);
function validUser(s) { return validUserRe.test(s) && !RESERVED_USERS.has(s); }
/* 账号表一律按"自有键"查询，避免原型链上的属性混入 */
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

/* 三选一统一入口：将累计经验兑换为 n 次升级（n 为上限），设置 pending/up/offers。
   清关传 Infinity（全部兑换），精英击杀传 1。若已有待选（精英触发）则累加，不得覆盖。 */
function grantPending(p, n, extra = 0) {
  let ups = extra;
  while (p.exp >= p.need && ups < n) {
    p.exp -= p.need;
    p.level++;
    p.need = Math.round(10 + p.level * 4.5);
    ups++;
  }
  if (ups <= 0) return 0;
  if (p.up) {
    p.pending += ups;
    p.pendingTotal += ups;
  } else {
    p.pending = ups;
    p.pendingTotal = ups;
    p.up = true;
    p.rerolls = REROLL_MAX + ((p.gm && p.gm.reroll) || 0);
    p.offers = rollOffers(p);
  }
  return ups;
}

/* 关卡结算：暂停全场，将累积的经验一次性兑换为升级次数 */
function clearStage(p) {
  if (p.intermission) return;
  monsters = []; mbullets = [];   /* 结算时清空场上单位，避免带怪进入选卡 */
  p.ready = false;
  p.clearT = 0;
  p.intermission = true;
  /* 打通某张地图的最后一关（该图 end 关）→ 解锁下一张地图（上限 4）。
     条件有二：仅在主线中生效；且该玩家原本具备该图权限——
     随房主进入他人地图可正常游玩，但通关不解锁自己的进度，需自行开局重新通关 */
  const mpEnd = MAPS[mapIdxOf(p.stage) - 1];
  if (mode === 'standard' && mpEnd && p.stage === mpEnd.end) {
    const u = accounts.users[p.user];
    if (u && (u.maps || 1) >= mapIdx) {
      u.maps = Math.max(u.maps || 1, Math.min(5, mapIdxOf(p.stage) + 1));
    }
  }
  p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
  /* 清关复活：本关第一次结算时，救起所有倒地队友（一命模式不复活） */
  if (!revivedStage) { revivedStage = true; reviveDeadPlayers(); }
  for (const o of orbs) {
    if (!o.got && d2(p, o) < 1200 * 1200) { o.got = true; p.exp += o.v * (1 + ((p.gm && p.gm.exp) || 0)); p.stageExp += o.v; }
  }
  /* 装备掉落：清关时单独抽取一次（独立机会，不占三选一） */
  rollGearDrops(p);
  const ups = grantPending(p, Infinity, p.eliteUps || 0);
  p.eliteUps = 0;
  if (ups === 0 && !p.up) {
    p.pending = 0; p.pendingTotal = 0; p.up = false; p.rerolls = 0; p.offers = { w: [], s: [] };
  }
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
  p.rushT = 75;                     /* 速通词条：每关 75 秒倒计时，进新关重置 */
  p.ready = false;
  p.pending = 0;
  p.pendingTotal = 0;
  p.up = false; p.offers = { w: [], s: [] };
  p.gd = []; p.gearTaken = false;   /* 进下一关：掉落栏整栏丢弃（换下的投保件在 p.loose 里，结算时处理） */
  revivedStage = false;
  effects.push({ k: 'stage', x: p.x, y: p.y, id: p.id, stage: p.stage });
}

/* 须房间内所有玩家均点击「进入下一关」方可推进 */
function advanceIfAllReady() {
  /* 任一玩家暂停时禁止推进，避免暂停玩家滞留上一关 */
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
  { id: 'u:heal', name: '血药', desc: '生命 +35', ic: '💚' },
  { id: 'u:range', name: '长臂', desc: '攻击范围 +22', ic: '🎯' },
  { id: 'u:crit', name: '暴击', desc: '暴击率 +12%', ic: '💥' },
];

const HIGH_CARDS = [
  { id: 'u:dmg2', name: '铁拳', desc: '攻击力 +10', ic: '🥊' },
  { id: 'u:rate2', name: '疾风', desc: '攻速 +25%', ic: '🌀' },
  { id: 'u:crit2', name: '弱点', desc: '暴击率 +25%', ic: '🎯' },
  { id: 'u:cdmg', name: '暴伤', desc: '暴击伤害 +0.5 倍', ic: '💢' },
];

/* 任务 12 新增被动卡 20 张：另起一张表，原有 STAT_CARDS / HIGH_CARDS 不作修改。
   type 分为 common/trigger/mastery/high 四类，供第 8 关后按类型抽取卡池。 */
const STAT_CARDS2 = [
  /* 5.1 通用（1~7 关可出） */
  { id: 'u:armor', name: '坚壁', ic: '🧱', type: 'common', desc: '受到伤害 −8%' },
  { id: 'u:leech', name: '嗜血', ic: '🩸', type: 'common', desc: '击杀回 1% 最大生命' },
  { id: 'u:cdr', name: '聚能', ic: '🔮', type: 'common', desc: '技能冷却 −8%' },
  { id: 'u:greed', name: '贪婪', ic: '💰', type: 'common', desc: '晶核 +10%' },
  /* 5.2 触发（第 5 关后可出） */
  { id: 't:chain', name: '连锁反应', ic: '⚡', type: 'trigger', desc: '暴击命中对周围 r90 电一下（0.35×伤害，0.2s 一次）' },
  { id: 't:melt', name: '冰火同源', ic: '🔥', type: 'trigger', desc: '燃烧中的怪被冻结额外吃 0.8×攻击力' },
  { id: 't:bloom', name: '死亡绽放', ic: '☠️', type: 'trigger', desc: '精英死亡原地毒爆 r120（每秒 0.2，持续 3s）' },
  { id: 't:aftershock', name: '余震', ic: '💥', type: 'trigger', desc: '范围技能命中留 2s 余震区（r90，每秒 0.25）' },
  { id: 't:guardian', name: '护主', ic: '🛡️', type: 'trigger', desc: '生命掉到 30% 以下给 3s 护盾（20% 最大生命，60s 冷却）' },
  { id: 't:wind', name: '疾风步', ic: '💨', type: 'trigger', desc: '连续 3s 未受伤移速 +20%' },
  /* 5.3 武器专精（拿到对应武器才进池） */
  { id: 's:blade', name: '剑刃专精', ic: '🗡️', type: 'mastery', desc: '剑气宽度 +20%、射程 +20%' },
  { id: 's:crossbow', name: '弩箭专精', ic: '🏹', type: 'mastery', desc: '弩箭穿透 +1' },
  { id: 's:hammer', name: '锤系专精', ic: '🔨', type: 'mastery', desc: '砸地伤害 +25%、击退翻倍' },
  { id: 's:shield', name: '盾系专精', ic: '🛡️', type: 'mastery', desc: '回旋盾去回各附带 15% 吸血' },
  { id: 's:spell', name: '法术专精', ic: '✨', type: 'mastery', desc: '链电/磁暴/陨石范围 +15%' },
  /* 5.4 高阶（第 8 关后，带代价） */
  { id: 'h:allin', name: '孤注一掷', ic: '🎲', type: 'high', cost: '最大生命 −25%', desc: '伤害 +40%，最大生命 −25%' },
  { id: 'h:berserk', name: '狂战士', ic: '😡', type: 'high', cost: '', desc: '生命越低攻速越高，最多 +50%' },
  { id: 'h:gambler', name: '赌徒', ic: '🎰', type: 'high', cost: '非暴击伤害 −15%', desc: '暴击率 +20%，非暴击伤害 −15%' },
  { id: 'h:overload', name: '超载', ic: '⚡', type: 'high', cost: '每次施放扣 3% 最大生命', desc: '技能冷却 −25%，每次施放扣 3% 最大生命' },
  { id: 'h:lastword', name: '同归于尽', ic: '💥', type: 'high', cost: '', desc: '死亡时对 r200 造成 4×攻击力' },
];

const WEAPON_SLOTS = 4;
const REROLL_MAX = 2;
const WEAPONS = {
  shield: { name: '回旋盾', ic: '🛡️', maxLv: 5, desc: (lv) => `穿透折返，同一目标可多次命中 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  chain: { name: '闪电链', ic: '⚡', maxLv: 5, desc: (lv) => `连锁最近 3 个目标 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  burst: { name: '三连发', ic: '🔫', maxLv: 5, desc: (lv) => `扇形 3 发 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  flame: { name: '喷火', ic: '🔥', maxLv: 5, desc: (lv) => `近身锥形持续灼烧 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  frost: { name: '冰霜圈', ic: '❄️', maxLv: 5, desc: (lv) => `身周环形减速 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  dagger: { name: '追踪飞刀', ic: '🗡️', maxLv: 5, desc: (lv) => `单体追踪 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  ice: { name: '冰锥箭', ic: '🧊', maxLv: 5, desc: (lv) => `穿透 3 个并减速 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  boom: { name: '回旋镖', ic: '🪃', maxLv: 5, desc: (lv) => `直线飞出后折返，去回各命中 1 次 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  orbit: { name: '环刃', ic: '💫', maxLv: 5, desc: (lv) => `身周 2 刃环绕 · 伤害 ×${lvDmg(lv).toFixed(2)}` },
  mine: { name: '感应地雷', ic: '💣', maxLv: 5, desc: (lv) => `落地待机，敌人靠近引爆 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  blood: { name: '血刃', ic: '🩸', maxLv: 5, desc: (lv) => `消耗 6% 生命，穿透直刺 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  turret: { name: '哨戒炮台', ic: '🔫', maxLv: 5, desc: (lv) => `落地自动索敌 8s · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
};

/* 任务 12 新增武器 6 把：仅补充缺失项，原 WEAPONS 不作修改。卡面文案数值仍由 lvDmg/lvCd 生成。 */
const WEAPONS2 = {
  blade: { name: '剑刃回旋', ic: '🗡️', maxLv: 5, desc: (lv) => `扇形剑气 ×${Math.min(6, 3 + lv - 1)} 把 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  crossbow: { name: '穿心弩', ic: '🏹', maxLv: 5, desc: (lv) => `连射 ${lv} 支 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  hammer: { name: '重力锤', ic: '🔨', maxLv: 5, desc: (lv) => `砸地半径 ${90 + 12 * (lv - 1)} · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  fang: { name: '毒牙刃', ic: '🐍', maxLv: 5, desc: (lv) => `身周毒环叠毒 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  beam: { name: '圣光射线', ic: '☀️', maxLv: 5, desc: (lv) => `锁线激光 · 每秒伤害 ×${(lvDmg(lv) * 0.9).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
  spike: { name: '寒冰尖刺', ic: '❄️', maxLv: 5, desc: (lv) => `随机尖刺 ${3 + (lv >= 3 ? 1 : 0) + (lv >= 5 ? 1 : 0)} 处并减速 · 伤害 ×${lvDmg(lv).toFixed(2)}${lv > 1 ? ' · 冷却 ×' + lvCd(lv).toFixed(2) : ''}` },
};

/* 技能：不进武器槽，最多 6 个、每个最高 3 级、自动施放（无手动按键）。第 3 关之后才进池。 */
const SKILL_SLOTS = 6;
const SKILLS = {
  storm:  { name: '磁暴', ic: '🧲', maxLv: 3, cd: 2.4, r: 260, mul: 0.5, desc: (lv) => `自身放电环，连锁 2 个目标，半径 ${SKILLS.storm.r}，伤害 ×${(SKILLS.storm.mul * Math.pow(1.35, lv - 1)).toFixed(2)}，冷却 ${SKILLS.storm.cd}s` },
  meteor: { name: '陨石', ic: '☄️', maxLv: 3, cd: 4.5, r: 150, mul: 2.2, desc: (lv) => `落点为怪最密处，半径 ${SKILLS.meteor.r}，伤害 ×${(SKILLS.meteor.mul * Math.pow(1.35, lv - 1)).toFixed(2)}，冷却 ${SKILLS.meteor.cd}s` },
  venom:  { name: '毒雾瓶', ic: '☠️', maxLv: 3, cd: 3.2, r: 90, mul: 0.18, desc: (lv) => `毒池持续 4s，半径 ${SKILLS.venom.r}，每跳 ×${(SKILLS.venom.mul * Math.pow(1.35, lv - 1)).toFixed(3)}，冷却 ${SKILLS.venom.cd}s` },
  freeze: { name: '冰封', ic: '🧊', maxLv: 3, cd: 20, dur: 1.2, desc: (lv) => `全屏冻结 ${(SKILLS.freeze.dur + 0.2 * (lv - 1)).toFixed(1)}s，Boss 只减速 50%，冷却 ${SKILLS.freeze.cd}s` },
  heal:   { name: '回春', ic: '💚', maxLv: 3, cd: 30, heal: 0.25, desc: (lv) => `立即回复 ${Math.round((SKILLS.heal.heal + 0.05 * (lv - 1)) * 100)}% 生命，5s 内再回 10%，冷却 ${SKILLS.heal.cd}s` },
  rage:   { name: '血怒', ic: '🔥', maxLv: 3, cd: 25, mul: 1.4, desc: (lv) => `8s 内伤害 ×${(SKILLS.rage.mul + 0.1 * (lv - 1)).toFixed(1)}、受到伤害 ×1.25，冷却 ${SKILLS.rage.cd}s` },
};

/* 任务 12 新增技能 12 个：另起一张表，原 SKILLS 数值不作修改。type 用于客户端配色与施放分组。 */
const SKILLS2 = {
  quake:  { name: '裂地突刺', ic: '🌋', maxLv: 3, cd: 9, type: 'off', desc: (lv) => `最近怪脚下连出 ${3 + (lv - 1)} 根地刺 · 冷却 ${SKILLS2.quake.cd}s` },
  fireball: { name: '爆裂火球', ic: '💥', maxLv: 3, cd: 7, r: 110, type: 'off', desc: (lv) => `抛向怪最密处爆炸，半径 ${SKILLS2.fireball.r + 15 * (lv - 1)} · 冷却 ${SKILLS2.fireball.cd}s` },
  blackhole: { name: '真空黑洞', ic: '🕳️', maxLv: 3, cd: 16, r: 150, type: 'offctrl', desc: (lv) => `怪最密处吸 2s 后爆炸，半径 ${SKILLS2.blackhole.r + 20 * (lv - 1)} · 冷却 ${SKILLS2.blackhole.cd}s` },
  judge:  { name: '裁决闪电', ic: '⚡', maxLv: 3, cd: 8, type: 'off', desc: (lv) => `自动劈全图血量最低的怪 · 冷却 ${SKILLS2.judge.cd}s` },
  slowmo: { name: '时间凝滞', ic: '🕰️', maxLv: 3, cd: 14, r: 170, type: 'ctrl', desc: (lv) => `圈内敌人移速 ×0.3，半径 ${SKILLS2.slowmo.r + 20 * (lv - 1)} · 冷却 ${SKILLS2.slowmo.cd}s` },
  shockwave: { name: '震荡波', ic: '💫', maxLv: 3, cd: 12, r: 220, type: 'ctrl', desc: (lv) => `外扩眩晕并击退，半径 ${SKILLS2.shockwave.r + 25 * (lv - 1)} · 冷却 ${SKILLS2.shockwave.cd}s` },
  web:    { name: '蛛网牢笼', ic: '🕸️', maxLv: 3, cd: 11, r: 90, type: 'ctrl', desc: (lv) => `怪脚下结网 ${1 + Math.floor(lv / 2)} 处，定身 ${(1.8 + 0.25 * (lv - 1)).toFixed(2)}s · 冷却 ${SKILLS2.web.cd}s` },
  clone:  { name: '镜像分身', ic: '👥', maxLv: 3, cd: 22, type: 'special', desc: (lv) => `分身复制 ${(0.4 + 0.1 * (lv - 1)) * 100}% 伤害，持续 ${(6 + (lv - 1)).toFixed(0)}s · 冷却 ${SKILLS2.clone.cd}s` },
  aegis:  { name: '圣盾庇护', ic: '🛡️', maxLv: 3, cd: 20, r: 400, type: 'def', desc: (lv) => `全队套盾吸收 ${(0.12 + 0.04 * (lv - 1)) * 100}% 最大生命，持续 5s · 冷却 ${SKILLS2.aegis.cd}s` },
  thorns: { name: '荆棘反伤', ic: '🌵', maxLv: 3, cd: 18, type: 'def', desc: (lv) => `${(0.25 + 0.1 * (lv - 1)) * 100}% 近战反伤，持续 6s · 冷却 ${SKILLS2.thorns.cd}s` },
  horn:   { name: '集结号角', ic: '📯', maxLv: 3, cd: 20, r: 400, type: 'team', desc: (lv) => `全队攻速 +${(0.20 + 0.06 * (lv - 1)) * 100}%、移速 +15%，持续 ${(6 + 0.5 * (lv - 1)).toFixed(1)}s · 冷却 ${SKILLS2.horn.cd}s` },
  beacon: { name: '复活信标', ic: '🕯️', maxLv: 3, cd: 999, r: 120, type: 'team', desc: (lv) => `最近阵亡队友位置插信标，${(3 - (lv - 1)).toFixed(0)}s 后原地复活（每局 1 次）` },
};

const lvDmg = (lv) => 1 + (lv - 1) * 0.25;
const lvCd = (lv) => Math.pow(0.9, lv - 1);
/* 攻速乘数：装备 gm.atk + 集结号角（horn）临时攻速 + 狂战士（h:berserk）血量越低越高（最多 +50%） */
const atkMul = (p) => 1 + ((p.gm && p.gm.atk) || 0) + (p.hornT > 0 ? (p.hornAtkMul || 0) : 0) + ((p.cards && p.cards['h:berserk']) ? Math.max(0, 1 - p.hp / p.maxHp) * 0.5 : 0);

function ownedWeapons(p) {
  let n = 0;
  for (const k in p.weapons) if (p.weapons[k] > 0) n++;
  return n;
}

/* 从带权池里抽一张（会把它从池里移除） */
function drawOne(pool) {
  let total = 0;
  for (const it of pool) total += it.w;
  let r = Math.random() * total;
  let idx = 0;
  for (; idx < pool.length - 1; idx++) { r -= pool[idx].w; if (r <= 0) break; }
  return pool.splice(idx, 1)[0];
}

/* 武器专精卡前置：s:blade 需 blade 已拥有，s:spell 需有 chain 或有任意技能 */
function masteryUnlocked(p, c) {
  const wid = c.id.slice(2);
  if (wid === 'spell') {
    return (p.weapons && (p.weapons.chain || 0) > 0) || Object.values(p.skills || {}).some(v => v > 0);
  }
  return (p.weapons && (p.weapons[wid] || 0) > 0);
}

/* 队伍里每多一个团队/辅助技能（aegis/horn/beacon/heal），进攻型新卡权重 +8%，封顶 +40% */
function teamSkillBonus(p) {
  if (typeof players === 'undefined') return 0;   /* 单元测试无 players 全局时按 0 计算 */
  let n = 0;
  for (const q of players.values()) {
    if (!q.inGame) continue;
    for (const sid of ['aegis', 'horn', 'beacon', 'heal']) if ((q.skills && q.skills[sid] || 0) > 0) n++;
  }
  return Math.min(0.4, n * 0.08);
}

/* 被动卡池：原 STAT_CARDS/HIGH_CARDS + 新增 STAT_CARDS2，按 type 分组。
   第 8 关后按类型混合：触发 60% / 通用 30% / 高阶 10%（权重体现相对比例）。 */
function statPoolOf(p) {
  const st = p.stage;
  const mix = st >= 8;
  const pool = [];
  const push = (c, type, w) => pool.push({ card: c, w, type });
  for (const c of STAT_CARDS) push(c, 'common', mix ? 0.3 : 1);
  for (const c of STAT_CARDS2) if (c.type === 'common') push(c, 'common', mix ? 0.3 : 1);
  if (st >= 5) for (const c of STAT_CARDS2) if (c.type === 'trigger') push(c, 'trigger', mix ? 0.6 : 1);
  for (const c of STAT_CARDS2) if (c.type === 'mastery' && masteryUnlocked(p, c)) push(c, 'mastery', 1);
  if (st >= 8) {
    for (const c of HIGH_CARDS) push(c, 'high', 0.1);
    for (const c of STAT_CARDS2) if (c.type === 'high') push(c, 'high', 0.1);
  }
  /* 代价类互斥：拿了 h:allin 后不再出 h:gambler / h:overload */
  if (p.cards && p.cards['h:allin']) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const id = pool[i].card.id;
      if (id === 'h:gambler' || id === 'h:overload') pool.splice(i, 1);
    }
  }
  return pool;
}

/* 三选一收尾：先补满 3 张，再处理「每关第一次且槽未满时强制给一张该组新卡」。
   pool 会被 drawOne 就地消耗；freshPool 为空表示本轮无新卡可给（槽位已满或该组无可抽卡）。
   opts.skipEvo：武器组替换时跳过进化卡（进化卡不应被新武器替换）。 */
function fillOffers(pool, first, freshPool, opts) {
  opts = opts || {};
  const out = [];
  while (out.length < 3 && pool.length) out.push(drawOne(pool));
  if (first && freshPool && freshPool.length && !out.some(c => c.fresh)) {
    const used = new Set(out.map(c => c.id));
    const avail = freshPool.filter(it => !used.has(it.card.id));
    if (avail.length) {
      for (let i = out.length - 1; i >= 0; i--) {
        const skip = out[i].fresh || (opts.skipEvo && out[i].evo);
        if (!skip) { out[i] = drawOne(avail); break; }
      }
    }
  }
  return out.map(it => it.card);
}

/* 上组：纯武器卡 3 张（被动卡已独立为第三组，不再混入） */
function rollWeaponOffers(p) {
  const owned = ownedWeapons(p);
  const first = p.pending === p.pendingTotal;   /* 每关第一次三选一 */
  const newW = (first ? 2.2 : 1.3) + teamSkillBonus(p);
  const upW = first ? 1.25 : 1.6;
  const wpool = [];
  const freshPool = [];
  for (const [id, def] of Object.entries(Object.assign({}, WEAPONS, WEAPONS2))) {
    const lv = p.weapons[id] || 0;
    if ((p.evolved || {})[id]) continue;   /* 已进化的武器不再进任何卡池 */
    let item = null;
    if (lv === 0) {
      if (owned < WEAPON_SLOTS) {
        item = { card: { id: 'w:' + id, name: def.name, desc: '新武器 · ' + def.desc(1), ic: def.ic, fresh: true }, w: newW };
        freshPool.push(item);
      }
    } else if (lv < def.maxLv) {
      item = { card: { id: 'w:' + id, name: def.name + ' Lv.' + (lv + 1), desc: def.desc(lv + 1), ic: def.ic, fresh: false }, w: upW };
    } else {
      /* Lv5 满级且本轮可进化：A/B 分支各出一张进化卡（同一武器仅可进化其中一支，进化后不再发放该卡） */
      if (EVOLVE[id]) wpool.push({ card: { id: 'e:' + id, name: '进化 · ' + EVOLVE[id].name, desc: EVOLVE[id].desc, ic: def.ic, evo: true }, w: 1.2 });
      if (EVOLVE_B[id]) wpool.push({ card: { id: 'e:' + id + ':b', name: '进化 · ' + EVOLVE_B[id].name, desc: EVOLVE_B[id].desc, ic: def.ic, evo: true, b: true }, w: 1.2 });
    }
    if (item) wpool.push(item);
  }
  /* 每关第一次 + 槽未满 + 该组无新卡 → 强制将一张替换为新武器（进化卡不替换） */
  return fillOffers(wpool, first, freshPool, { skipEvo: true });
}

/* 下组：纯技能卡 3 张。第 3 关前返回空数组。 */
function rollSkillOffers(p) {
  if (p.stage < 3) return [];
  const first = p.pending === p.pendingTotal;
  const newW = (first ? 2.2 : 1.3) + teamSkillBonus(p);
  const upW = first ? 1.25 : 1.6;
  const spool = [];
  const freshPool = [];
  const ownedCount = Object.keys(p.skills || {}).filter(k => (p.skills[k] || 0) > 0).length;
  const slotsFull = ownedCount >= SKILL_SLOTS;
  for (const [id, def] of Object.entries(Object.assign({}, SKILLS, SKILLS2))) {
    const lv = p.skills[id] || 0;
    let item = null;
    if (lv === 0) {
      /* 技能槽满 6 个后不再出现「新技能」卡，仅出现已有技能升级卡 */
      if (!slotsFull) {
        item = { card: { id: 's:' + id, name: def.name, desc: '新技能 · ' + def.desc(1), ic: def.ic, fresh: true }, w: newW };
        freshPool.push(item);
      }
    } else if (lv < def.maxLv) {
      item = { card: { id: 's:' + id, name: def.name + ' Lv.' + (lv + 1), desc: def.desc(lv + 1), ic: def.ic, fresh: false }, w: upW };
    }
    if (item) spool.push(item);
  }
  /* 每关第一次 + 槽未满 + 该组没有新卡 → 强制把一张换成新技能 */
  return fillOffers(spool, first, freshPool);
}

/* 被动组：3 张纯被动卡，与武器组/技能组并列为第三栏（卡池、权重、解锁关卡均由 statPoolOf 决定） */
function rollPassiveOffers(p) {
  const pool = statPoolOf(p);
  const out = [];
  while (out.length < 3 && pool.length) out.push(drawOne(pool).card);
  return out;
}

/* 统一入口：一次性生成三组卡（同时为卡面补充悬浮窗所需的类型/等级/下一级） */
function rollOffers(p) {
  const offers = { w: rollWeaponOffers(p), s: rollSkillOffers(p), p: rollPassiveOffers(p) };
  decorateOffers(p, offers);
  p.offerVer = (p.offerVer || 0) + 1;   /* 通知快照：卡面发生变化，下一帧整块发送一次 */
  return offers;
}

function decorateOffers(p, offers) {
  for (const c of [...(offers.w || []), ...(offers.s || [])]) {
    const id = String(c.id || '');
    if (id.startsWith('w:')) {
      const wid = id.slice(2), def = WEAPONS[wid] || WEAPONS2[wid];
      const cur = p.weapons[wid] || 0;
      c.ty = 'w'; c.qr = 'gold'; c.cur = cur; c.lv = cur + 1; c.max = def ? def.maxLv : 5;
      c.nx = (def && def.maxLv > cur + 1) ? def.desc(cur + 2) : '';
    } else if (id.startsWith('e:')) {
      const raw = id.slice(2);
      const wid = raw.endsWith(':b') ? raw.slice(0, -2) : raw;
      const def = WEAPONS[wid];
      c.ty = 'w'; c.qr = 'red'; c.lv = 5; c.max = def ? def.maxLv : 5; c.nx = '';
      if (raw.endsWith(':b')) c.b = 1;
    } else if (id.startsWith('s:')) {
      const sid = id.slice(2), def = SKILLS[sid] || SKILLS2[sid];
      const cur = p.skills[sid] || 0;
      c.ty = 's'; c.qr = 'purple'; c.cur = cur; c.lv = cur + 1; c.max = def ? def.maxLv : 5;
      c.nx = (def && def.maxLv > cur + 1) ? def.desc(cur + 2) : '';
    } else {
      c.ty = 'p'; c.qr = 'blue'; c.nx = '';
    }
  }
  /* 被动卡直接取自静态表，不得在原对象上写入层数——该表由所有房间共用。
     复制后再补充「已叠 N 层」，客户端卡面与悬浮窗均读取该 st。 */
  offers.p = (offers.p || []).map(raw => {
    const id = String(raw.id || '');
    const c = Object.assign({}, raw, { ty: 'p', qr: 'blue', nx: '' });
    /* 高阶卡的代价行（h: 开头），客户端用红字显示 */
    const def = STAT_CARDS2.find(x => x.id === id);
    if (def && def.cost) c.cost = def.cost;
    const got = (p.cards && p.cards[id]) || 0;
    c.st = got;
    if (got > 0) c.desc = String(c.desc || '') + '（已叠 ' + got + ' 层）';
    return c;
  });
}

function offersIds(offers) {
  const list = [...(offers.w || []), ...(offers.s || []), ...(offers.p || [])];
  return list.map(o => o.id);
}

function applyUpgrade(p, id) {
  if (id.startsWith('w:')) {
    const wid = id.slice(2);
    if (!WEAPONS[wid] && !WEAPONS2[wid]) return;
    p.weapons[wid] = (p.weapons[wid] || 0) + 1;
    const cdKey = 'cd' + wid[0].toUpperCase() + wid.slice(1);
    if (cdKey in p) p[cdKey] = 0.3;
    effects.push({ k: 'weapon', x: p.x, y: p.y, id: p.id, wid });
    return;
  }
  if (id.startsWith('e:')) {
    let wid = id.slice(2);
    let branch = 1;                 /* 1=A 分支，2=B 分支 */
    if (wid.endsWith(':b')) { wid = wid.slice(0, -2); branch = 2; }
    if (!WEAPONS[wid] || (p.weapons[wid] || 0) < 5) return;   /* 先校验后写入，防止伪造卡牌 */
    const evo = branch === 2 ? EVOLVE_B[wid] : EVOLVE[wid];
    if (!evo) return;
    if ((p.evolved[wid] || 0) > 0) return;   /* 同一武器仅能进化一次（A/B 二选一） */
    p.evolved[wid] = branch;
    const cdKey = 'cd' + wid[0].toUpperCase() + wid.slice(1);
    if (cdKey in p) p[cdKey] = 0.3;
    effects.push({ k: 'evolve', x: p.x, y: p.y, id: p.id, wid, b: branch === 2 ? 1 : 0 });
    return;
  }
  if (id.startsWith('s:')) {
    const sid = id.slice(2);
    if (SKILLS[sid] || SKILLS2[sid]) {
      const def = SKILLS[sid] || SKILLS2[sid];
      const lv = p.skills[sid] || 0;
      if (lv >= def.maxLv) return;   /* 满级视为无效，防伪造 */
      p.skills[sid] = lv + 1;
      p.skCd[sid] = 0;                        /* 学到/升级立刻可用 */
      effects.push({ k: 'skill', x: p.x, y: p.y, id: p.id, sid });
      return;
    }
    /* 否则为武器专精卡（s:blade 等），交由下方 switch 处理 */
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
    /* 任务 12 通用卡 */
    case 'u:armor': p.dmgTakenMul = (p.dmgTakenMul || 1) * 0.92; break;
    case 'u:leech': break;   /* 效果在 killMonster 里读 p.cards */
    case 'u:cdr': p.cdMul = (p.cdMul || 1) * 0.92; break;
    case 'u:greed': p.gm = p.gm || {}; p.gm.core = (p.gm.core || 0) + 0.10; break;
    /* 武器专精卡（效果在对应武器/技能处读 p.cards，这里只登记） */
    case 's:blade':
    case 's:crossbow':
    case 's:hammer':
    case 's:shield':
    case 's:spell':
      break;
    /* 高阶卡 */
    case 'h:allin': {
      p.gm = p.gm || {}; p.gm.dmg = (p.gm.dmg || 0) + 0.40;
      p.maxHp = Math.max(1, Math.round(p.maxHp * 0.75));
      p.hp = Math.max(1, Math.round(p.hp * 0.75));
      break;
    }
    case 'h:berserk': break;   /* 每帧在 atkMul 里按血量算 */
    case 'h:gambler': break;   /* 在 rollDmg 里读 p.cards */
    case 'h:overload': break;  /* 在 castSkill 里读 p.cards */
    case 'h:lastword': break;  /* 在 hurtPlayer 死亡时读 p.cards */
    /* 触发卡：效果在对应触发点读 p.cards，这里只登记 */
    case 't:chain':
    case 't:melt':
    case 't:bloom':
    case 't:aftershock':
    case 't:guardian':
    case 't:wind':
      break;
    default: return;   /* 未知卡 id 一律无效 */
  }
  /* 登记已拥有的被动卡（用于互斥、触发点判定），技能/武器/进化卡不登记 */
  p.cards = p.cards || {};
  p.cards[id] = (p.cards[id] || 0) + 1;   /* 记录层数：叠加至第几层即写入对应值 */
}

function avgStage() {
  let s = 0, n = 0;
  for (const p of players.values()) { if (p.inGame) { s += p.stage; n++; } }
  return n ? s / n : 1;
}

/* 场上存活怪物上限：按关卡决定，不按服务器运行时长 */
function monsterTarget() {
  const active = [...players.values()].filter(p => p.inGame).length;
  const bossFight = monsters.some(m => !m.dead && m.kind === 'boss');
  if (bossFight) return Math.min(24, 6 + active * 3);
  const eliteCount = monsters.filter(m => !m.dead && m.kind === 'elite').length;
  return Math.min(62, 8 + active * 4 + Math.round((avgStage() - 1) * 7) + eliteCount);
}

/* 每关固定出怪额度：额度用尽后不再补充，清空后等待结算 */
function ensureWave(st) {
  if (waveStage === st) return;
  waveStage = st;
  waveLeft = stageIsBoss(st) ? 0 : stageNeedFor(st);
  monsters = []; mbullets = [];
  rollElites(st);
  genHazards(st);
}

function spawnMonster() {
  const alive = [...players.values()].filter(p => p.alive && p.inGame);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const r = rnd(520, 640);
  const st = avgStage();
  const mp = mapIdxOf(st);
  const roll = Math.random();
  /* 远程怪物（酸液兵）此前刷新过多，已降低概率并限制同屏数量 */
  const spitChance = st >= 2 ? Math.min(0.16, 0.03 + st * 0.012) : 0;
  const bruteChance = Math.min(0.3, 0.02 + st * 0.03);
  let kind = roll < spitChance ? 'spitter' : roll < spitChance + bruteChance ? 'brute' : 'grunt';
  /* 专属怪：第 2/3/4 张图各 0.2 概率，第 1 张图 0 */
  if (mp >= 2 && mp <= 4 && Math.random() < 0.2) kind = mp === 2 ? 'rime' : mp === 3 ? 'bomber' : 'phase';
  /* 第 5 张图（余烬天穹）专属怪：焚灵 20%、灰烬哨兵 12%，其余沿用旧权重 */
  if (mp === 5) {
    const r5 = Math.random();
    if (r5 < 0.20) kind = 'emberling';
    else if (r5 < 0.32) kind = 'sentinel';
  }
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
  else if (kind === 'emberling') { base = 40; spd = 105 * spdMul; rad = 15; }
  else if (kind === 'sentinel') { base = 60; spd = 55 * spdMul; rad = 22; }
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
  /* 复利由 1.14 降至 1.10：玩家攻击为 +5/+10 的线性成长，1.14 在三十余关后难以继续提升 */
  m.hp = Math.max(1, Math.round(base * Math.pow(1.10, st - 1) * (mode === 'horde' ? 0.85 : 1) * hpMul * challengeHpMul()));
  m.maxHp = m.hp;
  monsters.push(m);
}

/* ================= 精英 ================= */
const ELITE_NAME = { haste: '疾行精英', ward: '铁壁精英', split: '分裂精英' };
const AURA_R = { haste: 260, ward: 220, split: 180 };   /* split 半径仅作视觉指示，无判定 */

function rollElites(st) {
  eliteQueue = [];
  if (st < 6 || stageIsBoss(st)) return;
  const aliveCount = [...players.values()].filter(p => p.alive && p.inGame).length;
  const multi = aliveCount >= 2;
  let chance = Math.min(0.5, 0.14 + (st - 6) * 0.04);
  if (multi) chance = Math.min(0.7, chance * 1.6);
  if (curChallenges.includes('elite')) chance *= 2;   /* 精英狂潮：出现概率 ×2 */
  if (Math.random() >= chance) return;
  const count = multi ? Math.min(2, aliveCount) : 1;
  for (let i = 0; i < count; i++) {
    const aura = ['haste', 'ward', 'split'][Math.floor(Math.random() * 3)];
    eliteQueue.push({ aura, t: i === 0 ? 0.3 : rnd(3, 6) });
  }
}

function spawnElite(aura) {
  const alive = [...players.values()].filter(p => p.alive && p.inGame);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const rr = rnd(520, 640);
  const st = avgStage();
  const spdMul = Math.min(1.3, 1 + (st - 1) * 0.01);
  const m = {
    id: seq++, kind: 'elite', aura, name: ELITE_NAME[aura],
    x: c.x + Math.cos(ang) * rr, y: c.y + Math.sin(ang) * rr,
    spd: rnd(52, 64) * spdMul * 0.9, r: 26,
    cd: 0, dead: false, flash: 0, slowT: 0,
    shootCd: rnd(1.2, 2.6), fuse: 0, blinkT: 4,
  };
  /* 复用现有复利公式（不得另写） */
  m.hp = Math.max(1, Math.round(110 * Math.pow(1.10, st - 1) * (mode === 'horde' ? 0.85 : 1) * challengeHpMul()));
  m.maxHp = m.hp;
  monsters.push(m);
}

/* 分裂光环：死亡时在原地生成 2 只 grunt，免费提供经验，不计入 stageKills */
function spawnSplitGrunts(m) {
  const st = avgStage();
  for (let i = 0; i < 2; i++) {
    const ang = Math.random() * Math.PI * 2, rr = rnd(10, 40);
    const g = {
      id: seq++, kind: 'grunt',
      x: m.x + Math.cos(ang) * rr, y: m.y + Math.sin(ang) * rr,
      hp: Math.round(32 * Math.pow(1.10, st - 1) * 0.4),
      spd: rnd(72, 92), r: 17, cd: 0, dead: false, flash: 0, slowT: 0,
      nokill: true,
    };
    g.maxHp = g.hp;
    monsters.push(g);
  }
}

/* 疾行光环：圈内非精英怪移速 ×1.3（移动时实时计算，不修改 m.spd 本体） */
function hasteMulAt(x, y) {
  for (const e of monsters) {
    if (e.dead || e.kind !== 'elite' || e.aura !== 'haste') continue;
    if (d2({ x, y }, e) < AURA_R.haste * AURA_R.haste) return 1.3;
  }
  return 1;
}

/* ================= 场地环境 ================= */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function genHazards(st) {
  hazards = [];
  riftT = 12;
  const mp = mapIdxOf(st);
  const rnd32 = mulberry32(st * 104729 + mp * 1543);
  riftRand = mulberry32(st * 7919 + 131);
  const place = (count, type, r) => {
    for (let i = 0; i < count; i++) {
      const ang = rnd32() * Math.PI * 2;
      const dist = 240 + rnd32() * 760;
      hazards.push({ t: type, x: Math.round(Math.cos(ang) * dist), y: Math.round(Math.sin(ang) * dist), r });
    }
  };
  if (mp === 1) place(3, 'rubble', 160);
  else if (mp === 2) place(3, 'ice', 180);
  else if (mp === 3) place(2, 'lava', 140);
  else if (mp === 5) place(2, 'ash', 170);
  /* mp === 4 的 rift 由计时器生成 */
}

/* 移速系数：rubble ×0.92、ice ×1.15，两者不叠加，冰面优先；ash 落灰区 ×0.95（乘算） */
function hazardSpeedMul(x, y) {
  let mul = 1;
  for (const h of hazards) if (h.t === 'rubble' && d2({ x, y }, h) < h.r * h.r) mul = 0.92;
  for (const h of hazards) if (h.t === 'ice' && d2({ x, y }, h) < h.r * h.r) mul = 1.15;
  for (const h of hazards) if (h.t === 'ash' && d2({ x, y }, h) < h.r * h.r) mul *= 0.95;
  return mul;
}

/* 受伤系数：ice 圈内 ×1.10 */
function hazardDamageMul(x, y) {
  for (const h of hazards) if (h.t === 'ice' && d2({ x, y }, h) < h.r * h.r) return 1.10;
  return 1;
}

/* ================= Boss ================= */
const BOSS_NAMES = ['铁皮暴君', '连环重炮', '钢筋屠夫', '血色公爵', '钢齿巨兽', '灰烬使徒'];
const BOSS_HP_MUL = Math.max(0.05, Number(process.env.BOSS_HP_MUL) || 1);

function spawnBoss(stage) {
  const alive = [...players.values()].filter(p => p.alive && p.inGame);
  const c = alive.length ? alive[Math.floor(Math.random() * alive.length)] : { x: 0, y: 0 };
  const ang = Math.random() * Math.PI * 2;
  const hp = Math.round((700 + stage * 180) * BOSS_HP_MUL);
  const bossIdx = Math.round(stage / bossEvery);
  const tier = bossIdx >= 5 ? 3 : bossIdx >= 3 ? 2 : 1;
  /* 第 5 张图（余烬天穹）专属 Boss「灰烬使徒」；其余地图沿用旧名池（前 5 个）循环，名称不作修改 */
  const isAsh = mapIdxOf(stage) === 5;
  const m = {
    id: seq++, kind: 'boss',
    x: c.x + Math.cos(ang) * 600, y: c.y + Math.sin(ang) * 600,
    hp, maxHp: hp, r: 46, spd: 66,
    name: isAsh ? BOSS_NAMES[5] : BOSS_NAMES[(stage / bossEvery - 1) % 5],
    bossKind: isAsh ? 'ash' : null,
    stage, tier, cd: 0, dead: false, flash: 0, slowT: 0,
    dashT: 0, dashHit: false, dvx: 0, dvy: 0,
    cdDash: 4, cdShot: 3, cdSummon: 6, cdWave2: 0,
    cdFire: 2.5, ashSplit: false,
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

function fireBossWave(m, base, n, offset) {
  for (let i = 0; i < n; i++) {
    const a = base + offset + (i - (n - 1) / 2) * 0.22;
    mbullets.push({ id: seq++, x: m.x, y: m.y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 3.2, dmg: stageDmg(10, m.stage) });
  }
}

/* 查找最近的「存活、在局内、未暂停」玩家；返回 [玩家, 距离平方]（Boss 追击/小怪追击/经验球共用） */
function nearestTarget(m) {
  let best = null, bs = Infinity;
  for (const p of players.values()) {
    if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
    const dd = d2(m, p);
    if (dd < bs) { bs = dd; best = p; }
  }
  return [best, bs];
}

function bossTick(m) {
  /* 灰烬分身：12s 后自行消散（不分裂、不给 Boss 击杀、不召唤） */
  if (m.ashCloneT !== undefined) {
    m.ashCloneT -= DT;
    if (m.ashCloneT <= 0) { m.dead = true; return; }
  }
  const [best, bs] = nearestTarget(m);
  const enraged = m.hp < m.maxHp * (m.tier >= 2 ? 0.6 : 0.5);
  const rate = enraged ? 0.62 : 1;
  if (m.slowT > 0) m.slowT -= DT;
  const slowMul = m.slowT > 0 ? 0.55 : 1;
  const frozenMul = freezeT > 0 ? 0.5 : 1;   /* 冰封对 Boss 只减速 50% */

  if (m.dashT > 0) {
    m.dashT -= DT;
    m.x += m.dvx * DT * frozenMul; m.y += m.dvy * DT * frozenMul;
    if (best && d2(m, best) < (m.r + 24) * (m.r + 24)) {
      if (!m.dashHit) { m.dashHit = true; hurtPlayer(best, stageDmg(18, best.stage), m); }
    }
    if (m.dashT <= 0 && m.tier >= 3) {
      /* 三阶：冲刺结束落地冲击波，原地范围爆炸并击退 */
      effects.push({ k: 'slam', x: m.x, y: m.y, r: 150 });
      for (const p of players.values()) {
        if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
        if (d2(m, p) < 150 * 150) {
          hurtPlayer(p, stageDmg(16, m.stage));
          const dx = p.x - m.x, dy = p.y - m.y;
          const dd = Math.hypot(dx, dy) || 1;
          p.x += (dx / dd) * 60; p.y += (dy / dd) * 60;
        }
      }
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
      const spd = m.spd * (enraged ? 1.25 : 1) * slowMul * frozenMul;
      m.x += ((best.x - m.x) / d) * spd * DT;
      m.y += ((best.y - m.y) / d) * spd * DT;
    }
  }

  m.cdShot -= DT;
  if (m.cdShot <= 0 && best) {
    m.cdShot = 3.4 * rate;
    const base = Math.atan2(best.y - m.y, best.x - m.x);
    const n = enraged ? 7 : 5;
    const perWave = m.tier >= 2 ? n - 1 : n;   /* 二阶起：双波，每波 n-1 发 */
    fireBossWave(m, base, perWave, 0);
    if (m.tier >= 2) m.cdWave2 = 0.45;
    effects.push({ k: 'shoot', x: m.x, y: m.y });
  }
  if (m.cdWave2 > 0) {
    m.cdWave2 -= DT;
    if (m.cdWave2 <= 0 && best) {
      const base = Math.atan2(best.y - m.y, best.x - m.x);
      const n = enraged ? 7 : 5;
      fireBossWave(m, base + 0.11, n - 1, 0);
    }
  }

  m.cdSummon -= DT;
  if (m.cdSummon <= 0) {
    m.cdSummon = (m.tier >= 2 ? 8.5 : 11) * rate;
    if (monsters.length < monsterTarget()) {
      for (let i = 0; i < 3; i++) spawnGruntAround(m);
    }
  }

  /* 灰烬使徒专属：环形火雨（落点预警）+ 灰烬分身（半血召唤 2 个，12s，分身不分裂）。
     只在 bossKind 分支中添加，不另写 Boss 主循环 */
  if (m.bossKind === 'ash') {
    m.cdFire -= DT;
    if (m.cdFire <= 0 && best) {
      m.cdFire = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = 120 + Math.random() * 260;
        const tx = best.x + Math.cos(a) * dist;
        const ty = best.y + Math.sin(a) * dist;
        const mnId = seq++;
        minions.push({ id: mnId, kind: 'ashfall', x: tx, y: ty, r: 70, life: 0.9, dmg: 9, stage: m.stage, dead: false });
        effects.push({ k: 'meteorwarn', x: tx, y: ty, r: 70, id: mnId });
      }
    }
    if (!m.ashSplit && m.hp < m.maxHp * 0.5) {
      m.ashSplit = true;
      const hp30 = Math.max(1, Math.round(m.maxHp * 0.3));
      for (let i = 0; i < 2; i++) {
        const ang = Math.random() * Math.PI * 2, rr = rnd(140, 260);
        const cx = m.x + Math.cos(ang) * rr, cy = m.y + Math.sin(ang) * rr;
        monsters.push({
          id: seq++, kind: 'boss', bossKind: 'ashclone', name: '灰烬分身',
          x: cx, y: cy, hp: hp30, maxHp: hp30, r: 38, spd: 60,
          stage: m.stage, tier: 1, cd: 0, dead: false, flash: 0, slowT: 0,
          dashT: 0, dashHit: false, dvx: 0, dvy: 0,
          cdDash: 5, cdShot: 4, cdSummon: 999, cdWave2: 0,
          ashCloneT: 12,
        });
        effects.push({ k: 'bossborn', x: cx, y: cy, name: '灰烬分身' });
      }
    }
  }

  if (best && bs < (m.r + 30) * (m.r + 30)) {
    m.cd -= DT;
    if (m.cd <= 0) { m.cd = 1.6; hurtPlayer(best, stageDmg(14, best.stage), m); }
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

function hurtPlayer(p, dmg, source) {
  /* 无敌窗口（拉人复活后 3s）内不受伤 */
  if (p.invT > 0) return;
  /* 血怒副作用：生效期间受到的伤害 ×1.25 */
  if (p.rageEnd && p.rageEnd > 0) dmg = Math.round(dmg * 1.25);
  /* 冰面：圈内受到伤害 ×1.10 */
  dmg = Math.round(dmg * hazardDamageMul(p.x, p.y));
  /* 坚壁（u:armor）：受到伤害 −8% */
  dmg = Math.round(dmg * (p.dmgTakenMul || 1));
  /* 疾风步（t:wind）：受伤即失效，重新计时 */
  if (dmg > 0) p.windT = 0;
  /* 圣盾庇护（aegis）：先扣护盾再扣血 */
  if (p.shieldT > 0 && p.shieldHp > 0) {
    const absorb = Math.min(p.shieldHp, dmg);
    p.shieldHp -= absorb;
    dmg -= absorb;
    if (p.shieldHp <= 0) p.shieldT = 0;
  }
  p.hp -= dmg;
  p.flash = 1;
  effects.push({ k: 'hurt', x: p.x, y: p.y, id: p.id });
  /* 荆棘反伤（thorns）：近战接触伤害反弹给来源 */
  if (p.thornsT > 0 && source && dmg > 0) damageMonster(source, p, Math.max(1, Math.round(dmg * (p.thornsMul || 0.25))), false);
  /* 护主（t:guardian）：生命掉到 30% 以下立刻给 3s 护盾（60s 冷却，约 1200 tick） */
  if (p.cards && p.cards['t:guardian'] && p.hp > 0 && p.hp < p.maxHp * 0.3 && (!p._guardCd || tickN - p._guardCd >= 1200)) {
    p._guardCd = tickN;
    p.shieldHp = Math.round(p.maxHp * 0.2);
    p.shieldT = 3;
  }
  /* 拉人者受伤：被打断，正在拉的倒地者进度归零 */
  for (const q of players.values()) {
    if (!q.alive && q.revBy === p.id) { q.revProg = 0; q.revBy = null; }
  }
  if (p.hp <= 0) {
    p.hp = 0; p.alive = false;
    p.downs = (p.downs || 0) + 1;
    p.revProg = 0; p.revBy = null;
    effects.push({ k: 'dead', x: p.x, y: p.y, id: p.id });
    /* 同归于尽（h:lastword）：死亡时对 r200 造成 4×攻击力（同一局只触发一次） */
    if (p.cards && p.cards['h:lastword'] && !p._lastwordDone) {
      p._lastwordDone = true;
      const boom = Math.max(1, Math.round(p.dmg * 4));
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(p, m) < 200 * 200) damageMonster(m, p, boom, false);
      }
      effects.push({ k: 'boom', x: p.x, y: p.y, big: true });
    }
    /* 一命模式：倒地即出局；标准/狂潮：倒地进观战等队友清关复活 */
    if (phase === 'playing' && p.inGame) checkRunOver();
  } else if ((p.gm && p.gm.healOnHit) > 0) {
    /* 装备加成（bone 4 件）：受击回血 2%/次，0.5s 冷却（10 tick ≈ 0.5s），不得每帧回复 */
    if (!p._healTick || tickN - p._healTick >= 10) {
      p._healTick = tickN;
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * p.gm.healOnHit));
    }
  }
}

/* ================= 伤害与击杀 ================= */
function rollDmg(p, mul) {
  /* 赌徒（h:gambler）：暴击率 +20% */
  const gamblerCrit = (p.cards && p.cards['h:gambler']) ? 0.2 : 0;
  const crit = Math.random() < p.crit + gamblerCrit;
  /* 暴击溢出补偿：暴击率仍封顶 100%，超过部分按 1 点溢出 = 攻击力 +0.25%（乘法加成，永久生效） */
  const over = Math.max(0, p.crit - 1);
  const overMul = 1 + over * 0.25;
  /* 血怒：生效期间伤害 ×1.4，每级 +0.1 */
  const rageMul = (p.rageEnd && p.rageEnd > 0) ? (1.4 + 0.1 * ((p.skills && p.skills.rage ? p.skills.rage : 1) - 1)) : 1;
  /* 装备加成：套装/单件的伤害乘算 */
  const gearMul = 1 + ((p.gm && p.gm.dmg) || 0);
  /* 镜像分身（clone）：分身复制伤害，持续期间额外 ×(1+cloneMul) */
  const cloneMul = (p.cloneT && p.cloneT > 0) ? (1 + (p.cloneMul || 0)) : 1;
  /* 赌徒（h:gambler）：非暴击伤害 −15% */
  const gamblerMul = (!crit && p.cards && p.cards['h:gambler']) ? 0.85 : 1;
  return { dmg: Math.max(1, Math.round(p.dmg * mul * (crit ? p.critMul : 1) * rnd(0.9, 1.1) * overMul * rageMul * gearMul * cloneMul * gamblerMul)), crit };
}

function killMonster(m, p) {
  m.dead = true;
  if (m.kind === 'boss') {
    /* 灰烬分身：普通死亡，不计入 Boss 击杀、不清关、不触发真 Boss 结算 */
    if (m.bossKind === 'ashclone') {
      p.kills++;
      effects.push({ k: 'boom', x: m.x, y: m.y, big: true, orange: true });
      for (let i = 0; i < 4; i++) orbs.push({ x: m.x + rnd(-30, 30), y: m.y + rnd(-30, 30), v: 3, id: seq++ });
      return;
    }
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
  /* 嗜血（u:leech 卡 1% + 装备 leech 词条叠加）：击杀回血 */
  const leech = ((p.cards && p.cards['u:leech']) ? 0.01 : 0) + ((p.gm && p.gm.leech) || 0);
  if (leech > 0) p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * leech));
  const n = m.kind === 'brute' ? 4 : m.kind === 'spitter' ? 3 : 2;
  for (let i = 0; i < n; i++) orbs.push({ x: m.x + rnd(-14, 14), y: m.y + rnd(-14, 14), v: 2, id: seq++ });
  /* 精英：击杀者记一次「清关兑现」的强化次数；分裂光环在原地生成 2 只 grunt。
     此处不调用 grantPending——否则会将 p.up 置真，导致客户端在战斗中途弹出选牌面板（清点误报） */
  if (m.kind === 'elite') {
    p.eliteUps = (p.eliteUps || 0) + 1;
    effects.push({ k: 'elite', x: m.x, y: m.y, aura: m.aura });
    if (m.aura === 'split') spawnSplitGrunts(m);
    /* 死亡绽放（t:bloom）：精英死亡原地毒爆 r120（每秒 0.2，持续 3s，复用毒池每 0.5s 一跳） */
    if (p.cards && p.cards['t:bloom']) {
      puddles.push({ id: seq++, kind: 'bloom', x: m.x, y: m.y, r: 120, life: 3, tick: 0, owner: p.id, mul: 0.2 * 0.5, dead: false });
      effects.push({ k: 'venom', x: m.x, y: m.y, r: 120 });
    }
  }
  /* 焚灵：死亡时在原地留下 1 个半径 90、持续 3s 的小火圈（敌对地面圈，仅伤害玩家，不伤害怪物） */
  if (m.kind === 'emberling') {
    puddles.push({ id: seq++, kind: 'minefire', x: m.x, y: m.y, r: 90, life: 3, tick: 0, hostile: true, dmg: 2, stage: m.stage || avgStage(), dead: false });
    effects.push({ k: 'minefire', x: m.x, y: m.y, r: 90, life: 3 });
  }
  /* 进度仅记录在房主身上：其他玩家继承其关卡与计数，任意玩家击杀均计入同一份进度 */
  const host = hostPlayer();
  if (host && !stageIsBoss(host.stage)) {
    if (!m.nokill && host.stageKills < host.stageNeed) host.stageKills++;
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
  /* 铁壁光环：圈内所有怪（含精英自身）受到伤害 ×0.6，统一在此乘算，不得在各武器分支中修改 */
  for (const e of monsters) {
    if (e.dead || e.kind !== 'elite' || e.aura !== 'ward') continue;
    if (d2(m, e) < AURA_R.ward * AURA_R.ward) { dmg = Math.max(1, Math.round(dmg * 0.6)); break; }
  }
  /* 装备加成（frost 4 件）：被减速的怪受伤 +10% */
  if (m.slowT > 0 && p && p.gm && p.gm.frostDmg) dmg = Math.round(dmg * (1 + p.gm.frostDmg));
  /* 狩猎标记（dagger B 分支）：被标记目标受到的所有伤害 ×1.2 */
  if (m.markT > 0) dmg = Math.round(dmg * (m.markMul || 1.2));
  /* 连锁反应（t:chain）：暴击命中对周围 r90 电一下（0.35×本次伤害，0.2s 最多 1 次） */
  if (crit && p && p.cards && p.cards['t:chain'] && (!p._chainTick || tickN - p._chainTick >= 4)) {
    p._chainTick = tickN;
    const zap = Math.max(1, Math.round(dmg * 0.35));
    for (const e of monsters) {
      if (e.dead || e === m) continue;
      if (d2(m, e) < 90 * 90) damageMonster(e, p, zap, false);
    }
  }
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
  iceCd: 1.8, iceSpeed: 820, iceRange: 560, iceMul: 0.9, icePierce: 3, iceSlow: 0.35, iceSlowT: 2,
  boomCd: 1.9, boomSpeed: 700, boomRange: 480, boomMul: 0.75, boomRet: 1120,
  orbitR: 130, orbitSpin: 2.2, orbitHitCd: 0.35, orbitMul: 0.25,
  mineCd: 2.8, mineMax: 3, mineTrig: 46, mineR: 110, mineMul: 1.4, mineLife: 12,
  bloodCd: 2.6, bloodCost: 0.06, bloodMul: 3.0, bloodPierce: 4, bloodSpeed: 900, bloodRange: 620,
  turretCd: 9, turretLife: 8, turretRate: 0.8, turretMul: 0.5, turretRange: 520,
};

/* 任务 12 新增武器 6 把的数值：另起一张表，原 WEAPON 数值不作修改。 */
const WEAPON2 = {
  bladeCd: 2.0, bladeMul: 0.5, bladeArc: 0.5, bladeRange: 300, bladeSpeed: 620, bladeLife: 620, bladeN: 3, bladeCap: 6,
  crossbowCd: 1.2, crossbowMul: 0.45, crossbowSpeed: 1000, crossbowRange: 620, crossbowDelay: 0.06, crossbowSpread: 0.05,
  hammerCd: 3.0, hammerMul: 1.6, hammerDelay: 0.35, hammerR: 90, hammerRStep: 12, hammerKb: 70, hammerKbStep: 6,
  fangCd: 1.0, fangMul: 0.35, fangR: 120, fangRStep: 6, fangPoison: 0.15, fangPoisonT: 2, fangCapBase: 2,
  beamCd: 3.2, beamMul: 0.9, beamDur: 1.2, beamDurStep: 0.15, beamW: 22, beamWStep: 4, beamRange: 620,
  spikeCd: 1.6, spikeMul: 0.6, spikeR: 60, spikeSpread: 260, spikeSlow: 0.35, spikeSlowT: 2, spikeFreeze: 0.6, spikeFreezeRate: 0.04,
};

/* 原有六把武器的 Lv5 进化线：只读，不得修改 WEAPON 表原数值。desc 按任务单原文照录。 */
const EVOLVE = {
  shield: { name: '双子回旋盾', desc: '正反双发，单发射程 ×0.8，冷却 ×1.1', maxDistMul: 0.8, cdMul: 1.1 },
  chain: { name: '五重雷链', desc: '连锁目标 3→5，单跳伤害 ×0.75', chainN: 5, chainMul: 0.75 },
  burst: { name: '霰弹齐射', desc: '一次 5 发扇形散布 ±0.22rad，单发伤害 ×0.8', burstN: 5, spread: 0.22, burstMul: 0.8, rangeMul: 0.9 },
  flame: { name: '火龙卷', desc: '改为 360° 环烧，半径 ×0.85，持续 1.2s', rangeMul: 0.85 },
  frost: { name: '永冻领域', desc: '范围 ×1.35，减速至 0.45，冷却 ×1.15', rangeMul: 1.35, slow: 0.45, cdMul: 1.15 },
  dagger: { name: '三向飞刀', desc: '同时锁定 3 个目标，单体伤害不变', count: 3 },
  /* 任务 10：任务 8 中六把武器的 A 分支进化线（原六条记录不作任何字段修改） */
  ice: { name: '裂霜棱镜', desc: '穿透 3→5，穿到第 3 个目标时原地炸开（半径 90、伤害 ×0.6、同样减速 2s）', pierce: 5, shatterAt: 3, shatterR: 90, shatterMul: 0.6 },
  boom: { name: '三叉回旋', desc: '一次 3 枚，±0.25rad 扇形，单发伤害 ×0.7，射程 ×0.9', count: 3, spread: 0.25, dmgMul: 0.7, rangeMul: 0.9 },
  orbit: { name: '四重星环', desc: '刃数 2→4，半径 ×1.15，单刃伤害 ×0.85，命中间隔 0.35s→0.25s', count: 4, rMul: 1.15, dmgMul: 0.85, hitCd: 0.25 },
  mine: { name: '连锁爆破', desc: '同屏上限 3→5，爆炸半径 110→150、伤害 ×0.85，炸完留 2s 火圈（半径 90、每秒 ×0.35）', max: 5, r: 150, dmgMul: 0.85, fireR: 90, fireT: 2, fireMul: 0.35 },
  blood: { name: '噬血之刃', desc: '抽血 6%→3%，穿透 4→6，每次命中回复 1% 最大生命（单次投掷最多回 6%）', cost: 0.03, pierce: 6, healPct: 0.01, healCap: 6 },
  turret: { name: '双生炮台', desc: '一次放 2 座（第二座在朝向对角 60px 外），上限 2，射速 0.8→0.7，单发伤害 ×0.8', count: 2, offset: 60, cap: 2, rate: 0.7, dmgMul: 0.8 },
};

/* 任务 12 新增 B 分支进化：与 A 分支（EVOLVE）并存，同一武器仅可进化其中一支。 */
const EVOLVE_B = {
  shield: { name: '噬魂盾', desc: '命中回 1.5% 最大生命（单次投掷最多 3 次），命中偷移速 6%（持续 4s，最多 2 层）', healMul: 0.015, healCap: 3, stealSpd: 0.06, stealT: 4, stealCap: 2 },
  chain: { name: '超载核心', desc: '最后一跳伤害 ×2.5 并原地小爆（半径 90、mul 0.8）', lastMul: 2.5, boomR: 90, boomMul: 0.8 },
  burst: { name: '破甲连射', desc: '单发穿透 +2，暴击率 +15%（只对这发子弹生效）', pierceAdd: 2, critAdd: 0.15 },
  flame: { name: '灰烬领域', desc: '火锥命中处留 5s 燃烧区（半径 70、每秒 0.3 mul），同点最多 2 个', zoneR: 70, zoneMul: 0.3, zoneT: 5, zoneMax: 2 },
  frost: { name: '永冬之环', desc: '冰霜圈改为自身常驻环（半径 ×1.25，不跟射程），减速 0.5', rangeMul: 1.25, slow: 0.5 },
  dagger: { name: '狩猎标记', desc: '飞刀命中标记目标 6s，该目标受到的所有伤害 ×1.2（刷新计时）', markT: 6, markMul: 1.2 },
};

function tickProjectiles() {
  for (const pr of projectiles) {
    if (pr.dead) continue;
    const owner = players.get(pr.owner);
    if (!owner || !owner.alive || !owner.inGame) { pr.dead = true; continue; }
    if (pr.delay > 0) { pr.delay -= DT; continue; }   /* 连射类：延迟发射 */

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
            /* 盾系专精（s:shield）：回旋盾去回各附带 15% 吸血（按该次伤害） */
            if (owner.cards && owner.cards['s:shield']) {
              owner.hp = Math.min(owner.maxHp, owner.hp + Math.round(pr.dmg * 0.15));
            }
            /* 噬魂盾（shield B 分支）：命中回血 + 偷移速 */
            if (owner.evolved && owner.evolved.shield === 2) {
              if ((pr.healN || 0) < EVOLVE_B.shield.healCap) {
                pr.healN = (pr.healN || 0) + 1;
                owner.hp = Math.min(owner.maxHp, owner.hp + Math.round(owner.maxHp * EVOLVE_B.shield.healMul));
              }
              owner.stealSpd = Math.min(EVOLVE_B.shield.stealCap, (owner.stealSpd || 0) + 1);
              owner.stealSpdT = EVOLVE_B.shield.stealT;
            }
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
          /* 狩猎标记（dagger B 分支）：命中标记目标 6s，受伤 ×1.2（刷新计时） */
          if (owner.evolved && owner.evolved.dagger === 2) { m.markT = EVOLVE_B.dagger.markT; m.markMul = EVOLVE_B.dagger.markMul; }
          pr.dead = true;
          break;
        }
      }
    } else if (pr.kind === 'ice') {
      /* 冰锥箭：直线飞，穿透 3 个，命中减速 35% 2 秒（取最强值，不叠加）
         裂霜棱镜（ice A 分支）：穿透 5，穿到第 3 个目标时原地炸开一圈 */
      pr.x += pr.vx * DT; pr.y += pr.vy * DT;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      pr.hits = pr.hits || {};
      for (const m of monsters) {
        if (m.dead || pr.hits[m.id]) continue;
        if (d2(pr, m) < (12 + m.r) * (12 + m.r)) {
          pr.hits[m.id] = 1;
          damageMonster(m, owner, pr.dmg, false);
          const slowMul = 1 - WEAPON.iceSlow;   /* 0.65 */
          if (m.slowT <= 0 || (m.slowMul || 0.55) > slowMul) { m.slowT = WEAPON.iceSlowT * (1 + ((owner.gm && owner.gm.slowT) || 0)); m.slowMul = slowMul; }
          pr.pierce--;
          pr.hitN = (pr.hitN || 0) + 1;
          /* 裂霜棱镜：第 3 个目标处炸开（半径 90、伤害 = 单发 ×0.6 再走一次暴击、圈内同样减速）
             注意 rollDmg(p, mul) 是「p.dmg × mul」，所以这里传的是倍率 pr.mul × 0.6，
             不是已经算好的绝对伤害 pr.dmg —— 直接传 pr.dmg 会二次乘攻击力 */
          if (owner.evolved && owner.evolved.ice === 1 && pr.hitN >= EVOLVE.ice.shatterAt) {
            const SR = EVOLVE.ice.shatterR;
            for (const mm of monsters) {
              if (mm.dead || d2(pr, mm) >= SR * SR) continue;
              damageMonster(mm, owner, rollDmg(owner, (pr.mul || 1) * EVOLVE.ice.shatterMul).dmg, false);
              if (mm !== m) {
                const s2 = 1 - WEAPON.iceSlow;
                if (mm.slowT <= 0 || (mm.slowMul || 0.55) > s2) { mm.slowT = WEAPON.iceSlowT * (1 + ((owner.gm && owner.gm.slowT) || 0)); mm.slowMul = s2; }
              }
            }
            effects.push({ k: 'iceshatter', x: pr.x, y: pr.y, r: SR });
            pr.dead = true;
            break;
          }
          if (pr.pierce <= 0) { pr.dead = true; break; }
        }
      }
    } else if (pr.kind === 'boom') {
      /* 回旋镖：直线到射程尽头折返，回程 1.6 倍速，去/回各能命中同一目标一次 */
      pr.spin = (pr.spin || 0) + DT * 18;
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
        if (d2(pr, m) < (22 + m.r) * (22 + m.r)) {
          const bit = pr.phase === 0 ? 1 : 2;   /* 去程 bit1，回程 bit2 */
          const h = pr.hits[m.id] || 0;
          if (!(h & bit)) { pr.hits[m.id] = h | bit; damageMonster(m, owner, pr.dmg, false); }
        }
      }
    } else if (pr.kind === 'blood') {
      /* 血刃：穿透 4 的直刺；噬血之刃（blood A 分支）每命中一次回 1% 最大血，单发最多 6 次 */
      pr.x += pr.vx * DT; pr.y += pr.vy * DT;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      pr.hits = pr.hits || {};
      for (const m of monsters) {
        if (m.dead || pr.hits[m.id]) continue;
        if (d2(pr, m) < (14 + m.r) * (14 + m.r)) {
          pr.hits[m.id] = 1;
          damageMonster(m, owner, pr.dmg, false);
          if (owner.evolved && owner.evolved.blood === 1 && (pr.healN || 0) < EVOLVE.blood.healCap) {
            pr.healN = (pr.healN || 0) + 1;
            owner.hp = Math.min(owner.maxHp, owner.hp + Math.round(owner.maxHp * EVOLVE.blood.healPct));
            effects.push({ k: 'bloodheal', x: owner.x, y: owner.y });
          }
          pr.pierce--;
          if (pr.pierce <= 0) { pr.dead = true; break; }
        }
      }
    } else if (pr.kind === 'blade') {
      /* 剑刃回旋：直线剑气，穿透、每怪约 0.3s 命中一次（宽度可被专精 +20%） */
      pr.x += pr.vx * DT; pr.y += pr.vy * DT;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(pr, m) < ((pr.w || 22) + m.r) * ((pr.w || 22) + m.r)) {
          const last = pr.hits[m.id] || -99;
          if (tickN - last > 6) { pr.hits[m.id] = tickN; damageMonster(m, owner, pr.dmg, false); }
        }
      }
    } else if (pr.kind === 'crossbow') {
      /* 穿心弩：直线箭，穿透 0（命中即消失，专精卡可 +1） */
      pr.x += pr.vx * DT; pr.y += pr.vy * DT;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(pr, m) < (10 + m.r) * (10 + m.r)) {
          damageMonster(m, owner, pr.dmg, false);
          if (pr.pierce > 0) { pr.pierce--; continue; }
          pr.dead = true; break;
        }
      }
    } else if (pr.kind === 'beam') {
      /* 圣光射线：锁线激光，起点跟随 owner，方向跟随最初锁定的目标；目标死亡后保持最后角度
         每 0.2s 对路径上所有怪跳一次伤害 */
      pr.x = owner.x; pr.y = owner.y;
      pr.life -= DT;
      if (pr.life <= 0) { pr.dead = true; continue; }
      if (pr.tid != null) {
        const tg = monsters.find(mm => !mm.dead && mm.id === pr.tid);
        if (tg) pr.ang = Math.atan2(tg.y - pr.y, tg.x - pr.x);
      }
      pr.tick -= DT;
      if (pr.tick <= 0) {
        pr.tick = 0.2;
        const ux = Math.cos(pr.ang), uy = Math.sin(pr.ang);
        for (const m of monsters) {
          if (m.dead) continue;
          const dx = m.x - pr.x, dy = m.y - pr.y;
          const proj = dx * ux + dy * uy;
          if (proj <= 0 || proj > WEAPON2.beamRange) continue;
          const perp = Math.abs(dx * uy - dy * ux);
          if (perp < pr.w / 2 + m.r) damageMonster(m, owner, rollDmg(owner, pr.mul * 0.2).dmg, false);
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
          if (pr.pierce > 0) { pr.pierce--; continue; }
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
      const evo = p.evolved.shield;
      p.cdShield = WEAPON.shieldCd * (evo ? EVOLVE.shield.cdMul : 1) * lvCd(lv) / atkMul(p);
      const maxDist = WEAPON.shieldRange * (evo ? EVOLVE.shield.maxDistMul : 1);
      const base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      const n = evo ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const ang = base + (evo && i === 1 ? Math.PI : 0);
        projectiles.push({
          id: seq++, kind: 'shield', owner: p.id,
          x: p.x, y: p.y,
          vx: Math.cos(ang) * WEAPON.shieldSpeed, vy: Math.sin(ang) * WEAPON.shieldSpeed,
          dist: 0, maxDist, phase: 0, retSpd: WEAPON.shieldRet,
          spin: 0, life: 3, dmg: rollDmg(p, WEAPON.shieldMul * lvDmg(lv)).dmg, hits: {},
          dead: false,
        });
      }
      effects.push({ k: 'throw', x: p.x, y: p.y, id: p.id });
    } else p.cdShield = 0.4;
  }

  /* 闪电链 */
  p.cdChain -= DT;
  if ((W.chain || 0) > 0 && p.cdChain <= 0) {
    const lv = W.chain;
    const evoA = p.evolved.chain === 1;
    const evoB = p.evolved.chain === 2;
    const chainN = evoB ? WEAPON.chainN : (evoA ? EVOLVE.chain.chainN : WEAPON.chainN);
    const spellMul = (p.cards && p.cards['s:spell']) ? 1.15 : 1;   /* 法术专精：链电范围 +15% */
    const targets = nearestMonsters(p, WEAPON.chainRange * spellMul, chainN);
    if (targets.length) {
      p.cdChain = WEAPON.chainCd * lvCd(lv) / atkMul(p);
      effects.push({ k: 'chain', id: p.id, pts: [{ x: p.x, y: p.y }, ...targets.map(m => ({ x: m.x, y: m.y }))] });
      const mul = WEAPON.chainMul * (evoA ? EVOLVE.chain.chainMul : 1) * lvDmg(lv);
      for (let i = 0; i < targets.length; i++) {
        const m = targets[i];
        const isLast = i === targets.length - 1;
        damageMonster(m, p, rollDmg(p, mul * (evoB && isLast ? EVOLVE_B.chain.lastMul : 1)).dmg, false);
        /* 超载核心：最后一跳原地小爆 */
        if (evoB && isLast) {
          for (const mm of monsters) {
            if (mm.dead) continue;
            if (d2(m, mm) < EVOLVE_B.chain.boomR * EVOLVE_B.chain.boomR) damageMonster(mm, p, rollDmg(p, EVOLVE_B.chain.boomMul * lvDmg(lv)).dmg, false);
          }
          effects.push({ k: 'chainboom', x: m.x, y: m.y, r: EVOLVE_B.chain.boomR });
        }
      }
    } else p.cdChain = 0.4;
  }

  /* 三连发 */
  p.cdBurst -= DT;
  if ((W.burst || 0) > 0 && p.cdBurst <= 0) {
    const lv = W.burst;
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdBurst = WEAPON.burstCd * lvCd(lv) / atkMul(p);
      const evoA = p.evolved.burst === 1;
      const evoB = p.evolved.burst === 2;
      const mul = WEAPON.burstMul * (evoA ? EVOLVE.burst.burstMul : 1) * lvDmg(lv);
      const rangeMul = evoA ? EVOLVE.burst.rangeMul : 1;
      const n = evoA ? EVOLVE.burst.burstN : 3;
      const spread = evoA ? EVOLVE.burst.spread : 0.22;
      const pierce = evoB ? EVOLVE_B.burst.pierceAdd : 0;   /* 破甲连射：穿透 +2 */
      const critAdd = evoB ? EVOLVE_B.burst.critAdd : 0;    /* 破甲连射：暴击率 +15%（只对本发，临时改 p.crit） */
      const base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      for (let k = 0; k < n; k++) {
        const a = base + (k - (n - 1) / 2) * (spread * 2 / (n - 1));
        const savedCrit = p.crit;
        if (critAdd) p.crit = Math.min(1, p.crit + critAdd);
        const bdmg = rollDmg(p, mul).dmg;
        p.crit = savedCrit;
        projectiles.push({
          id: seq++, kind: 'bullet', owner: p.id,
          x: p.x, y: p.y,
          vx: Math.cos(a) * WEAPON.burstSpeed, vy: Math.sin(a) * WEAPON.burstSpeed,
          life: (WEAPON.burstRange * rangeMul) / WEAPON.burstSpeed,
          pierce,
          dmg: bdmg, dead: false,
        });
      }
      effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
    } else p.cdBurst = 0.4;
  }

  /* 喷火 */
  p.cdFlame -= DT;
  if ((W.flame || 0) > 0 && p.cdFlame <= 0) {
    const lv = W.flame;
    const evoA = p.evolved.flame === 1;
    const evoB = p.evolved.flame === 2;
    /* 长臂亦作用于喷火：按近战范围的增长比例放大 */
    const fRange = WEAPON.flameRange * (evoA ? EVOLVE.flame.rangeMul : 1) * (p.range / WEAPON.meleeBase);
    if (evoA) {
      /* 火龙卷：以玩家为中心 360° 环烧，沿用每 tick 伤害 */
      if (monsters.some(m => !m.dead && d2(p, m) <= fRange * fRange)) {
        p.cdFlame = WEAPON.flameCd * lvCd(lv) / atkMul(p);
        const mul = WEAPON.flameMul * lvDmg(lv) * (1 + ((p.gm && p.gm.burn) || 0));
        for (const m of monsters) {
          if (m.dead) continue;
          if (d2(p, m) > fRange * fRange) continue;
          damageMonster(m, p, rollDmg(p, mul).dmg, false);
          m.burnT = 2;   /* 燃烧状态（供冰火同源 t:melt 判定） */
        }
        effects.push({ k: 'flame', x: p.x, y: p.y, a: 0, r: Math.round(fRange), lv, id: p.id, full: 1 });
      } else p.cdFlame = 0.3;
    } else {
      const tgt = nearestMonster(p, fRange);
      if (tgt) {
        p.cdFlame = WEAPON.flameCd * lvCd(lv) / atkMul(p);
        const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
        const mul = WEAPON.flameMul * lvDmg(lv) * (1 + ((p.gm && p.gm.burn) || 0));
        for (const m of monsters) {
          if (m.dead) continue;
          if (d2(p, m) > fRange * fRange) continue;
          const ma = Math.atan2(m.y - p.y, m.x - p.x);
          const diff = Math.abs(Math.atan2(Math.sin(ma - ang), Math.cos(ma - ang)));
          if (diff < WEAPON.flameArc) { damageMonster(m, p, rollDmg(p, mul).dmg, false); m.burnT = 2; }
        }
        effects.push({ k: 'flame', x: p.x, y: p.y, a: +ang.toFixed(2), r: Math.round(fRange), lv, id: p.id });
        /* 灰烬领域（flame B 分支）：命中处留燃烧区，同点最多 2 个 */
        if (evoB) {
          const zones = puddles.filter(pd => pd.kind === 'flame' && d2(pd, tgt) < EVOLVE_B.flame.zoneR * EVOLVE_B.flame.zoneR).length;
          if (zones < EVOLVE_B.flame.zoneMax) {
            puddles.push({ id: seq++, kind: 'flame', x: tgt.x, y: tgt.y, r: EVOLVE_B.flame.zoneR, life: EVOLVE_B.flame.zoneT, tick: 0, owner: p.id, mul: EVOLVE_B.flame.zoneMul * 0.5, dead: false });
            effects.push({ k: 'venom', x: tgt.x, y: tgt.y, r: EVOLVE_B.flame.zoneR });
          }
        }
      } else p.cdFlame = 0.3;
    }
  }

  /* 冰霜圈 */
  p.cdFrost -= DT;
  if ((W.frost || 0) > 0 && p.cdFrost <= 0) {
    const lv = W.frost;
    const evoA = p.evolved.frost === 1;
    const evoB = p.evolved.frost === 2;
    p.cdFrost = WEAPON.frostCd * (evoA ? EVOLVE.frost.cdMul : 1) * lvCd(lv) / atkMul(p);
    const mul = WEAPON.frostMul * lvDmg(lv);
    /* 永冬之环（B 分支）：半径 ×1.25 且不跟射程，跟自身 */
    const fzRange = evoB
      ? WEAPON.frostRange * EVOLVE_B.frost.rangeMul
      : WEAPON.frostRange * (evoA ? EVOLVE.frost.rangeMul : 1) * (p.range / WEAPON.meleeBase);
    let hit = false;
    for (const m of monsters) {
      if (m.dead) continue;
      if (d2(p, m) < fzRange * fzRange) {
        damageMonster(m, p, rollDmg(p, mul).dmg, false);
        m.slowT = 1.2 * (1 + ((p.gm && p.gm.slowT) || 0));   /* 装备加成（frost 2 件）：减速时长 +20% */
        if (evoA) m.slowMul = EVOLVE.frost.slow;
        else if (evoB) m.slowMul = EVOLVE_B.frost.slow;
        hit = true;
      }
    }
    if (hit) effects.push({ k: 'frost', x: p.x, y: p.y, r: Math.round(fzRange), id: p.id });
  }

  /* 追踪飞刀 */
  p.cdDagger -= DT;
  if ((W.dagger || 0) > 0 && p.cdDagger <= 0) {
    const lv = W.dagger;
    const evoA = p.evolved.dagger === 1;
    const evoB = p.evolved.dagger === 2;
    if (evoA) {
      /* 三向飞刀：分别锁定最近的 3 个目标，不足 3 个时其余按玩家朝向 */
      const tgts = nearestMonsters(p, 900, 3);
      if (tgts.length) {
        p.cdDagger = WEAPON.daggerCd * lvCd(lv) / atkMul(p);
        const mul = WEAPON.daggerMul * lvDmg(lv);
        let fx = p.vx || p.dirx || 0, fy = p.vy || p.diry || 0;
        if (!fx && !fy) fx = 1;
        const facing = Math.atan2(fy, fx);
        for (let i = 0; i < 3; i++) {
          const t = tgts[i];
          const ang = t ? Math.atan2(t.y - p.y, t.x - p.x) : facing;
          projectiles.push({
            id: seq++, kind: 'dagger', owner: p.id,
            x: p.x, y: p.y,
            vx: t ? 0 : Math.cos(ang) * WEAPON.daggerSpeed,
            vy: t ? 0 : Math.sin(ang) * WEAPON.daggerSpeed,
            target: t ? t.id : 0, spin: 0,
            life: 1.8, dmg: rollDmg(p, mul).dmg, dead: false,
          });
        }
        effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
      } else p.cdDagger = 0.4;
    } else {
      const tgt = nearestMonster(p, 900);
      if (tgt) {
        p.cdDagger = WEAPON.daggerCd * lvCd(lv) / atkMul(p);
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

  /* 冰锥箭 */
  p.cdIce -= DT;
  if ((W.ice || 0) > 0 && p.cdIce <= 0) {
    const lv = W.ice;
    const evoA = p.evolved && p.evolved.ice === 1;   /* 裂霜棱镜：穿透 5 + 第 3 个目标炸 */
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdIce = WEAPON.iceCd * lvCd(lv) / atkMul(p);
      const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      projectiles.push({
        id: seq++, kind: 'ice', owner: p.id,
        x: p.x, y: p.y,
        vx: Math.cos(ang) * WEAPON.iceSpeed, vy: Math.sin(ang) * WEAPON.iceSpeed,
        pierce: evoA ? EVOLVE.ice.pierce : WEAPON.icePierce,
        life: WEAPON.iceRange / WEAPON.iceSpeed,
        mul: WEAPON.iceMul * lvDmg(lv),
        dmg: rollDmg(p, WEAPON.iceMul * lvDmg(lv)).dmg, hits: {}, hitN: 0, dead: false,
      });
      effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
    } else p.cdIce = 0.4;
  }

  /* 回旋镖 */
  p.cdBoom -= DT;
  if ((W.boom || 0) > 0 && p.cdBoom <= 0) {
    const lv = W.boom;
    const evoA = p.evolved && p.evolved.boom === 1;   /* 三叉回旋：3 枚扇形、单发 ×0.7、射程 ×0.9 */
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdBoom = WEAPON.boomCd * lvCd(lv) / atkMul(p);
      const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      const n = evoA ? EVOLVE.boom.count : 1;
      const dmul = WEAPON.boomMul * lvDmg(lv) * (evoA ? EVOLVE.boom.dmgMul : 1);
      const maxDist = WEAPON.boomRange * (evoA ? EVOLVE.boom.rangeMul : 1);
      for (let i = 0; i < n; i++) {
        const a = ang + (i - (n - 1) / 2) * (evoA ? EVOLVE.boom.spread : 0);
        projectiles.push({
          id: seq++, kind: 'boom', owner: p.id,
          x: p.x, y: p.y,
          vx: Math.cos(a) * WEAPON.boomSpeed, vy: Math.sin(a) * WEAPON.boomSpeed,
          dist: 0, maxDist, phase: 0, retSpd: WEAPON.boomRet,
          spin: 0, life: 3, dmg: rollDmg(p, dmul).dmg, hits: {},
          dead: false,
        });
      }
      effects.push({ k: 'throw', x: p.x, y: p.y, id: p.id });
    } else p.cdBoom = 0.4;
  }

  /* 感应地雷 */
  p.cdMine -= DT;
  if ((W.mine || 0) > 0 && p.cdMine <= 0) {
    const lv = W.mine;
    const evoA = p.evolved && p.evolved.mine === 1;   /* 连锁爆破：上限 5、半径 150、炸完留火圈 */
    const maxN = evoA ? EVOLVE.mine.max : WEAPON.mineMax;
    const mineCount = minions.filter(m => m.kind === 'mine' && m.owner === p.id && !m.dead).length;
    if (mineCount < maxN) {
      p.cdMine = WEAPON.mineCd * lvCd(lv) / atkMul(p);
      /* 投放在身后 30px；静止时投放在脚下 */
      let bx = -(p.vx || p.dirx || 0), by = -(p.vy || p.diry || 0);
      const bl = Math.hypot(bx, by) || 1;
      bx /= bl; by /= bl;
      const mx = p.x + bx * 30, my = p.y + by * 30;
      const mnId = seq++;
      minions.push({
        id: mnId, kind: 'mine', owner: p.id, x: mx, y: my, life: WEAPON.mineLife,
        r: evoA ? EVOLVE.mine.r : WEAPON.mineR, ev: evoA ? 1 : 0,
        dmg: rollDmg(p, WEAPON.mineMul * lvDmg(lv) * (evoA ? EVOLVE.mine.dmgMul : 1)).dmg, dead: false,
      });
      effects.push({ k: 'mine', x: mx, y: my, id: mnId });
    } else p.cdMine = 0.4;
  }

  /* 血刃 */
  p.cdBlood -= DT;
  if ((W.blood || 0) > 0 && p.cdBlood <= 0) {
    const lv = W.blood;
    const evoA = p.evolved && p.evolved.blood === 1;   /* 噬血之刃：抽血 3%、穿透 6、命中回血 */
    const costPct = evoA ? EVOLVE.blood.cost : WEAPON.bloodCost;
    const tgt = nearestMonster(p, 900);
    /* 生命值 ≤ 抽血比例时不施放，避免自杀；扣血后最低保留 1 点 */
    if (tgt && p.hp > p.maxHp * costPct) {
      p.cdBlood = WEAPON.bloodCd * lvCd(lv) / atkMul(p);
      const cost = Math.max(1, Math.round(p.hp * costPct));
      p.hp = Math.max(1, p.hp - cost);
      p.flash = 1;
      const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      projectiles.push({
        id: seq++, kind: 'blood', owner: p.id,
        x: p.x, y: p.y,
        vx: Math.cos(ang) * WEAPON.bloodSpeed, vy: Math.sin(ang) * WEAPON.bloodSpeed,
        pierce: evoA ? EVOLVE.blood.pierce : WEAPON.bloodPierce,
        life: WEAPON.bloodRange / WEAPON.bloodSpeed,
        dmg: rollDmg(p, WEAPON.bloodMul * lvDmg(lv)).dmg,
        hits: {}, healN: 0, dead: false,
      });
      effects.push({ k: 'blood', x: p.x, y: p.y, id: p.id });
    } else p.cdBlood = 0.4;
  }

  /* 哨戒炮台 */
  p.cdTurret -= DT;
  if ((W.turret || 0) > 0 && p.cdTurret <= 0) {
    const lv = W.turret;
    const evoA = p.evolved && p.evolved.turret === 1;   /* 双生炮台：一次 2 座、上限 2 */
    p.cdTurret = WEAPON.turretCd * lvCd(lv) / atkMul(p);
    const n = evoA ? EVOLVE.turret.count : 1;
    const cap = evoA ? EVOLVE.turret.cap : 1;
    /* 现存数量 + 待放置数量 > 上限时，按 id 从小到大移除最早放置的炮台 */
    const live = minions.filter(mn => mn.kind === 'turret' && mn.owner === p.id && !mn.dead).sort((a, b) => a.id - b.id);
    let over = live.length + n - cap;
    for (let i = 0; i < live.length && over > 0; i++, over--) live[i].dead = true;
    const dirAng = Math.atan2(p.diry || 0, p.dirx || 0);
    const dmul = WEAPON.turretMul * lvDmg(lv) * (evoA ? EVOLVE.turret.dmgMul : 1);
    for (let i = 0; i < n; i++) {
      let tx = p.x, ty = p.y;
      if (i > 0) {
        if (p.dirx || p.diry) {
          tx = p.x + Math.cos(dirAng + 2.35) * EVOLVE.turret.offset;
          ty = p.y + Math.sin(dirAng + 2.35) * EVOLVE.turret.offset;
        } else ty = p.y - EVOLVE.turret.offset;   /* 完全静止时放置在正上方 */
      }
      const tuId = seq++;
      minions.push({
        id: tuId, kind: 'turret', owner: p.id, x: tx, y: ty, life: WEAPON.turretLife,
        rate: evoA ? EVOLVE.turret.rate : WEAPON.turretRate, cd: 0,
        dmg: rollDmg(p, dmul).dmg, dead: false,
      });
      effects.push({ k: 'turret', x: tx, y: ty, id: tuId });
    }
  }

  /* 剑刃回旋：朝最近怪物方向扇形剑气，穿透、每只怪物仅命中一次 */
  p.cdBlade -= DT;
  if ((W.blade || 0) > 0 && p.cdBlade <= 0) {
    const lv = W.blade;
    const mastery = p.cards && p.cards['s:blade'];   /* 剑刃专精：宽度 +20%、射程 +20% */
    const tgt = nearestMonster(p, WEAPON2.bladeRange * (mastery ? 1.2 : 1));
    if (tgt) {
      p.cdBlade = WEAPON2.bladeCd * lvCd(lv) / atkMul(p);
      const base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      const n = Math.min(WEAPON2.bladeCap, WEAPON2.bladeN + lv - 1);
      const mul = WEAPON2.bladeMul * lvDmg(lv);
      const step = n > 1 ? (WEAPON2.bladeArc * 2 / (n - 1)) : 0;
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * step;
        projectiles.push({
          id: seq++, kind: 'blade', owner: p.id,
          x: p.x, y: p.y,
          vx: Math.cos(a) * WEAPON2.bladeSpeed, vy: Math.sin(a) * WEAPON2.bladeSpeed,
          life: (WEAPON2.bladeLife * (mastery ? 1.2 : 1)) / WEAPON2.bladeSpeed,
          w: mastery ? 26 : 22,
          dmg: rollDmg(p, mul).dmg, hits: {}, dead: false,
        });
      }
      effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
    } else p.cdBlade = 0.4;
  }

  /* 穿心弩：连射 lv 支、每支间隔 0.06s 同向略散，穿透 0（单体，专精卡可 +1） */
  p.cdCrossbow -= DT;
  if ((W.crossbow || 0) > 0 && p.cdCrossbow <= 0) {
    const lv = W.crossbow;
    const tgt = nearestMonster(p, 900);
    if (tgt) {
      p.cdCrossbow = WEAPON2.crossbowCd * lvCd(lv) / atkMul(p);
      const base = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      const mul = WEAPON2.crossbowMul * lvDmg(lv);
      const pierce = (p.cards && p.cards['s:crossbow']) ? 1 : 0;   /* 弩箭专精：穿透 +1 */
      for (let i = 0; i < lv; i++) {
        const a = base + (Math.random() - 0.5) * 2 * WEAPON2.crossbowSpread;
        projectiles.push({
          id: seq++, kind: 'crossbow', owner: p.id,
          x: p.x, y: p.y,
          vx: Math.cos(a) * WEAPON2.crossbowSpeed, vy: Math.sin(a) * WEAPON2.crossbowSpeed,
          life: WEAPON2.crossbowRange / WEAPON2.crossbowSpeed,
          delay: i * WEAPON2.crossbowDelay,
          pierce,
          dmg: rollDmg(p, mul).dmg, dead: false,
        });
      }
      effects.push({ k: 'shoot', x: p.x, y: p.y, id: p.id });
    } else p.cdCrossbow = 0.4;
  }

  /* 重力锤：怪最密处（重心近似）延迟 0.35s 砸地，AOE + 击退 */
  p.cdHammer -= DT;
  if ((W.hammer || 0) > 0 && p.cdHammer <= 0) {
    const lv = W.hammer;
    const alive = monsters.filter(m => !m.dead);
    if (alive.length) {
      p.cdHammer = WEAPON2.hammerCd * lvCd(lv) / atkMul(p);
      let cx = 0, cy = 0;
      for (const m of alive) { cx += m.x; cy += m.y; }
      cx /= alive.length; cy /= alive.length;
      const R = WEAPON2.hammerR + WEAPON2.hammerRStep * (lv - 1);
      const mastery = p.cards && p.cards['s:hammer'];   /* 锤系专精：伤害 +25%、击退翻倍 */
      const kb = (WEAPON2.hammerKb + WEAPON2.hammerKbStep * (lv - 1)) * (mastery ? 2 : 1);
      const mul = WEAPON2.hammerMul * (mastery ? 1.25 : 1) * lvDmg(lv);
      const hmId = seq++;
      minions.push({ id: hmId, kind: 'hammer', owner: p.id, x: cx, y: cy, life: WEAPON2.hammerDelay, r: R, kb, mul, dead: false });
      effects.push({ k: 'meteorwarn', x: cx, y: cy, r: R, id: hmId });
    } else p.cdHammer = 0.4;
  }

  /* 毒牙刃：身周环形命中叠毒（每层 2s、每秒 0.15 mul，层数上限 2+lv 且封顶 5） */
  p.cdFang -= DT;
  if ((W.fang || 0) > 0 && p.cdFang <= 0) {
    const lv = W.fang;
    const R = WEAPON2.fangR + WEAPON2.fangRStep * (lv - 1);
    const cap = Math.min(5, WEAPON2.fangCapBase + lv);
    const mul = WEAPON2.fangMul * lvDmg(lv);
    let hit = false;
    for (const m of monsters) {
      if (m.dead) continue;
      if (d2(p, m) < R * R) {
        damageMonster(m, p, rollDmg(p, mul).dmg, false);
        m.poison = Math.min(cap, (m.poison || 0) + 1);
        m.poisonT = WEAPON2.fangPoisonT;
        m.poisonOwner = p.id;
        hit = true;
      }
    }
    if (hit) { p.cdFang = WEAPON2.fangCd * lvCd(lv) / atkMul(p); effects.push({ k: 'fang', x: p.x, y: p.y, r: Math.round(R), id: p.id }); }
    else p.cdFang = 0.4;
  }

  /* 圣光射线：朝最远怪物持续发射锁线激光，路径上所有怪物持续承受伤害 */
  p.cdBeam -= DT;
  if ((W.beam || 0) > 0 && p.cdBeam <= 0) {
    const lv = W.beam;
    let far = null, fd = -1;
    for (const m of monsters) {
      if (m.dead) continue;
      const dd = d2(p, m);
      if (dd > fd) { fd = dd; far = m; }
    }
    if (far) {
      p.cdBeam = WEAPON2.beamCd * lvCd(lv) / atkMul(p);
      const ang = Math.atan2(far.y - p.y, far.x - p.x);
      const dur = WEAPON2.beamDur + WEAPON2.beamDurStep * (lv - 1);
      const w = WEAPON2.beamW + WEAPON2.beamWStep * (lv - 1);
      projectiles.push({
        id: seq++, kind: 'beam', owner: p.id, tid: far.id,
        x: p.x, y: p.y, ang, life: dur, w, tick: 0,
        mul: WEAPON2.beamMul * lvDmg(lv), dead: false,
      });
      effects.push({ k: 'beam', x: p.x, y: p.y, a: +ang.toFixed(2), id: p.id });
    } else p.cdBeam = 0.4;
  }

  /* 寒冰尖刺：自身周围随机 N 处落点，AOE + 减速 35% + 概率冻结 0.6s */
  p.cdSpike -= DT;
  if ((W.spike || 0) > 0 && p.cdSpike <= 0) {
    const lv = W.spike;
    p.cdSpike = WEAPON2.spikeCd * lvCd(lv) / atkMul(p);
    const n = 3 + (lv >= 3 ? 1 : 0) + (lv >= 5 ? 1 : 0);
    const mul = WEAPON2.spikeMul * lvDmg(lv);
    const R = WEAPON2.spikeR;
    const freezeRate = WEAPON2.spikeFreezeRate * lv;
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * WEAPON2.spikeSpread;
      const sx = p.x + Math.cos(ang) * dist;
      const sy = p.y + Math.sin(ang) * dist;
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2({ x: sx, y: sy }, m) < R * R) {
          damageMonster(m, p, rollDmg(p, mul).dmg, false);
          const slowMul = 1 - WEAPON2.spikeSlow;
          if (m.slowT <= 0 || (m.slowMul || 0.55) > slowMul) { m.slowT = WEAPON2.spikeSlowT; m.slowMul = slowMul; }
          if (Math.random() < freezeRate) {
            m.frozen = WEAPON2.spikeFreeze;
            /* 冰火同源（t:melt）：燃烧中的目标被冻结时额外承受 0.8×攻击力 */
            if (p.cards && p.cards['t:melt'] && m.burnT > 0) damageMonster(m, p, rollDmg(p, 0.8).dmg, false);
          }
        }
      }
      effects.push({ k: 'spike', x: Math.round(sx), y: Math.round(sy), r: R, id: p.id });
    }
  }
}

/* ================= 技能：自动施放 ================= */
function castSkill(p, id) {
  const lv = p.skills[id];
  const def = SKILLS[id] || SKILLS2[id];
  const gm = p.gm || {};
  /* 超载（h:overload）：每次施放扣 3% 最大生命，生命值不足时不施放（避免自杀） */
  if (p.cards && p.cards['h:overload']) {
    const cost = Math.round(p.maxHp * 0.03);
    if (p.hp <= cost) return;
    p.hp -= cost;
  }
  /* 冷却：装备 gm.cd + 聚能（u:cdr）−8% + 超载（h:overload）−25% + 燃尽词条 +30% */
  p.skCd[id] = def.cd * (1 - (gm.cd || 0)) * (p.cdMul || 1) * ((p.cards && p.cards['h:overload']) ? 0.75 : 1) * (curChallenges.includes('burnout') ? 1.3 : 1);
  const skillMul = 1 + (gm.skillDmg || 0);    /* 装备加成（void 4 件）：技能伤害乘算 */
  switch (id) {
    case 'storm': {
      const mul = def.mul * Math.pow(1.35, lv - 1) * skillMul;
      const spellR = def.r * ((p.cards && p.cards['s:spell']) ? 1.15 : 1);   /* 法术专精：磁暴范围 +15% */
      const ring = monsters.filter(m => !m.dead && d2(p, m) < spellR * spellR);
      const extra = nearestMonsters(p, 1e9, 999).filter(m => !ring.includes(m)).slice(0, 2);
      const hit = ring.concat(extra);
      for (const m of hit) damageMonster(m, p, rollDmg(p, mul).dmg, false);
      effects.push({ k: 'storm', x: p.x, y: p.y, r: spellR, pts: [{ x: p.x, y: p.y }, ...hit.map(m => ({ x: m.x, y: m.y }))] });
      break;
    }
    case 'meteor': {
      const mul = def.mul * Math.pow(1.35, lv - 1) * skillMul;
      const mr = def.r * ((p.cards && p.cards['s:spell']) ? 1.15 : 1);   /* 法术专精：陨石范围 +15% */
      const near = monsters.filter(m => !m.dead && d2(p, m) < 420 * 420);
      let cx = p.x, cy = p.y;
      if (near.length) {
        const top5 = near.slice().sort((a, b) => d2(p, a) - d2(p, b)).slice(0, 5);
        cx = top5.reduce((s, m) => s + m.x, 0) / top5.length;
        cy = top5.reduce((s, m) => s + m.y, 0) / top5.length;
      }
      const mtId = seq++;
      minions.push({ id: mtId, kind: 'meteor', owner: p.id, x: cx, y: cy, life: 0.8, mul, r: mr, dead: false });
      effects.push({ k: 'meteorwarn', x: cx, y: cy, r: mr, id: mtId });
      break;
    }
    case 'venom': {
      const mul = def.mul * Math.pow(1.35, lv - 1) * skillMul;
      const tgt = nearestMonster(p, 420);
      if (tgt) {
        puddles.push({ id: seq++, x: tgt.x, y: tgt.y, r: def.r, life: 4, tick: 0, owner: p.id, mul, dead: false });
        effects.push({ k: 'venom', x: tgt.x, y: tgt.y, r: def.r });
      }
      break;
    }
    case 'freeze': {
      const dur = def.dur + 0.2 * (lv - 1) + (gm.freezeAdd || 0);   /* 装备加成（frost 6 件）：冰冻 +1s */
      freezeT = dur;
      for (const m of monsters) if (!m.dead) {
        m.frozen = dur;
        /* 冰火同源（t:melt）：燃烧中的目标被冻结时额外承受 0.8×攻击力 */
        if (p.cards && p.cards['t:melt'] && m.burnT > 0) damageMonster(m, p, rollDmg(p, 0.8).dmg, false);
      }
      effects.push({ k: 'freeze', dur });
      break;
    }
    case 'heal': {
      const amt = (def.heal + 0.05 * (lv - 1)) * p.maxHp;
      p.hp = Math.min(p.maxHp, p.hp + amt);
      p.hotT = 5;   /* 5 秒内再回 10% 最大血 */
      effects.push({ k: 'heal', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'rage': {
      p.rageEnd = 8;
      effects.push({ k: 'rage', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'quake': {
      /* 裂地突刺：在最近怪物脚下依次生成 N 根地刺（0.25s 间隔），由 minion 结算 */
      const tgt = nearestMonster(p, 600);
      if (tgt) {
        const n = 3 + (lv - 1);
        const mul = Math.pow(1.35, lv - 1) * skillMul;
        minions.push({ id: seq++, kind: 'quake', owner: p.id, x: tgt.x, y: tgt.y, count: n, cd: 0.25, mul, dead: false });
        effects.push({ k: 'quake', x: tgt.x, y: tgt.y, id: p.id });
      }
      break;
    }
    case 'fireball': {
      /* 爆裂火球：抛向怪最密处（重心），0.6s 后爆炸 + 击退 60px */
      const near = monsters.filter(m => !m.dead);
      let cx = p.x, cy = p.y;
      if (near.length) { cx = near.reduce((s, m) => s + m.x, 0) / near.length; cy = near.reduce((s, m) => s + m.y, 0) / near.length; }
      const R = def.r + 15 * (lv - 1);
      const mul = Math.pow(1.35, lv - 1) * skillMul;
      const fbId = seq++;
      minions.push({ id: fbId, kind: 'fireball', owner: p.id, x: cx, y: cy, life: 0.6, r: R, kb: 60, mul, dead: false });
      effects.push({ k: 'meteorwarn', x: cx, y: cy, r: R, id: fbId });
      break;
    }
    case 'blackhole': {
      /* 真空黑洞：怪最密处吸 2s，结束爆一次 */
      const near = monsters.filter(m => !m.dead);
      let cx = p.x, cy = p.y;
      if (near.length) { cx = near.reduce((s, m) => s + m.x, 0) / near.length; cy = near.reduce((s, m) => s + m.y, 0) / near.length; }
      const R = def.r + 20 * (lv - 1);
      const pull = 80 + 15 * (lv - 1);
      const mul = Math.pow(1.35, lv - 1) * skillMul;
      const bhId = seq++;
      minions.push({ id: bhId, kind: 'blackhole', owner: p.id, x: cx, y: cy, life: 2, r: R, pull, mul, dead: false });
      effects.push({ k: 'blackhole', x: cx, y: cy, r: R, id: bhId });
      break;
    }
    case 'judge': {
      /* 裁决闪电：自动雷击全图血量最低的怪物，3 级额外触发一跳（30%） */
      const sorted = monsters.filter(m => !m.dead).sort((a, b) => a.hp - b.hp);
      if (sorted.length) {
        const base = stageDmg(45, p.stage) * Math.pow(1.35, lv - 1) * skillMul;
        damageMonster(sorted[0], p, Math.round(base), false);
        if (lv >= 3 && sorted[1]) damageMonster(sorted[1], p, Math.round(base * 0.3), false);
        effects.push({ k: 'judge', x: sorted[0].x, y: sorted[0].y, id: p.id });
      }
      break;
    }
    case 'slowmo': {
      /* 时间凝滞：圈内敌人移速 ×0.3（复用 slowT/slowMul 机制） */
      const R = def.r + 20 * (lv - 1);
      const dur = 3 + 0.3 * (lv - 1);
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(p, m) < R * R) { m.slowT = dur; m.slowMul = 0.3; }
      }
      effects.push({ k: 'slowmo', x: p.x, y: p.y, r: R, id: p.id });
      break;
    }
    case 'shockwave': {
      /* 震荡波：以自身为心外扩，眩晕 + 击退 40px */
      const R = def.r + 25 * (lv - 1);
      const stun = 1 + 0.15 * (lv - 1);
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(p, m) < R * R) {
          m.stunT = stun;
          const dx = m.x - p.x, dy = m.y - p.y;
          const dd = Math.hypot(dx, dy) || 1;
          m.x += (dx / dd) * 40; m.y += (dy / dd) * 40;
        }
      }
      effects.push({ k: 'shockwave', x: p.x, y: p.y, r: R, id: p.id });
      break;
    }
    case 'web': {
      /* 蛛网牢笼：怪脚下结网，定身（不移动但仍能攻击） */
      const n = 1 + Math.floor(lv / 2);
      const dur = 1.8 + 0.25 * (lv - 1);
      const tgts = nearestMonsters(p, 600, n);
      for (const m of tgts) m.webT = dur;
      effects.push({ k: 'web', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'clone': {
      /* 镜像分身：分身复制 40→50→60% 伤害，持续 6s+ */
      p.cloneMul = 0.4 + 0.1 * (lv - 1);
      p.cloneT = 6 + (lv - 1);
      effects.push({ k: 'clone', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'aegis': {
      /* 圣盾庇护：全队套盾（单人只作用自己） */
      const pct = 0.12 + 0.04 * (lv - 1);
      for (const q of players.values()) {
        if (!q.inGame || !q.alive || q.intermission || q.paused) continue;
        q.shieldHp = Math.round(q.maxHp * pct);
        q.shieldT = 5;
      }
      effects.push({ k: 'aegis', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'thorns': {
      /* 荆棘反伤：6s 内近战接触伤害反弹 25→35→45% */
      p.thornsMul = 0.25 + 0.1 * (lv - 1);
      p.thornsT = 6;
      effects.push({ k: 'thorns', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'horn': {
      /* 集结号角：全队攻速 +20→26→32%、移速 +15% */
      const atk = 0.20 + 0.06 * (lv - 1);
      const dur = 6 + 0.5 * (lv - 1);
      for (const q of players.values()) {
        if (!q.inGame || !q.alive || q.intermission || q.paused) continue;
        q.hornAtkMul = atk; q.hornSpdMul = 0.15; q.hornT = dur;
      }
      effects.push({ k: 'horn', x: p.x, y: p.y, id: p.id });
      break;
    }
    case 'beacon': {
      /* 复活信标：一命模式跳过；在最近阵亡队友位置插信标，到点原地复活 */
      if (mode === 'onelife') break;
      let dead = null, bd = Infinity;
      for (const q of players.values()) {
        if (!q.inGame || q.alive) continue;
        const dd = d2(p, q);
        if (dd < bd) { bd = dd; dead = q; }
      }
      if (dead) {
        const t = 3 - (lv - 1);
        const hpPct = 0.5 + 0.1 * (lv - 1);
        const inv = 2 + (lv - 1);
        p.beaconUsed = true;
        minions.push({ id: seq++, kind: 'beacon', owner: p.id, x: dead.x, y: dead.y, life: t, target: dead.id, hpPct, inv, dead: false });
        effects.push({ k: 'beacon', x: dead.x, y: dead.y, id: p.id });
      }
      break;
    }
  }
  /* 余震（t:aftershock）：范围技能命中留 2s 余震区（r90，每秒 0.25，复用毒池 0.5s 一跳） */
  if (p.cards && p.cards['t:aftershock']) {
    const aoe = ['quake', 'fireball', 'blackhole', 'meteor', 'storm'];
    if (aoe.includes(id)) {
      puddles.push({ id: seq++, kind: 'aftershock', x: p.x, y: p.y, r: 90, life: 2, tick: 0, owner: p.id, mul: 0.25 * 0.5, dead: false });
    }
  }
}

/* 每 tick 按固定优先级检查，一次最多施放一个技能（避免同一帧全部施放） */
function tickSkills(p) {
  if (!p.skills || !Object.keys(p.skills).length) return;
  for (const k in p.skCd) p.skCd[k] = Math.max(0, p.skCd[k] - DT);
  if (p.rageEnd > 0) p.rageEnd -= DT;
  if (p.hotT > 0) { p.hotT -= DT; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.02 * DT); }
  if (p.cloneT > 0) p.cloneT -= DT;
  if (p.thornsT > 0) p.thornsT -= DT;
  if (p.hornT > 0) p.hornT -= DT;
  if (p.shieldT > 0) p.shieldT -= DT;

  const ready = (id) => (p.skills[id] || 0) > 0 && (p.skCd[id] || 0) <= 0;

  /* 保命类优先（原有） */
  if (ready('heal') && p.hp < p.maxHp * 0.6) { castSkill(p, 'heal'); return; }

  /* 团队类优先：有玩家倒地时才施放 beacon，生命值低于一半时才施放 aegis，随后施放 horn */
  if (ready('beacon') && !p.beaconUsed && mode !== 'onelife') {
    if ([...players.values()].some(q => q.inGame && !q.alive)) { castSkill(p, 'beacon'); return; }
  }
  if (ready('aegis') && p.hp < p.maxHp * 0.5) { castSkill(p, 'aegis'); return; }
  if (ready('horn')) {
    if (monsters.some(m => !m.dead && d2(p, m) < 400 * 400)) { castSkill(p, 'horn'); return; }
  }

  /* 控制类 */
  if (ready('freeze')) {
    const near = monsters.filter(m => !m.dead && d2(p, m) < 300 * 300).length;
    const bossNear = monsters.some(m => !m.dead && m.kind === 'boss' && d2(p, m) < 500 * 500);
    if (near >= 5 || bossNear) { castSkill(p, 'freeze'); return; }
  }
  if (ready('slowmo')) {
    if (monsters.filter(m => !m.dead && d2(p, m) < 400 * 400).length >= 3) { castSkill(p, 'slowmo'); return; }
  }
  if (ready('shockwave')) {
    if (monsters.filter(m => !m.dead && d2(p, m) < 300 * 300).length >= 2) { castSkill(p, 'shockwave'); return; }
  }
  if (ready('web')) {
    if (nearestMonster(p, 600)) { castSkill(p, 'web'); return; }
  }

  /* 特殊 / 防御 */
  if (ready('clone')) {
    if (monsters.some(m => !m.dead && d2(p, m) < 500 * 500)) { castSkill(p, 'clone'); return; }
  }
  if (ready('thorns')) {
    if (monsters.some(m => !m.dead && d2(p, m) < 400 * 400)) { castSkill(p, 'thorns'); return; }
  }

  /* 输出类 */
  if (ready('rage') && p.hp > p.maxHp * 0.6) {
    if (monsters.some(m => !m.dead && d2(p, m) < 500 * 500)) { castSkill(p, 'rage'); return; }
  }
  if (ready('judge')) {
    if (monsters.some(m => !m.dead)) { castSkill(p, 'judge'); return; }
  }
  if (ready('meteor')) {
    if (monsters.some(m => !m.dead && d2(p, m) < 420 * 420)) { castSkill(p, 'meteor'); return; }
  }
  if (ready('fireball')) {
    if (monsters.filter(m => !m.dead && d2(p, m) < 420 * 420).length >= 2) { castSkill(p, 'fireball'); return; }
  }
  if (ready('blackhole')) {
    if (monsters.filter(m => !m.dead && d2(p, m) < 500 * 500).length >= 4) { castSkill(p, 'blackhole'); return; }
  }
  if (ready('quake')) {
    if (nearestMonster(p, 600)) { castSkill(p, 'quake'); return; }
  }
  if (ready('venom')) {
    if (nearestMonster(p, 420)) { castSkill(p, 'venom'); return; }
  }
  if (ready('storm')) {
    if (nearestMonster(p, 260)) { castSkill(p, 'storm'); return; }
  }
}

/* 地面实体：地雷 / 炮台 / 陨石预告 */
function tickMinions() {
  for (const mn of minions) {
    if (mn.dead) continue;
    mn.life -= DT;
    const owner = players.get(mn.owner);
    if (mn.kind === 'meteor') {
      if (mn.life <= 0) {
        mn.dead = true;
        if (owner && owner.alive && owner.inGame) {
          const R = mn.r;
          for (const m of monsters) {
            if (m.dead) continue;
            if (d2(mn, m) < R * R) damageMonster(m, owner, rollDmg(owner, mn.mul).dmg, false);
          }
          effects.push({ k: 'meteor', x: mn.x, y: mn.y, r: R, id: mn.id });
        }
      }
      continue;
    }
    if (mn.kind === 'ashfall') {
      /* 灰烬使徒火雨：落点预警到期，对圈内玩家造成伤害（boss 技能，仅伤害玩家，不伤害怪物） */
      if (mn.life <= 0) {
        mn.dead = true;
        for (const p of players.values()) {
          if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
          if (d2(mn, p) < mn.r * mn.r) hurtPlayer(p, stageDmg(mn.dmg, mn.stage));
        }
        effects.push({ k: 'meteor', x: mn.x, y: mn.y, r: mn.r, id: mn.id });
      }
      continue;
    }
    if (mn.kind === 'hammer') {
      /* 重力锤：到点砸地，AOE + 击退 */
      if (mn.life <= 0) {
        mn.dead = true;
        if (owner && owner.alive && owner.inGame) {
          const R = mn.r;
          for (const m of monsters) {
            if (m.dead) continue;
            if (d2(mn, m) < R * R) {
              damageMonster(m, owner, rollDmg(owner, mn.mul).dmg, false);
              const dx = m.x - mn.x, dy = m.y - mn.y;
              const dd = Math.hypot(dx, dy) || 1;
              m.x += (dx / dd) * mn.kb;
              m.y += (dy / dd) * mn.kb;
            }
          }
          effects.push({ k: 'meteor', x: mn.x, y: mn.y, r: R, id: mn.id });
        }
      }
      continue;
    }
    if (mn.kind === 'fireball') {
      /* 爆裂火球：到点爆炸 + 击退 */
      if (mn.life <= 0) {
        mn.dead = true;
        if (owner && owner.alive && owner.inGame) {
          const R = mn.r;
          for (const m of monsters) {
            if (m.dead) continue;
            if (d2(mn, m) < R * R) {
              damageMonster(m, owner, rollDmg(owner, mn.mul).dmg, false);
              const dx = m.x - mn.x, dy = m.y - mn.y;
              const dd = Math.hypot(dx, dy) || 1;
              m.x += (dx / dd) * mn.kb; m.y += (dy / dd) * mn.kb;
            }
          }
          effects.push({ k: 'meteor', x: mn.x, y: mn.y, r: R, id: mn.id });
        }
      }
      continue;
    }
    if (mn.kind === 'blackhole') {
      /* 真空黑洞：持续拉怪，结束爆一次 */
      if (mn.life <= 0) {
        mn.dead = true;
        if (owner && owner.alive && owner.inGame) {
          const R = mn.r;
          for (const m of monsters) {
            if (m.dead) continue;
            if (d2(mn, m) < R * R) damageMonster(m, owner, rollDmg(owner, mn.mul).dmg, false);
          }
          effects.push({ k: 'meteor', x: mn.x, y: mn.y, r: R, id: mn.id });
        }
      } else if (owner && owner.alive && owner.inGame) {
        for (const m of monsters) {
          if (m.dead) continue;
          if (d2(mn, m) < mn.r * mn.r) {
            const dx = mn.x - m.x, dy = mn.y - m.y;
            const dd = Math.hypot(dx, dy) || 1;
            m.x += (dx / dd) * mn.pull * DT;
            m.y += (dy / dd) * mn.pull * DT;
          }
        }
      }
      continue;
    }
    if (mn.kind === 'quake') {
      /* 裂地突刺：每 0.25s 出一根地刺（半径 45） */
      if (owner && owner.alive && owner.inGame) {
        mn.cd -= DT;
        if (mn.cd <= 0 && mn.count > 0) {
          mn.cd = 0.25; mn.count--;
          const R = 45;
          const st = owner.stage || 1;
          for (const m of monsters) {
            if (m.dead) continue;
            if (d2(mn, m) < R * R) damageMonster(m, owner, Math.round(stageDmg(22, st) * mn.mul), false);
          }
          effects.push({ k: 'quake', x: mn.x, y: mn.y, r: R, id: mn.id });
        }
        if (mn.count <= 0) mn.dead = true;
      } else mn.dead = true;
      continue;
    }
    if (mn.kind === 'beacon') {
      /* 复活信标：到时原地复活目标（若已被救起则跳过） */
      if (mn.life <= 0) {
        mn.dead = true;
        const target = players.get(mn.target);
        if (target && !target.alive && target.inGame) {
          target.hp = Math.ceil(target.maxHp * mn.hpPct);
          target.alive = true;
          target.invT = mn.inv;
          target.revProg = 0; target.revBy = null;
          effects.push({ k: 'revive', x: target.x, y: target.y, id: target.id, exp: 0, help: 0 });
        }
      }
      continue;
    }
    if (mn.life <= 0) { mn.dead = true; continue; }
    if (!owner || !owner.alive || !owner.inGame) { mn.dead = true; continue; }
    if (mn.kind === 'mine') {
      let boom = false;
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(mn, m) < WEAPON.mineTrig * WEAPON.mineTrig) { boom = true; break; }
      }
      if (boom) {
        const R = mn.r || WEAPON.mineR;
        for (const mm of monsters) {
          if (mm.dead) continue;
          if (d2(mn, mm) < R * R) damageMonster(mm, owner, mn.dmg, false);
        }
        effects.push({ k: 'mineboom', x: mn.x, y: mn.y, r: R, id: mn.id });
        /* 连锁爆破（mine A 分支）：爆炸后留下 2s 火圈，每 0.5s 按 mul 造成一次伤害 */
        if (mn.ev) {
          puddles.push({ id: seq++, kind: 'minefire', x: mn.x, y: mn.y, r: EVOLVE.mine.fireR, life: EVOLVE.mine.fireT, tick: 0, owner: owner.id, mul: EVOLVE.mine.fireMul * 0.5, dead: false });
          effects.push({ k: 'minefire', x: mn.x, y: mn.y, r: EVOLVE.mine.fireR, life: EVOLVE.mine.fireT });
        }
        mn.dead = true;
      }
    } else if (mn.kind === 'turret') {
      mn.cd -= DT;
      if (mn.cd <= 0) {
        const tgt = nearestMonster(mn, WEAPON.turretRange);
        if (tgt) {
          mn.cd = mn.rate || WEAPON.turretRate;
          damageMonster(tgt, owner, mn.dmg, false);
          effects.push({ k: 'turretshoot', x: mn.x, y: mn.y, tx: tgt.x, ty: tgt.y, id: mn.id });
        }
      }
    }
  }
  minions = minions.filter(m => !m.dead);
}

/* 毒池：每 0.5 秒对池内怪物造成一次伤害 */
function tickPuddles() {
  for (const pd of puddles) {
    pd.life -= DT;
    if (pd.life <= 0) { pd.dead = true; continue; }
    pd.tick -= DT;
    if (pd.tick <= 0) {
      pd.tick = 0.5;
      /* 敌对地面圈（焚灵火圈）：伤害玩家；其余为玩家施放的火圈，伤害怪物 */
      if (pd.hostile) {
        for (const p of players.values()) {
          if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
          if (d2(pd, p) < pd.r * pd.r) hurtPlayer(p, stageDmg(pd.dmg || 2, pd.stage || avgStage()));
        }
        continue;
      }
      const owner = players.get(pd.owner);
      if (!owner || !owner.alive || !owner.inGame) continue;
      for (const m of monsters) {
        if (m.dead) continue;
        if (d2(pd, m) < pd.r * pd.r) damageMonster(m, owner, rollDmg(owner, pd.mul).dmg, false);
      }
    }
  }
  puddles = puddles.filter(p => !p.dead);
}

/* 毒牙刃叠毒：每 0.5s 触发一次，每秒总伤 0.15×层数（mul），层数或时间到期后清除 */
function tickPoisons() {
  for (const m of monsters) {
    if (m.dead || !m.poisonT) continue;
    m.poisonT -= DT;
    m.poisonTick = (m.poisonTick || 0) - DT;
    if (m.poisonTick <= 0) {
      m.poisonTick = 0.5;
      const owner = players.get(m.poisonOwner);
      if (!owner || !owner.alive || !owner.inGame) continue;
      damageMonster(m, owner, rollDmg(owner, WEAPON2.fangPoison * (m.poison || 1) * 0.5).dmg, false);
    }
    if (m.poisonT <= 0) m.poison = 0;
  }
}

function tick() {
  tickN++;

  /* ---- 暂停即冻结：任一玩家按 ESC 后全场停止（怪物/弹幕/clearT/经验球全部停止） ---- */
  const pArr = [...players.values()];
  if (pArr.length > 0 && pArr.some(p => p.paused)) {
    for (const p of pArr) if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
    return;
  }

  /* ---- 基地阶段：无怪物、不刷怪、不结算，仅允许玩家在平台上移动 ---- */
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

  /* ---- Boss 出场：仅跟随仍在挑战它的关卡，玩家离开或进入下一关时撤离 ---- */
  /* 全灭兜底：上一 tick 已全灭（如观战位玩家离线后座位过期）时同样结算 */
  if (!anyAliveInRun()) { settlePending = true; }
  const boss = monsters.find(m => !m.dead && m.kind === 'boss');
  if (boss && ![...players.values()].some(p => p.stage === boss.stage)) boss.dead = true;
  const needBoss = [...players.values()].find(p => !p.intermission && !p.paused && p.alive && p.inGame && stageIsBoss(p.stage) && p.clearT <= 0 && p.stage !== bossStageDone);
  if (!boss && needBoss) spawnBoss(needBoss.stage);

  /* ---- 玩家 ---- */
  for (const p of players.values()) {
    if (p.flash > 0) p.flash = Math.max(0, p.flash - DT * 4);
    if (p.slowT > 0) p.slowT -= DT;
    if (p.invT > 0) p.invT -= DT;
    /* 噬魂盾偷取移速：4s 计时，到时清除层数 */
    if (p.stealSpdT > 0) { p.stealSpdT -= DT; if (p.stealSpdT <= 0) p.stealSpd = 0; }
    if (p.intermission || p.paused) { p.vx = 0; p.vy = 0; continue; }
    if (p.clearT > 0) {
      p.clearT -= DT;
      if (p.clearT <= 0) clearStage(p);
      if (p.intermission) continue;
    }
    if (!p.alive) continue;   /* 倒地进观战，等队友清关复活，不再自动复活 */

    const len = Math.hypot(p.dirx, p.diry);
    const pSlow = p.slowT > 0 ? 0.6 : 1;
    const hMul = hazardSpeedMul(p.x, p.y);
    const gearSpd = 1 + ((p.gm && p.gm.spd) || 0);   /* 装备加成：移速乘算 */
    const stealMul = 1 + (p.stealSpd || 0) * EVOLVE_B.shield.stealSpd;   /* 噬魂盾偷移速 */
    const hornSpdMul = p.hornT > 0 ? (1 + (p.hornSpdMul || 0)) : 1;       /* 集结号角移速 */
    /* 疾风步（t:wind）：连续 3s 未受伤移速 +20%（受伤在 hurtPlayer 里归零） */
    let windMul = 1;
    if (p.cards && p.cards['t:wind']) {
      p.windT = (p.windT || 0) + DT;
      if (p.windT >= 3) windMul = 1.2;
    }
    if (len > 0) {
      p.x += (p.dirx / len) * p.speed * pSlow * hMul * gearSpd * stealMul * hornSpdMul * windMul * DT;
      p.y += (p.diry / len) * p.speed * pSlow * hMul * gearSpd * stealMul * hornSpdMul * windMul * DT;
      p.vx = p.dirx / len; p.vy = p.diry / len;
    } else { p.vx = 0; p.vy = 0; }
    /* 虚空裂隙：把圈内玩家往中心拉 60px/s */
    for (const h of hazards) {
      if (h.t === 'rift' && d2(p, h) < h.r * h.r) {
        const dx = h.x - p.x, dy = h.y - p.y;
        const dd = Math.hypot(dx, dy) || 1;
        p.x += (dx / dd) * 60 * DT;
        p.y += (dy / dd) * 60 * DT;
        break;
      }
    }
    const rr = Math.hypot(p.x, p.y);
    if (rr > WORLD_R) { p.x *= WORLD_R / rr; p.y *= WORLD_R / rr; }

    /* 局中加入观战的新玩家（inGame=false）：可移动，但不攻击怪物、不获取经验 */
    if (!p.inGame) continue;

    /* 速通词条：每关 75 秒倒计时，超时不结束，仅累计超时秒数（结算时扣分） */
    if (curChallenges.includes('rush')) {
      if (p.rushT > 0) p.rushT -= DT;
      else p.rushOver = (p.rushOver || 0) + DT;
    }

    /* 装备加成（void 6 件）：每 20 秒随机触发一次三选一，每关最多 1 次（避免重复触发） */
    if ((p.gm && p.gm.gift) > 0 && !p.intermission && p.alive) {
      p.voidGiftT = (p.voidGiftT || 0) + DT;
      if (p.voidGiftT >= 20 && p.voidGiftStage !== p.stage) {
        p.voidGiftStage = p.stage;
        p.voidGiftT = 0;
        grantPending(p, 1);
      }
    }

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
        p.cd = 1 / p.atkSpeed / atkMul(p);   /* 装备加成：攻速缩短近战冷却 */
        effects.push({ k: 'atk', x: p.x, y: p.y, id: p.id });
        const r = rollDmg(p, 1);
        damageMonster(best, p, r.dmg, r.crit);
      }
    }

    // 技能自动施放（在武器之前，一次最多一个）
    tickSkills(p);

    // 另外三把武器（含新武器）
    fireWeapons(p);

    // 环刃：围绕身周的两把（进化后为四把）刀，无发射冷却，依靠每个目标独立的触发间隔
    if ((p.weapons.orbit || 0) > 0) {
      const evoA = p.evolved && p.evolved.orbit === 1;   /* 四重星环：4 刃、半径 ×1.15、间隔 0.25s */
      const omul = WEAPON.orbitMul * lvDmg(p.weapons.orbit) * (evoA ? EVOLVE.orbit.dmgMul : 1);
      const n = evoA ? EVOLVE.orbit.count : 2;
      const orbR = WEAPON.orbitR * (evoA ? EVOLVE.orbit.rMul : 1);
      /* 命中间隔按时间算：0.35s / 0.25s 换算成 tick 数 */
      const hitGap = Math.max(1, Math.round((evoA ? EVOLVE.orbit.hitCd : WEAPON.orbitHitCd) / DT));
      p.orbitHits = p.orbitHits || {};
      p.orbitAng = (p.orbitAng || 0) + WEAPON.orbitSpin * DT;
      for (let b = 0; b < n; b++) {
        const a = p.orbitAng + b * (Math.PI * 2 / n);
        const bx = p.x + Math.cos(a) * orbR;
        const by = p.y + Math.sin(a) * orbR;
        for (const m of monsters) {
          if (m.dead) continue;
          if (d2({ x: bx, y: by }, m) < (26 + m.r) * (26 + m.r)) {
            /* 键须包含刃编号，否则 4 把刃共用同一冷却、相互覆盖 */
            const key = m.id + ':' + b;
            const last = p.orbitHits[key] || -999;
            if (tickN - last >= hitGap) {
              p.orbitHits[key] = tickN;
              damageMonster(m, p, rollDmg(p, omul).dmg, false);
            }
          }
        }
      }
    }

    // 拾取经验
    const expMul = 1 + ((p.gm && p.gm.exp) || 0);   /* 装备加成：经验乘算 */
    for (const o of orbs) {
      if (o.got) continue;
      if (d2(p, o) < 60 * 60) {
        o.got = true;
        p.exp += o.v * expMul;
        p.stageExp += o.v;   /* stageExp 是清关复活补偿基数，不受装备加成 */
        effects.push({ k: 'orb', x: o.x, y: o.y });
      }
    }
    // 升级不在战斗过程中弹出，留至关卡结算
  }

  /* ---- 队友复活（主循环，非 bossTick；一命模式整段跳过） ---- */
  if (mode !== 'onelife') {
    for (const p of players.values()) {
      if (p.alive || !p.inGame || p.intermission || p.paused) continue;
      let reviver = null, bestD = 70 * 70;
      for (const q of players.values()) {
        if (q === p || !q.alive || !q.inGame || q.intermission || q.paused) continue;
        const dd = d2(p, q);
        if (dd < bestD) { bestD = dd; reviver = q; }
      }
      if (reviver) {
        p.revBy = reviver.id;
        p.revProg = (p.revProg || 0) + DT;
        if (p.revProg >= 2.5) {
          p.hp = Math.ceil(p.maxHp * 0.5);
          p.alive = true;
          p.invT = 3;
          p.revProg = 0;
          p.revBy = null;
          effects.push({ k: 'revive', x: p.x, y: p.y, id: p.id, exp: 0, help: 1 });
        }
      } else {
        p.revBy = null;
        p.revProg = 0;
      }
      p.downT = (p.downT || 0) + DT;
    }
  }

  /* ---- 投射物 / 地面实体 / 毒池 ---- */
  tickProjectiles();
  tickMBullets();
  tickMinions();
  tickPuddles();
  tickPoisons();
  if (freezeT > 0) freezeT -= DT;

  /* ---- 场地环境：岩浆每秒扣血 / 裂隙生成与衰减 ---- */
  if (mapIdxOf(avgStage()) === 4) {
    riftT -= DT;
    if (riftT <= 0) {
      riftT = 12;
      const ang = (riftRand ? riftRand() : Math.random()) * Math.PI * 2;
      const dist = 200 + (riftRand ? riftRand() : Math.random()) * 800;
      hazards.push({ t: 'rift', x: Math.round(Math.cos(ang) * dist), y: Math.round(Math.sin(ang) * dist), r: 120, life: 4 });
    }
  }
  for (const h of hazards) {
    if (h.t === 'rift' && h.life != null) {
      h.life -= DT;
      if (h.life <= 0) h.dead = true;
    }
  }
  if (hazards.some(h => h.dead)) hazards = hazards.filter(h => !h.dead);
  lavaTick += DT;
  if (lavaTick >= 1) {
    lavaTick -= 1;
    for (const p of players.values()) {
      if (!p.alive || !p.inGame || p.intermission || p.paused) continue;
      for (const h of hazards) {
        if (h.t === 'lava' && d2(p, h) < h.r * h.r) { hurtPlayer(p, stageDmg(8, p.stage)); break; }
        if (h.t === 'ash' && d2(p, h) < h.r * h.r) { hurtPlayer(p, stageDmg(2, p.stage)); break; }
      }
    }
  }

  /* ---- 怪物 ---- */
  for (const m of monsters) {
    if (m.dead) continue;
    if (m.flash > 0) m.flash = Math.max(0, m.flash - DT * 5);
    if (m.kind === 'boss') { bossTick(m); continue; }
    const [best, bs] = nearestTarget(m);
    if (m.slowT > 0) m.slowT -= DT;
    if (m.burnT > 0) m.burnT -= DT;   /* 燃烧状态（喷火）倒计时 */
    if (m.markT > 0) m.markT -= DT;   /* 狩猎标记倒计时 */
    if (m.stunT > 0) m.stunT -= DT;   /* 震荡波眩晕倒计时 */
    if (m.webT > 0) m.webT -= DT;     /* 蛛网定身倒计时 */
    /* 疾行光环：圈内非精英怪移速 ×1.3（实时计算，不修改 m.spd 本体）；蛛网：移速归零但仍可攻击 */
    const spdMul = (m.slowT > 0 ? (m.slowMul || 0.55) : 1) * (m.kind === 'elite' ? 1 : hasteMulAt(m.x, m.y)) * (m.webT > 0 ? 0 : 1);
    /* 冰封：普通怪物完全定身（不移动、不攻击），Boss 在 bossTick 中减速 50% */
    if (freezeT > 0) continue;
    /* 单体冻结（寒冰尖刺概率触发）：0.6s 内原地不动 */
    if (m.frozen > 0) { m.frozen -= DT; continue; }
    /* 震荡波眩晕：不移动不攻击 */
    if (m.stunT > 0) continue;
    if (best) {
      const d = Math.sqrt(bs) || 1;
      const ux = (best.x - m.x) / d, uy = (best.y - m.y) / d;
      if (m.kind === 'spitter') {
        /* 远程：距离过远时靠近，过近时后退，适中距离原地射击 */
        let mv = 0;
        if (d > 340) mv = 1;
        else if (d < 230) mv = -0.75;
        if (mv) { m.x += ux * m.spd * spdMul * DT * mv; m.y += uy * m.spd * spdMul * DT * mv; }
        m.shootCd -= DT;
        if (d < 470 && m.shootCd <= 0) {
          m.shootCd = rnd(2.6, 3.6) * challengeCdMul();
          mbullets.push({
            id: seq++, x: m.x, y: m.y, vx: ux * 320, vy: uy * 320,
            life: 2.0, dmg: stageDmg(7, avgStage()), r: 8, k: 1,
          });
          effects.push({ k: 'spit', x: m.x, y: m.y });
        }
        continue;
      }
      if (m.kind === 'rime') {
        /* 霜噬：如小兵般追击，命中后为玩家附加减速（移动 ×0.6） */
        m.x += ux * m.spd * spdMul * DT;
        m.y += uy * m.spd * spdMul * DT;
        m.cd -= DT;
        if (d < m.r + 22 && m.cd <= 0) {
          m.cd = 1.2 * challengeCdMul();
          hurtPlayer(best, stageDmg(5, best.stage), m);
          best.slowT = 1.2;
        }
        continue;
      }
      if (m.kind === 'bomber') {
        if (m.fuse > 0) {
          /* 引信倒计时：停止移动并闪烁，到时爆炸 */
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
        if (d < 70) { m.fuse = 0.6; m.flash = 1; }   /* 接近至 70 单位内停止并点火 */
        else { m.x += ux * m.spd * spdMul * DT; m.y += uy * m.spd * spdMul * DT; }
        continue;
      }
      if (m.kind === 'phase') {
        /* 虚空行者：约每 4 秒朝玩家瞬移 160，保留 40 单位间距，落地产生一圈紫色残影 */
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
          m.cd = 1.2 * challengeCdMul();
          hurtPlayer(best, stageDmg(5, best.stage), m);
        }
        continue;
      }
      if (m.kind === 'emberling') {
        /* 焚灵：小体型高速追击；死亡时在原地留下火圈（见 killMonster） */
        m.x += ux * m.spd * spdMul * DT;
        m.y += uy * m.spd * spdMul * DT;
        m.cd -= DT;
        if (d < m.r + 22 && m.cd <= 0) {
          m.cd = 1.1 * challengeCdMul();
          hurtPlayer(best, stageDmg(6, best.stage), m);
        }
        continue;
      }
      if (m.kind === 'sentinel') {
        /* 灰烬哨兵：原地驻守不追击，每 3s 朝最近玩家发射一枚慢速弹 */
        m.shootCd -= DT;
        if (m.shootCd <= 0) {
          m.shootCd = 3.0 * challengeCdMul();
          mbullets.push({
            id: seq++, x: m.x, y: m.y, vx: ux * 190, vy: uy * 190,
            life: 3.5, dmg: stageDmg(7, avgStage()), r: 10, k: 1,
          });
          effects.push({ k: 'spit', x: m.x, y: m.y });
        }
        continue;
      }
      m.x += ux * m.spd * spdMul * DT;
      m.y += uy * m.spd * spdMul * DT;
      m.cd -= DT;
      if (d < m.r + 22 && m.cd <= 0) {
        m.cd = 1.2 * challengeCdMul();
        hurtPlayer(best, stageDmg(m.kind === 'brute' ? 10 : m.kind === 'elite' ? 26 : 5, best.stage), m);
      }
    }
  }
  monsters = monsters.filter(m => !m.dead);

  /* ---- 经验球：向最近的人漂过去 ---- */
  for (const o of orbs) {
    if (o.got) continue;
    const [best, bs] = nearestTarget(o);
    if (best && bs < 900 * 900) {
      const d = Math.sqrt(bs) || 1;
      const step = Math.min(340 * DT, Math.max(0, d - 6));
      o.x += ((best.x - o.x) / d) * step;
      o.y += ((best.y - o.y) / d) * step;
    }
  }
  orbs = orbs.filter(o => !o.got && Math.abs(o.x) < WORLD_R * 1.4 && Math.abs(o.y) < WORLD_R * 1.4);

  /* ---- 刷怪：每关固定额度，发放完毕不再补充 ---- */
  const host = hostPlayer();
  if (host) ensureWave(host.stage);
  /* 精英队列：按延迟错开生成，同屏精英上限 2 */
  for (let i = eliteQueue.length - 1; i >= 0; i--) {
    const eq = eliteQueue[i];
    eq.t -= DT;
    if (eq.t <= 0) {
      if (monsters.filter(m => m.kind === 'elite' && !m.dead).length < 2) {
        spawnElite(eq.aura);
        eliteQueue.splice(i, 1);
      } else {
        eq.t = 1;   /* 已达上限，1 秒后重试 */
      }
    }
  }
  if (host && waveLeft > 0 && monsters.length < monsterTarget()) { spawnMonster(); waveLeft--; }

  /* 额度用尽且场上清空即视为本关完成：即使因漏杀或离场导致计数偏差，也不得停留在 8/10 */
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

/* 静态图鉴：武器/技能的名称、上限、各等级效果。
   只在 welcome 时发一次，局内 HUD 悬停看说明用，不进每帧快照。 */
const CARD_DEFS = (() => {
  const pick = (tbl) => {
    const out = {};
    for (const [id, d] of Object.entries(tbl)) {
      const ds = [];
      for (let lv = 1; lv <= d.maxLv; lv++) ds.push(d.desc(lv));
      out[id] = { n: d.name, m: d.maxLv, d: ds };
    }
    return out;
  };
  return { w: pick(Object.assign({}, WEAPONS, WEAPONS2)), k: pick(Object.assign({}, SKILLS, SKILLS2)) };
})();

function sendDefs(ws) {
  try { ws.send(JSON.stringify({ t: 'defs', w: CARD_DEFS.w, k: CARD_DEFS.k })); } catch (e) { /* 连接已断 */ }
}

/* 每个连接上次收到的三选一版本号（见 snapshot 里的 ofv） */
const offerSent = new Map();
/* 每个连接上次收到的场地危险区（hz）：一张图基本不变，内容没变就不再逐帧发 */
const hzSent = new Map();
/* 每个连接上次收到的挑战词条（ch）：全局不变，只在变化时发 */
const chSent = new Map();

function snapshot(forId) {
  const ps = [];
  for (const p of players.values()) {
    /* 技能冷却仅发送 1 位小数，不发送全精度 */
    const kc = {};
    for (const k in (p.skCd || {})) kc[k] = Math.round((p.skCd[k] || 0) * 10) / 10;
    /* 三选一卡面：仅本人需要，且整块内容不变 → 按版本号仅在变化时发送一次，
       其余帧仅携带 ofv；不得以 20Hz 重复推送整段卡面文案 */
    const e = {
      i: p.id, n: p.name, x: Math.round(p.x), y: Math.round(p.y),
      h: Math.round(p.hp), mh: p.maxHp, e: Math.round(p.exp), ne: p.need,
      lv: p.level, a: p.alive, up: p.up,
      k: p.kills, f: +p.flash.toFixed(2),
      d: p.dmg, s: Math.round(p.speed * (p.slowT > 0 ? 0.6 : 1)), rg: Math.round(p.range),
      cr: +p.crit.toFixed(3), cm: +(p.critMul || 2).toFixed(2), at: Math.round(p.atkSpeed * 100) / 100, ct: +p.clearT.toFixed(1),
      dm: +(p.dmgTakenMul || 1).toFixed(3), cd: +(p.cdMul || 1).toFixed(3),
      lc: (p.cards && p.cards['u:leech']) ? 1 : 0,
      st: p.stage, sk: p.stageKills, skn: p.stageNeed,
      im: p.intermission ? 1 : 0, pd: p.pending, pdt: p.pendingTotal, wp: p.weapons,
      kl: p.skills || {}, kc,
      rr: p.rerolls, pz: p.paused ? 1 : 0,
      bs: stageIsBoss(p.stage) ? 1 : 0, hd: p.id === hostId ? 1 : 0,
      rdy: p.ready ? 1 : 0,
      se: p.stageExp, bk: p.bossKills, ig: p.inGame ? 1 : 0,
      ev: p.evolved || {},
      el: p.eliteUps || 0,
      dn: p.alive ? 0 : 1, rp: Math.round((p.revProg || 0) * 10) / 10, by: p.revBy || 0,
      gr: GEAR_SLOTS.map(slot => { const g = p.gear[slot]; return g ? { uid: g.uid, gid: g.gid, q: g.q } : null; }),
      gs: p.gs || {},
      gd: p.id === forId ? (p.gd || []).map(g => {
        const ins = (accounts.users[p.user] && accounts.users[p.user].insured) || [];
        return { uid: g.uid, gid: g.gid, q: g.q, src: g.src || 'drop', ins: ins.includes(g.uid) ? 1 : 0 };
      }) : [],
      gt: p.gearTaken ? 1 : 0,
    };
    if (p.id === forId) {
      const ov = p.offerVer || 0;
      e.ofv = ov;
      if (offerSent.get(forId) !== ov) {
        e.ofw = (p.offers && p.offers.w) || [];
        e.ofs = (p.offers && p.offers.s) || [];
        e.ofp = (p.offers && p.offers.p) || [];
        offerSent.set(forId, ov);
      }
    }
    ps.push(e);
  }
  const ms = monsters.map(m => {
    /* 仅发送非空字段：普通怪物无名字，nm 空串每帧额外占用 7 字节；f 为 0 时同样不发送 */
    const o = {
      i: m.id, x: Math.round(m.x), y: Math.round(m.y), hp: Math.round(m.hp), mh: Math.round(m.maxHp),
      type: m.kind === 'boss' ? 2 : m.kind === 'elite' ? 7 : m.kind === 'brute' ? 1 : m.kind === 'spitter' ? 3 : m.kind === 'rime' ? 4 : m.kind === 'bomber' ? 5 : m.kind === 'phase' ? 6 : m.kind === 'emberling' ? 8 : m.kind === 'sentinel' ? 9 : 0,
      fu: m.fuse > 0 ? 1 : 0,
    };
    if (m.name) o.nm = m.name;
    if (m.flash > 0) o.f = +m.flash.toFixed(2);
    if (m.kind === 'elite') { o.au = m.aura; o.ar = AURA_R[m.aura] || 0; }
    if (m.kind === 'boss') o.tr = m.tier || 1;
    return o;
  });
  const os = orbs.map(o => ({ i: o.id, x: Math.round(o.x), y: Math.round(o.y) }));
  const mbs = mbullets.map(b => ({ i: b.id, x: Math.round(b.x), y: Math.round(b.y), k: b.k ? 1 : 0 }));
  const prs = projectiles.map(pr => {
    const k = pr.kind === 'shield' ? 0 : pr.kind === 'dagger' ? 2 : pr.kind === 'ice' ? 3 : pr.kind === 'boom' ? 4 : pr.kind === 'blood' ? 5 : pr.kind === 'blade' ? 6 : pr.kind === 'crossbow' ? 7 : pr.kind === 'beam' ? 8 : 1;
    const a = (pr.kind === 'shield' || pr.kind === 'boom') ? (pr.spin || 0) : pr.kind === 'beam' ? (pr.ang || 0) : Math.atan2(pr.vy, pr.vx);
    return { i: pr.id, k, x: Math.round(pr.x), y: Math.round(pr.y), a: +a.toFixed(2) };
  });
  const host0 = hostPlayer();
  const hz = host0 ? hazards.filter(h => d2(h, host0) < 1200 * 1200).map(h => ({ t: h.t, x: h.x, y: h.y, r: h.r })) : [];
  /* 持续地面圈（毒池/死亡绽放/余震/灰烬领域/地雷火）：此前未纳入快照，客户端无法显示。
     仅发送存活圈，以宿主为中心裁掉 1200 以外的圈，半径取整以节省字节；l 为剩余秒数，客户端据此淡出 */
  const pd = puddles.filter(q => !q.dead && (!host0 || d2(q, host0) < 1200 * 1200)).map(q => ({
    k: q.kind || 'poison', x: Math.round(q.x), y: Math.round(q.y), r: Math.round(q.r), l: +Math.max(0, q.life).toFixed(1),
  }));
  const out = {
    t: 'state', tick: tickN,
    ph: phase === 'playing' ? 1 : 0, md: mode || '',
    mp: host0 ? mapIdxOf(host0.stage) : 1,
    p: ps, m: ms, o: os, mbs, pr: prs, ef: effects, pd,
  };
  /* 场地危险区按连接仅发送变化：同一地图固定不变，不得以 20Hz 重复推送同一段 */
  const hzKey = JSON.stringify(hz);
  if (hzSent.get(forId) !== hzKey) {
    out.hz = hz;
    hzSent.set(forId, hzKey);
  }
  /* 挑战词条：全局不变，仅在变化时发送（复用 hz 的「仅在变化时发送」写法） */
  const chKey = curChallenges.join(',');
  if (chSent.get(forId) !== chKey) {
    out.ch = curChallenges.slice();
    chSent.set(forId, chKey);
  }
  return out;
}

let hubFrame = 0;
function broadcast() {
  /* 基地无需以 20Hz 推送全量快照：挂机时仍会占用隧道带宽。
     基地降至 4Hz（每 5 个 tick 发送一次），位置由客户端插值补全；局内仍每 tick 发送 */
  if (phase !== 'playing') {
    hubFrame++;
    if (hubFrame % 5 !== 0) return;   /* 跳过时不发送，也不清理 effects，累积至下一帧一并发送 */
  }
  if (wss.clients.size) {
    for (const ws of wss.clients) {
      if (ws.readyState !== 1) continue;
      ws.send(JSON.stringify(snapshot(ws.id)));   /* gd 掉落栏只发给本人 */
    }
  }
  /* 无连接时也须清理，否则 effects 持续堆积导致内存增长 */
  effects = [];
}

/* 最后一名玩家离开后清空世界，避免将上一局的怪物与 Boss 遗留给下一名玩家 */
function resetWorld() {
  offerSent.clear();
  hzSent.clear();
  chSent.clear();
  monsters = [];
  mbullets = [];
  projectiles = [];
  orbs = [];
  effects = [];
  minions = [];
  puddles = [];
  freezeT = 0;
  tickN = 0;
  waveStage = 0; waveLeft = 0;
  eliteQueue = [];
  hazards = [];
  riftT = 12;
  lavaTick = 0;
  bossStageDone = 0;
}

/* ================= 局外：基地大厅 / 开局 / 结算 ================= */
function resetToHubState(p) {
  p.alive = true;
  p.hp = p.maxHp;
  p.intermission = false; p.pending = 0; p.pendingTotal = 0; p.up = false; p.offers = { w: [], s: [] }; p.rerolls = 0;
  p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
  p.clearT = 0; p.stageExp = 0;
  p.slowT = 0;
  p.skills = {}; p.skCd = {}; p.rageEnd = 0; p.hotT = 0; p.orbitHits = {};
  p.inGame = false;
  p.level = 1; p.exp = 0; p.need = 10; p.kills = 0; p.bossKills = 0;
  p.stage = 1; p.stageKills = 0; p.stageNeed = stageNeedFor(1);
}

function hubMsg(ws) {
  const readyMap = {};
  for (const p of players.values()) readyMap[p.id] = !!p.ready;
  const u = ws && ws.user ? accounts.users[ws.user] : null;
  const best = {};
  for (const m of Object.keys(MODES)) best[m] = (u && u.best && u.best[m]) || 0;
  return { t: 'hub', phase, mode: mode || null, readyMap, hostId, canPick: true, maps: u ? (u.maps || 1) : 1, mapIdx, ch: curChallenges.slice(), best };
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
    p.revProg = 0; p.revBy = null;   /* 清关复活前先清掉拉人进度，避免串档 */
    const base = [0.5, 0.35, 0.2, 0.1][Math.max(0, Math.min(3, (p.downs || 1) - 1))];
    const pct = Math.min(1, base + ((p.gm && p.gm.reviveAdd) || 0));   /* 装备加成（bone 6 件）：清关复活 +20 百分点 */
    p.hp = Math.ceil(p.maxHp * pct);
    p.alive = true;
    p.exp += reviveExp;             /* 升级由各玩家的 clearStage 一并兑换 */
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
    let cores = Math.round(raw * mul * (1 + ((p.gm && p.gm.core) || 0)));   /* 装备加成：晶核乘算 */
    if (win) cores += 50;   /* 通关额外 +50（只在 win 时给） */
    /* 挑战分：只影响本局与"最高分"，不进晶核 */
    const score = challengeScore(p.stage, p.kills || 0, p.rushOver || 0, curChallenges);
    const u = accounts.users[p.user];
    let insuredN = 0, lostN = 0, bagFull = 0;
    if (u) {
      u.cores += cores;
      u.totalCores += cores;
      u.runs = (u.runs || 0) + 1;
      if (win) u.clears = (u.clears || 0) + 1;
      if (p.stage > (u.bestStage || 0)) u.bestStage = p.stage;
      if ((p.kills || 0) > (u.bestKills || 0)) u.bestKills = p.kills;
      /* 最高分按模式分开存 u.best[mode]，取 max，不影响 bestStage/bestKills 等老字段 */
      u.best = u.best || {};
      u.best[mode] = Math.max(u.best[mode] || 0, score);
      /* 装备带出 / 作废 */
      u.bag = u.bag || []; u.worn = u.worn || {}; u.claims = u.claims || []; u.insured = u.insured || [];
      const bagUids = new Set(u.bag.map(g => g.uid));
      const pushBag = (g) => { if (u.bag.length < BAG_CAP) { u.bag.push(g); bagUids.add(g.uid); return true; } return false; };
      if (win) {
        for (const slot of GEAR_SLOTS) {
          const g = p.gear[slot];
          if (g && g.gid) {
            u.worn[slot] = cloneGear(g);
            if (!bagUids.has(g.uid) && !pushBag(cloneGear(g))) bagFull = 1;
          } else u.worn[slot] = null;
        }
        for (const g of (p.loose || [])) if (!bagUids.has(g.uid) && !pushBag(cloneGear(g))) bagFull = 1;   /* 换下的投保件回库 */
        u.insured = [];   /* 赢了清空回保名单 */
      } else {
        u.worn = {};
        for (const slot of GEAR_SLOTS) {
          const g = p.gear[slot];
          if (g && g.gid) {
            if (u.insured.includes(g.uid)) { u.claims.push(Object.assign(cloneGear(g), { readyAt: Date.now() + INS_DELAY })); insuredN++; }
            else lostN++;
          }
        }
        for (const g of (p.loose || [])) { u.claims.push(Object.assign(cloneGear(g), { readyAt: Date.now() + INS_DELAY })); insuredN++; }
      }
    }
    const ws = sockets.get(p.id);
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ t: 'runover', stage: p.stage, kills: p.kills || 0, bossKills: p.bossKills || 0, downs: p.downs || 0, secs: runStartAt ? Math.max(0, Math.round((Date.now() - runStartAt) / 1000)) : 0, cores, totalCores: u ? u.cores : 0, win: win ? 1 : 0, bags: u ? (u.bag || []).length : 0, bagFull: bagFull ? 1 : 0, insuredN, lostN, score, mods: curChallenges.slice() }));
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

let runStartAt = 0;   /* 本局开始时刻（结算用时用） */

function startGame() {
  resetWorld();
  bossEvery = BOSS_EVERY_OVERRIDE > 0 ? BOSS_EVERY_OVERRIDE : (mode === 'horde' ? 5 : 10);
  /* 主线和一命模式使用房主所选地图（1/11/21/31）；狂潮固定第 1 关，不使用选图 */
  const startStage = mode === 'horde' ? 1 : (MAPS[mapIdx - 1] ? MAPS[mapIdx - 1].start : 1);
  for (const id of [...players.keys()]) {
    const old = players.get(id);
    const p = makePlayer(id, old.name);
    p.token = old.token;
    p.user = old.user;
    p.inGame = true;
    p.stage = startStage;               /* 选第 N 张图 = 直接从该图 start 关开始 */
    p.stageNeed = stageNeedFor(startStage);
    applyMeta(p, metaOf(accounts.users[old.user]));
    /* 装备：把身上穿着的六格套进局内（登记 gearOwned 区分"原本在库"），进局后 insured 锁定到结算 */
    const u = accounts.users[old.user];
    if (u && u.worn) {
      for (const slot of GEAR_SLOTS) {
        const w = u.worn[slot];
        if (w && w.gid) { p.gear[slot] = cloneGear(w); p.gearOwned[w.uid] = true; }
      }
      recalcGear(p);
    }
    /* 脆皮词条：最大生命 −25%（开局落定，只影响本局；局内再拿加血卡不二次打折） */
    if (curChallenges.includes('fragile')) {
      p.maxHp = Math.max(1, Math.round(p.maxHp * 0.75));
      p.hp = Math.min(p.hp, p.maxHp);
    }
    players.set(id, p);
  }
  runStartAt = Date.now();   /* 本局计时起点，结算时算用时 */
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
/* scrypt 单次耗时 40~60ms。原实现为同步版本，数十个登录请求即可阻塞 tick 循环（任何人均可反复重连重试）。
   改为异步：交由 libuv 线程池计算，主循环继续运行；并增加全局限流，10 秒内超过 40 次直接拒绝。 */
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
  /* 已绑定角色时不得再切换账号：否则 ws.user 与角色关联的 user 不一致，
     结算归属无法确定 */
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
    if (getUser(user)) return fail('用户名已存在');   /* 计算哈希期间可能已有他人先行注册 */
    accounts.users[user] = {
      salt, hash, created: Date.now(), sessions: [], lastToken: '',
      cores: 0, totalCores: 0,
      up: { atk: 0, hp: 0, spd: 0, range: 0, crit: 0, cdmg: 0 },
      runs: 0, bestStage: 0, bestKills: 0,
      maps: 1, clears: 0,
      bag: [], worn: {}, gearSeq: 0, insured: [], claims: [], best: {},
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

  /* 隧道端偶尔发送非法关闭帧（如 1006），ws 会将其作为致命错误抛出；
     未捕获将导致整个进程退出——单个连接异常仅终止该连接 */
  ws.on('error', (e) => {
    console.warn('[ws] 连接出错，掐掉这条:', e.code || e.message);
    try { ws.terminate(); } catch (err) { /* 已经断了 */ }
  });

  ws.on('message', (buf) => {
    /* 单条消息处理出错仅丢弃该消息并记录一行日志，避免畸形数据包导致进程退出 */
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
      /* 客户端首次连接无 token 时在此下发：断线重连与更换设备均依赖它识别同一角色。
         此前仅读取不下发，lastToken 始终为空串，重连会创建新角色，座位表全部集中在空 key 上。 */
      let token = sentToken || crypto.randomUUID();
      /* 若该 token 属于他人（他人正在使用，或座位上仍保留他人角色），
         则视为未携带 token，另发新 token——否则两人共用同一 token，座位表将混乱 */
      if (sentToken) {
        let foreign = false;
        for (const q of players.values()) if (q.token === sentToken && q.user && q.user !== ws.user) { foreign = true; break; }
        const s0 = seats.get(sentToken);
        if (s0 && s0.p && s0.p.user && s0.p.user !== ws.user) { foreign = true; seats.delete(sentToken); }
        if (foreign) token = crypto.randomUUID();
      }
      /* 同一 token 仍有效时再次连接：接管旧 socket 并复用同一角色，避免世界中出现两个相同角色 */
      let live = null;
      if (sentToken) for (const q of players.values()) if (q.token === sentToken && (!q.user || q.user === ws.user)) { live = q; break; }
      if (live) {
        const oldWs = sockets.get(live.id);
        /* 先将座位指向新连接再终止旧连接：旧连接的 close 回调有 sockets 守卫，不会将角色写入座位表 */
        sockets.set(live.id, ws);
        ws.id = live.id;
        if (oldWs && oldWs !== ws) { try { oldWs.terminate(); } catch (e) { /* 已断 */ } }
        live.name = ws.user;
        live.user = ws.user;
        live.paused = false; live.dirx = 0; live.diry = 0; live.vx = 0; live.vy = 0;
        if (phase === 'hub') resetToHubState(live);
        if (token) { const u = accounts.users[ws.user]; if (u) u.lastToken = token; }
        ws.send(JSON.stringify({ t: 'welcome', id: live.id, world: WORLD_R, resumed: 1, token }));
        sendDefs(ws);
        sendMeta(ws);
        broadcastHub();
        return;
      }
      const seatRaw = sentToken ? seats.get(sentToken) : null;
      /* 座位仅归还同一账号：即使 token 泄露，他人也无法接管你的角色与本局进度 */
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
        /* 名字一律使用账号名：此前采用客户端 msg.name，修改数据包即可冒用他人名字进入房间 */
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
            if (host.intermission) { p.intermission = true; p.up = false; p.offers = { w: [], s: [] }; p.ready = false; }
          }
        }
        if (token) { const u = accounts.users[ws.user]; if (u) u.lastToken = token; }
        ws.send(JSON.stringify({ t: 'welcome', id: p.id, world: WORLD_R, resumed: 1, token }));
        sendDefs(ws);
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
      /* 房间处于 playing 但场上已无在局存活玩家（上一局玩家均已掉线并进入 10 分钟座位）：
         新玩家不应只能观战，先将房间切回基地，使其可选择模式开局 */
      if (phase === 'playing' && ![...players.values()].some((q) => q.inGame)) backToHub();
      const id = seq++;
      const p = makePlayer(id, ws.user);   /* 名字来自账号，不信任客户端的 msg.name */
      p.token = token;
      p.user = ws.user;
      p.inGame = false;              /* 局中进来只落观战位，下一局再带上 */
      players.set(id, p);
      sockets.set(id, ws);
      if (phase === 'playing') {
        /* 局进行中加入的新玩家：不同步房主进度，仅在基地观战 */
      } else {
        const hp0 = hostPlayer();
        if (hp0 && hp0 !== p) { /* hub 阶段无影响，占位即可 */ }
      }
      if (token) { const u = accounts.users[ws.user]; if (u) u.lastToken = token; }
      ws.id = id;
      ws.send(JSON.stringify({ t: 'welcome', id, world: WORLD_R, token }));
      sendDefs(ws);
      sendMeta(ws);
      effects.push({ k: 'join', name: p.name, x: p.x, y: p.y });
      broadcastHub();
      return;
    }

    /* 延迟探测：仅返回 pong 并原样带回时间戳，不影响任何游戏状态。
       join 之前也允许发送（客户端刚连上即可先测量一次）。 */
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
      if (p.up && offersIds(p.offers).includes(msg.id)) {
        applyUpgrade(p, msg.id);
        p.pending--;
        if (p.pending > 0) {
          p.offers = rollOffers(p);
          p.rerolls = REROLL_MAX + ((p.gm && p.gm.reroll) || 0);   /* 每一轮三选一都有两次刷新 */
        } else { p.up = false; p.offers = { w: [], s: [] }; p.rerolls = 0; }
        effects.push({ k: 'pick', x: p.x, y: p.y, name: p.name });
      }
    } else if (msg.t === 'reroll') {
      if (p.up && p.rerolls > 0) {
        const was = offersIds(p.offers).join(',');
        /* 不得生成与上一轮完全相同的卡；无法抽到不同卡时保持原样；刷新一次同时更换上下两组 */
        for (let i = 0; i < 10; i++) {
          p.offers = rollOffers(p);
          if (offersIds(p.offers).join(',') !== was) break;
        }
        p.rerolls--;
        effects.push({ k: 'reroll', x: p.x, y: p.y });
      }
    } else if (msg.t === 'pause') {
      p.paused = !!msg.on;
      p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
      /* 取消暂停时兜底：若自身进度落后（关卡与房主不一致）则对齐房主，避免长期停留在上一关 */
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
          p.offers = { w: [], s: [] };
          p.intermission = host.intermission;
        }
      }
    } else if (msg.t === 'quit') {
      /* 主动退出本局一律按阵亡处理：倒地进入观战（队友清关后复活）；一命模式直接出局；
         场上无存活玩家时正常结算回基地——单人退出即立即结束本局 */
      if (phase === 'playing' && p.inGame && p.alive) {
        p.paused = false;
        p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
        p.hp = 0;
        p.alive = false;
        p.downs = (p.downs || 0) + 1;
        effects.push({ k: 'dead', x: p.x, y: p.y, id: p.id });
        checkRunOver();
      }
    } else if (msg.t === 'gearpick') {
      /* 装备交换：从掉落栏选择一件穿上，该槽旧件换下（未投保进入掉落栏，已投保进入 loose），可双向交换 */
      if (!p.intermission || p.gearTaken) return;
      const uid = String(msg.uid || '');
      const idx = p.gd.findIndex(g => g.uid === uid);
      if (idx < 0) return;
      const g = p.gd[idx];
      const def = GEAR[g.gid];
      if (!def) return;
      const slot = def.slot;
      const u = accounts.users[p.user];
      const old = p.gear[slot];
      if (old && old.gid) {
        if (u && u.insured && u.insured.includes(old.uid)) p.loose.push(cloneGear(old));
        else p.gd.push(Object.assign(cloneGear(old), { src: 'swap' }));
      }
      p.gear[slot] = cloneGear(g);
      p.gd.splice(idx, 1);
      recalcGear(p);
      effects.push({ k: 'gear', x: p.x, y: p.y, id: p.id, slot, gid: g.gid, q: g.q });
    } else if (msg.t === 'gearskip') {
      /* 仅关闭掉落栏，不修改装备；gd 内容在进入下一关时整栏丢弃 */
      p.gearTaken = true;
    } else if (msg.t === 'geardrop') {
      /* 局内清点：将当前装备放入掉落栏（不销毁，可再次拾取；已投保的进入 p.loose） */
      if (!p.intermission || p.gearTaken) return;
      const slot = String(msg.slot || '');
      if (!GEAR_SLOTS.includes(slot)) return;
      const old = p.gear[slot];
      if (!old || !old.gid) return;
      const u = accounts.users[p.user];
      if (u && u.insured && u.insured.includes(old.uid)) p.loose.push(cloneGear(old));
      else p.gd.push(Object.assign(cloneGear(old), { src: 'swap' }));
      p.gear[slot] = null;
      recalcGear(p);
    } else if (msg.t === 'next') {
      if (p.intermission && !p.up) { p.ready = true; advanceIfAllReady(); }
    } else if (msg.t === 'mode') {
      if (phase !== 'hub') return;
      const host = hostPlayer();
      if (!host || host.id !== p.id) { ws.send(JSON.stringify(hubMsg(ws))); return; }   /* 非房主拒绝 */
      const m = String(msg.mode || '');
      if (!MODES[m]) return;
      mode = m;
      /* 换模式时清掉互斥词条（rush 与狂潮互斥），其余保留 */
      if (mode === 'horde') curChallenges = curChallenges.filter(c => c !== 'rush');
      for (const q of players.values()) q.ready = false;   /* 房主换模式，所有人准备清零 */
      broadcastHub();
    } else if (msg.t === 'ch') {
      if (phase !== 'hub') return;
      const host = hostPlayer();
      if (!host || host.id !== p.id) { ws.send(JSON.stringify(hubMsg(ws))); return; }   /* 非房主只读 */
      const raw = Array.isArray(msg.list) ? msg.list : [];
      const seen = new Set();
      const list = [];
      for (const c of raw) {
        const id = String(c);
        if (!Object.prototype.hasOwnProperty.call(CHALLENGES, id)) continue;   /* 无法识别的词条跳过 */
        if (seen.has(id)) continue;
        if (mode === 'horde' && id === 'rush') continue;   /* rush 与狂潮互斥，后端拒绝并回落 */
        seen.add(id);
        list.push(id);
        if (list.length >= 3) break;   /* 最多勾 3 个 */
      }
      curChallenges = list;
      for (const q of players.values()) q.ready = false;   /* 房主换词条，所有人准备清零 */
      broadcastHub();
    } else if (msg.t === 'map') {
      if (phase !== 'hub') { try { ws.send(JSON.stringify({ t: 'map:err', msg: '现在不能换图' })); } catch (e) {} return; }
      const host = hostPlayer();
      if (!host || host.id !== p.id) { try { ws.send(JSON.stringify({ t: 'map:err', msg: '现在不能换图' })); } catch (e) {} return; }
      if (mode === 'horde') { try { ws.send(JSON.stringify({ t: 'map:err', msg: '狂潮固定从第 1 关开始' })); } catch (e) {} return; }
      const idx = Number(msg.idx);
      const u = ws.user ? accounts.users[ws.user] : null;
      const maps = u ? (u.maps || 1) : 1;
      if (!Number.isInteger(idx) || idx < 1 || idx > 5) { try { ws.send(JSON.stringify({ t: 'map:err', msg: '这张图还没解锁' })); } catch (e) {} return; }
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
      /* 仅接受自有键：使用 hasOwnProperty 拦截 '__proto__'/'constructor' 等原型链名称，
         否则 def 会取到 Object.prototype，def.price 非函数，导致消息处理回调抛出异常 */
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
    } else if (msg.t === 'gear:inv') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      sendGearInv(ws, u);
    } else if (msg.t === 'gear:wear') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearWear(u, String(msg.uid || ''));
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
    } else if (msg.t === 'gear:off') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearOff(u, String(msg.slot || ''));
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
    } else if (msg.t === 'gear:sell') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearSell(u, String(msg.uid || ''));
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
      sendMeta(ws);   /* 出售后晶核变化，刷新基地面板 */
    } else if (msg.t === 'gear:trash') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearTrash(u, String(msg.slot || ''));
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
    } else if (msg.t === 'gear:insure') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearInsure(u, String(msg.slot || ''), !!msg.on);
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
    } else if (msg.t === 'gear:reroll') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearReroll(u, String(msg.uid || ''));
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
      sendMeta(ws);   /* 洗练扣除晶核，刷新基地面板 */
    } else if (msg.t === 'gear:fuse') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearFuse(u, Array.isArray(msg.uids) ? msg.uids.map(String) : []);
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
    } else if (msg.t === 'gear:up') {
      if (phase !== 'hub') return;
      const u = ws.user ? accounts.users[ws.user] : null;
      if (!u) return;
      const r = gearUp(u, String(msg.uid || ''));
      if (r.err) { try { ws.send(JSON.stringify({ t: 'gear:err', msg: r.err })); } catch (e) {} return; }
      saveAccounts();
      sendGearInv(ws, u);
      sendMeta(ws);   /* 强化扣除晶核，刷新基地面板 */
    }
  }

  ws.on('close', () => {
    offerSent.delete(ws.id);
    hzSent.delete(ws.id);
    chSent.delete(ws.id);
    if (!ws.id || !players.has(ws.id)) return;
    if (sockets.get(ws.id) !== ws) return;   /* 该座位已被新连接接管 */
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
        /* 所有玩家离线且座位过期：将停留在 playing 的房间切回基地 */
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

/* 兜底：任何未捕获异常仅记录日志，避免将所有玩家断开连接 */
process.on('uncaughtException', (e) => {
  console.error('[uncaught]', (e && e.stack) || e);
});
process.on('unhandledRejection', (e) => {
  console.error('[unhandledRejection]', (e && e.stack) || e);
});
