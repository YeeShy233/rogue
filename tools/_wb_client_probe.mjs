/* _wb_client_probe.mjs —— 用最小 DOM 桩在 Node 里把 public/game.js 真跑一遍。
 * 不是测试框架，就为了在没人开浏览器的时候验证：
 *   房间人数 / ping 显示 / 帧率开关 / 静音持久化 / 断线重连退避 / 错误上报 / 摇杆输入
 * 用法：node tools/_wb_client_probe.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'public', 'game.js');
const TOUCH = process.env.PROBE_TOUCH === '1';
console.log(TOUCH ? '--- 触屏设备模式 ---' : '--- 桌面模式 ---');

let fails = 0;
function check(name, cond, extra) {
  const mark = cond ? 'PASS' : 'FAIL';
  if (!cond) fails++;
  console.log(`${mark}  ${name}${extra ? '  -> ' + extra : ''}`);
}

/* ---------------- 假 DOM ---------------- */
const ctxStub = new Proxy({}, {
  get(t, k) {
    if (k === 'canvas') return { width: 0, height: 0 };
    if (k in t) return t[k];
    const fn = () => ({ addColorStop() {}, width: 10 });
    t[k] = fn;
    return fn;
  },
  set(t, k, v) { t[k] = v; return true; },
});

const els = new Map();
function el(id) {
  const e = {
    id, textContent: '', innerHTML: '', value: '', disabled: false, style: {},
    width: 0, height: 0, onclick: null,
    classList: {
      s: new Set(),
      add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); },
      toggle(c, on) { if (on === undefined) { this.s.has(c) ? this.s.delete(c) : this.s.add(c); } else if (on) this.s.add(c); else this.s.delete(c); },
      contains(c) { return this.s.has(c); },
    },
    addEventListener() {}, removeEventListener() {},
    appendChild() {}, removeChild() {}, select() {}, setSelectionRange() {},
    focus() {}, blur() {}, setAttribute() {}, closest() { return null; },
    getContext() { return ctxStub; },
  };
  return e;
}
function get(id) {
  if (!els.has(id)) els.set(id, el(id));
  return els.get(id);
}

const handlers = { window: {}, document: {} };
const timers = [];
let rafCb = null;
let clock = 1000;

const sent = [];
class FakeWS {
  constructor(url) { this.url = url; this.readyState = 0; FakeWS.last = this; }
  send(s) { sent.push(s); }
  close() { this.readyState = 3; if (this.onclose) this.onclose(); }
  /* 测试侧推门 */
  _open() { this.readyState = 1; if (this.onopen) this.onopen(); }
  _recv(obj) { if (this.onmessage) this.onmessage({ data: JSON.stringify(obj) }); }
}

const sfxLog = [];
const store = new Map();
const beacons = [];

const sandbox = {
  console,
  Math, Date, JSON, Set, Map, Array, Object, Number, String, Boolean, isNaN, parseInt, parseFloat,
  URLSearchParams, URL, Promise, Error, RegExp, encodeURIComponent, decodeURIComponent,
  setTimeout(fn, ms) { timers.push({ fn, ms: ms || 0 }); return timers.length; },
  clearTimeout(id) { if (timers[id - 1]) timers[id - 1].fn = null; },
  requestAnimationFrame(fn) { rafCb = fn; return 1; },
  WebSocket: FakeWS,
  performance: { now: () => clock },
  location: { protocol: 'http:', host: '127.0.0.1:8741', origin: 'http://127.0.0.1:8741', pathname: '/', search: '?auto=tester', href: 'http://127.0.0.1:8741/?auto=tester' },
  navigator: { maxTouchPoints: TOUCH ? 5 : 0, userAgent: 'probe', clipboard: null, sendBeacon: (u, b) => { beacons.push({ u, b }); return true; } },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  },
  fetch: (u, o) => { beacons.push({ u, b: o && o.body }); return Promise.resolve({ ok: true }); },
  matchMedia: () => ({ matches: TOUCH }),
  document: {
    getElementById: get,
    createElement: () => el('tmp'),
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    addEventListener(ev, fn) { (handlers.document[ev] = handlers.document[ev] || []).push(fn); },
  },
};
sandbox.window = sandbox;
sandbox.window.innerWidth = 390;
sandbox.window.innerHeight = 844;
sandbox.window.devicePixelRatio = 2;
sandbox.document.body = {
  _cls: new Set(),
  classList: {
    add: function (c) { sandbox.document.body._cls.add(c); },
    remove: function (c) { sandbox.document.body._cls.delete(c); },
    toggle: function () {}, contains: function (c) { return sandbox.document.body._cls.has(c); },
  },
};
sandbox.window.addEventListener = (ev, fn) => { (handlers.window[ev] = handlers.window[ev] || []).push(fn); };
sandbox.window.SFX = {
  init() {}, play(n) { sfxLog.push(n); },
  setMuted(v) { this._m = !!v; sfxLog.push('mute:' + !!v); },
  isMuted() { return !!this._m; },
};
sandbox.globalThis = sandbox;

const code = fs.readFileSync(SRC, 'utf8');
/* index.html 里这几个元素出生就带 class="hidden"，桩也得先摆成那样 */
['fps', 'reconnect', 'rotatetip', 'stick'].forEach((id) => get(id).classList.add('hidden'));
vm.createContext(sandbox);
try {
  vm.runInContext(code, sandbox, { filename: 'game.js' });
} catch (e) {
  console.log('FAIL  game.js 载入即抛异常: ' + e.message);
  process.exit(1);
}
console.log('PASS  game.js 载入无异常');

function frame(n = 1, step = 16) {
  for (let i = 0; i < n; i++) { clock += step; if (rafCb) rafCb(clock); }
}
function fire(ev, payload) { (handlers.window[ev] || []).forEach((f) => f(payload)); }
function flushTimers(maxMs = 100000) {
  let guard = 0;
  while (guard++ < 50) {
    const idx = timers.findIndex((t) => t.fn && t.ms <= maxMs);
    if (idx < 0) return;
    const t = timers[idx];
    timers[idx] = { fn: null, ms: t.ms };
    t.fn();
  }
}

/* ---------------- 进战场 ---------------- */
frame(2);
/* ?auto=tester 会在 250ms 后自动 join，这里手动把定时器推进去 */
flushTimers(250);
const ws = FakeWS.last;
check('boot 后建立了 WebSocket 连接', !!ws, ws && ws.url);
ws._open();
check('onopen 发出 join', sent.length === 1 && JSON.parse(sent[0]).t === 'join');

ws._recv({ t: 'welcome', id: 1, world: 1600 });
const state = {
  t: 'state', tick: 1,
  p: [{
    i: 1, n: 'tester', x: 100, y: 100, h: 90, mh: 100, e: 0, ne: 10, lv: 3, a: 1, up: 0, of: [],
    k: 7, f: 0, d: 12, s: 250, rg: 280, cr: 0.1, at: 1, ct: 0, st: 2, sk: 3, skn: 12,
    im: 0, pd: 0, pdt: 0, wp: {}, rr: 0, pz: 0, bs: 0,
  }],
  m: [], o: [], mbs: [], pr: [], ef: [],
};
ws._recv(state);
frame(12);
check('HUD 显示房间人数', get('roomtxt').textContent === '房间 1 人', get('roomtxt').textContent);
check('roster 列出玩家名', get('roster').innerHTML.includes('tester'));

/* ---------------- ping ---------------- */
const pingMsg = sent.find((m) => JSON.parse(m).t === 'ping');
check('客户端每秒发 ping', !!pingMsg);
ws._recv({ t: 'pong', ts: Date.now() - 57 });
check('pong 后 HUD 显示延迟', /ping \d+ms/.test(get('pingtxt').textContent), get('pingtxt').textContent);

/* ---------------- 帧率开关 ---------------- */
frame(40);
check('默认不显示帧率', get('fps').classList.contains('hidden'));
fire('keydown', { code: 'KeyF' });
check('按 F 打开帧率显示', !get('fps').classList.contains('hidden'));
frame(40);
check('帧率数值刷新', /\d+ fps/.test(get('fps').textContent), get('fps').textContent);

/* ---------------- 静音 ---------------- */
fire('keydown', { code: 'KeyM' });
check('按 M 静音', sandbox.window.SFX.isMuted() === true);
check('静音写入 localStorage', store.get('rogue.muted') === '1');
fire('keydown', { code: 'KeyM' });
check('再按 M 恢复声音', sandbox.window.SFX.isMuted() === false && store.get('rogue.muted') === '0');

/* ---------------- 断线重连 ---------------- */
const before = timers.length;
ws.close();
const re = timers.slice(before).find((t) => t.fn && t.ms >= 900);
check('断线后安排了重连定时器', !!re, re ? re.ms + 'ms' : '没安排');
check('重连遮罩出现', !get('reconnect').classList.contains('hidden'));
check('遮罩给了第几次与等待秒数', /第 1 次/.test(get('reconnecttry').textContent), get('reconnecttry').textContent);
if (re) { re.fn(); }
const ws2 = FakeWS.last;
check('重连换了新连接', ws2 && ws2 !== ws);
ws2._open();
check('重连后带原昵称 join', JSON.parse(sent[sent.length - 1]).t === 'join' && JSON.parse(sent[sent.length - 1]).name === 'tester', sent[sent.length - 1]);
ws2._recv({ t: 'welcome', id: 2, world: 1600 });
check('重连成功遮罩消失', get('reconnect').classList.contains('hidden'));

/* ---------------- 摇杆 ---------------- */
const docFire = (ev, p) => (handlers.document[ev] || []).forEach((f) => f(p));
ws2._recv({ ...state, p: [{ ...state.p[0], i: 2 }] });
frame(4);

function lastInput(fromIdx) {
  return sent.slice(fromIdx).map((m) => JSON.parse(m)).filter((m) => m.t === 'input').pop();
}

if (TOUCH) {
  check('触屏设备给 body 打了 touch 标记', sandbox.document.body._cls.has('touch'));
  check('窄屏竖屏给转屏提示', !get('rotatetip').classList.contains('hidden'));
  const pd = { clientX: 90, clientY: 700, pointerId: 7, target: { closest: () => null }, cancelable: true, preventDefault() {} };
  docFire('pointerdown', pd);
  check('按下后摇杆显示出来', !get('stick').classList.contains('hidden'));

  let mark = sent.length;
  docFire('pointermove', { ...pd, clientY: 790 });
  frame(8);
  const down = lastInput(mark);
  check('向下推产生 input（协议仍只有 dx/dy）', !!down && down.dx === 0 && down.dy > 0.9, JSON.stringify(down));
  check('input 消息没有多余字段', down && Object.keys(down).sort().join(',') === 'dx,dy,t', down && Object.keys(down).join(','));

  mark = sent.length;
  docFire('pointermove', { ...pd, clientX: 170 });
  frame(8);
  const right = lastInput(mark);
  check('向右推 dx>0', !!right && right.dx > 0.9, JSON.stringify(right));

  docFire('pointerup', pd);
  check('松手摇杆隐藏', get('stick').classList.contains('hidden'));
  mark = sent.length;
  frame(8);
  const idle = lastInput(mark);
  check('松手后不再输出方向', !idle || (idle.dx === 0 && idle.dy === 0), JSON.stringify(idle));
} else {
  docFire('pointerdown', { clientX: 90, clientY: 700, pointerId: 7, target: { closest: () => null }, cancelable: true, preventDefault() {} });
  check('桌面端不出现摇杆', get('stick').classList.contains('hidden'));
  check('桌面端不显示转屏提示', get('rotatetip').classList.contains('hidden'));
  const mark = sent.length;
  frame(8);
  const idle = lastInput(mark);
  check('桌面端没有指针输入时不动', !idle || (idle.dx === 0 && idle.dy === 0), JSON.stringify(idle));
}

/* ---------------- 200 怪压测（只看会不会炸、actor 复用数组有没有越界） ---------------- */
const many = [];
for (let i = 0; i < 200; i++) {
  many.push({ i: 1000 + i, x: (i * 37) % 1600, y: (i * 91) % 1600, hp: 30, mh: 30, type: i % 7 === 0 ? 2 : (i % 5 === 0 ? 3 : (i % 3 === 0 ? 1 : 0)), nm: '', f: 0 });
}
ws2._recv({ ...state, p: [{ ...state.p[0], i: 2 }], m: many });
const t0 = Date.now();
frame(120);
check('同屏 200 怪连续 120 帧渲染不抛异常', true, (Date.now() - t0) + 'ms（Node 空 canvas 桩，不代表真机帧率）');

/* ---------------- 错误上报 ---------------- */
fire('error', { message: 'probe boom', filename: 'game.js', lineno: 42 });
const beacon = beacons.find((b) => b.u === '/client-log');
check('window.onerror 上报到 /client-log', !!beacon);
if (beacon) {
  const body = JSON.parse(beacon.b);
  check('上报里有版本号和原因', body.v === 'v0.6.0' && body.msg === 'probe boom', JSON.stringify(body).slice(0, 90));
}

console.log('');
console.log(fails === 0 ? `全部通过` : `${fails} 项失败`);
process.exit(fails === 0 ? 0 : 1);
