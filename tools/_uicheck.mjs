/* _uicheck.mjs - 用无头 Edge + CDP 做「点击命中」检查
 *
 * 起因：暂停面板 #pausebox 整层 pointer-events:none，把里面的「退出本局」按钮
 * 一起穿透了，点下去等于点空气。代码看着没错、DOM 也都在，只有真点才知道坏。
 * 这里不登录、不打游戏，只问浏览器一句「这个像素上最上层是谁」——
 * 也就是 document.elementFromPoint(按钮中心)，返回值不是按钮就说明点不到。
 *
 * 用法：node tools/_uicheck.mjs [url]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const URL = process.argv[2] || 'http://127.0.0.1:8731/';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), 'uicheck-'));

const VIEWS = [
  { name: 'desktop 1280x800', w: 1280, h: 800, mobile: false },
  { name: 'phone 375x740', w: 375, h: 740, mobile: true },
];

/* 在页面里跑：把暂停面板强行显示出来，问每个按钮中心点上最上层是哪个元素 */
const PROBE = `(() => {
  const out = [];
  const box = document.getElementById('pausebox');
  const had = box ? box.classList.contains('hidden') : null;
  if (box) box.classList.remove('hidden');
  const ids = ['quitbtn', 'pausebtn', 'setbtn', 'sharebtn', 'rerollBtn', 'resumeBtn', 'nextbtn'];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) { out.push({ id, missing: true }); continue; }
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) { out.push({ id, hidden: true }); continue; }
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    const hit = top === el || (top && el.contains(top));
    out.push({ id, hit, top: top ? (top.id || top.tagName.toLowerCase() + '.' + (top.className || '')) : null });
  }
  if (box && had) box.classList.add('hidden');
  return { ver: document.getElementById('ver') ? document.getElementById('ver').textContent : null,
           canvas: !!document.getElementById('game'), buttons: out };
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cdpTargets() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) { /* 还没起来 */ }
    await sleep(500);
  }
  throw new Error('CDP 端口没起来');
}

const child = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
  '--window-size=1280,800', 'about:blank',
], { stdio: 'ignore' });

let ws;
try {
  const page = await cdpTargets();
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

  let id = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');

  for (const v of VIEWS) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: v.w, height: v.h, deviceScaleFactor: 1, mobile: v.mobile,
    });
    await send('Page.navigate', { url: URL });
    await sleep(2500);   /* 等 game.js 起来并 connect() */
    const r = await send('Runtime.evaluate', { expression: PROBE, returnByValue: true, awaitPromise: false });
    const val = r.result && r.result.result && r.result.result.value;
    console.log(`\n== ${v.name} ==`);
    if (!val) { console.log('  探测失败', JSON.stringify(r).slice(0, 300)); continue; }
    console.log(`  版本 ${val.ver}  canvas ${val.canvas}`);
    for (const b of val.buttons) {
      const mark = b.missing ? '没有这个元素' : b.hidden ? '当前不可见（正常，未进局）' : (b.hit ? '可点击 OK' : `点不到，最上层是 ${b.top}`);
      console.log(`  ${b.id.padEnd(11)} ${mark}`);
    }
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result && shot.result.data) {
      const { writeFileSync } = await import('node:fs');
      writeFileSync(join(profile, `shot-${v.w}.png`), Buffer.from(shot.result.data, 'base64'));
      console.log(`  截图 ${join(profile, `shot-${v.w}.png`)}`);
    }
  }
} finally {
  if (ws) ws.close();
  child.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 锁住就留着 */ }
}
