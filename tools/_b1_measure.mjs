/* tools/_b1_measure.mjs —— B1 难度曲线测量（临时验证工具，可删除）
 * 用法：node tools/_b1_measure.mjs <port=8800> <label=run> [maxStage=30]
 * 连接 2 个 autopilot 机器人 + 1 个探针，自动清怪/选卡/下一关，推进至 maxStage。
 * 记录目标关卡的小兵(0)/蛮兵(1)/酸液(3)血量、玩家受击失血、每 tick 广播字节、单关耗时；
 * 结束时读服务端 /perf 的 tick p50/p99。
 */
import WS from 'ws';

const PORT = Number(process.argv[2] || 8800);
const LABEL = process.argv[3] || 'run';
const MAX_STAGE = Number(process.argv[4] || 30);
const URL = `ws://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TARGETS = [1, 5, 6, 10, 15, 20, 25, 30];
const TNAME = { 0: 'grunt', 1: 'brute', 3: 'spitter' };

function connect(name, token) {
  return new Promise((resolve, reject) => {
    const ws = new WS(URL);
    ws.box = { id: 0 };
    const t = setTimeout(() => { try { ws.terminate(); } catch {} reject(new Error(name + ' timeout')); }, 8000);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
    ws.on('message', (buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.t === 'welcome') { ws.box.id = m.id; clearTimeout(t); resolve(ws); }
    });
    ws.on('error', reject);
  });
}

function autopilot(ws, m) {
  const me = (m.p || []).find((p) => p.i === ws.box.id);
  if (!me) return;
  if (me.up && me.of && me.of.length) { ws.send(JSON.stringify({ t: 'upgrade', id: me.of[0].id })); return; }
  if (me.im && !me.up) { if (!me.rdy) ws.send(JSON.stringify({ t: 'next' })); return; }
  let bx = null, bd = Infinity;
  for (const mo of m.m || []) {
    const dx = mo.x - me.x, dy = mo.y - me.y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; bx = [dx, dy]; }
  }
  if (bx) { const d = Math.hypot(bx[0], bx[1]) || 1; ws.send(JSON.stringify({ t: 'input', dx: bx[0] / d, dy: bx[1] / d })); }
}

async function main() {
  const bots = [];
  for (let i = 0; i < 2; i++) {
    const ws = await connect('mebot' + i, 'b1-token-' + LABEL + '-' + i);
    ws.on('message', (buf) => { let m; try { m = JSON.parse(buf.toString()); } catch { return; } if (m.t === 'state') autopilot(ws, m); });
    bots.push(ws);
  }

  const probe = await connect('probe', 'b1-token-' + LABEL + '-probe');
  const data = {
    hp: {},        // stage -> { grunt: Set, brute: Set, spitter: Set }
    hits: [],      // hp 正数掉落（即一次受击）
    bytes: [],     // 每个 state 帧的字节数
    stageEntry: {}, // stage -> 首次见到的时间戳(ms)
  };
  let prevHp = -1, prevAlive = true, curStage = 0;
  probe.on('message', (buf) => {
    data.bytes.push(buf.length);
    let m; try { m = JSON.parse(buf.toString()); } catch { return; }
    if (m.t !== 'state') return;
    const me = (m.p || []).find((p) => p.i === probe.box.id);
    if (!me) return;
    autopilot(probe, m);
    const st = me.st;
    if (st !== curStage) { curStage = st; if (!data.stageEntry[st]) data.stageEntry[st] = Date.now(); }
    if (TARGETS.includes(st)) {
      if (!data.hp[st]) data.hp[st] = { grunt: new Set(), brute: new Set(), spitter: new Set() };
      for (const mo of m.m || []) {
        if (mo.type === 0) data.hp[st].grunt.add(mo.mh);
        else if (mo.type === 1) data.hp[st].brute.add(mo.mh);
        else if (mo.type === 3) data.hp[st].spitter.add(mo.mh);
      }
    }
    if (prevHp >= 0 && prevAlive && me.a && me.h < prevHp) data.hits.push(prevHp - me.h);
    prevHp = me.h; prevAlive = !!me.a;
  });

  const t0 = Date.now();
  console.log('[' + LABEL + '] 开测，目标第 ' + MAX_STAGE + ' 关…');
  while (true) {
    await sleep(3000);
    const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
    console.log('[' + LABEL + '] t=' + elapsed + 's 当前第 ' + curStage + ' 关');
    if (curStage >= MAX_STAGE) break;
    if (Date.now() - t0 > 25 * 60 * 1000) { console.log('[' + LABEL + '] 超 25 分钟，停在第 ' + curStage + ' 关'); break; }
  }

  let perf = null;
  try { perf = await (await fetch(`http://127.0.0.1:${PORT}/perf`)).json(); } catch { perf = null; }

  console.log('\n========== ' + LABEL + ' 测量结果 ==========');
  for (const st of TARGETS) {
    if (!data.hp[st]) continue;
    const h = data.hp[st];
    const g = h.grunt.size ? [...h.grunt].join('/') : '-';
    const b = h.brute.size ? [...h.brute].join('/') : '-';
    const s = h.spitter.size ? [...h.spitter].join('/') : '-';
    console.log(`第${st}关  血量 grunt=${g} brute=${b} spitter=${s}`);
  }
  console.log('---- 单关耗时(ms) ----');
  const keys = Object.keys(data.stageEntry).map(Number).sort((a, b) => a - b);
  for (let i = 0; i < keys.length; i++) {
    const st = keys[i];
    if (!TARGETS.includes(st)) continue;
    const nxt = keys[i + 1];
    const dur = nxt ? data.stageEntry[nxt] - data.stageEntry[st] : null;
    console.log(`第${st}关 ${dur != null ? dur + ' ms' : '(末关无后继)'}`);
  }
  if (data.hits.length) {
    const sorted = data.hits.slice().sort((a, b) => a - b);
    const uniq = [...new Set(sorted)];
    console.log('---- 玩家挨打掉血(观测到的 hp 掉落，去重) ----');
    console.log('去重值: ' + uniq.join(', '));
    console.log('最小: ' + sorted[0] + '  最大: ' + sorted[sorted.length - 1] + '  次数: ' + sorted.length);
  }
  const avgBytes = data.bytes.length ? Math.round(data.bytes.reduce((a, b) => a + b, 0) / data.bytes.length) : 0;
  console.log('---- 广播 ----');
  console.log('每 tick 广播字节(均值): ' + avgBytes + ' B');
  if (perf && perf.enabled) {
    console.log('tick p50: ' + perf.p50 + ' ms  p99: ' + perf.p99 + ' ms  max: ' + perf.max + ' ms  n=' + perf.n);
  } else {
    console.log('tick p50/p99: 无(服务端没开 PERF=1)');
  }
  console.log('==============================\n');

  for (const ws of bots) { try { ws.terminate(); } catch {} }
  try { probe.terminate(); } catch {}
  process.exit(0);
}

main().catch((e) => { console.error('测量失败: ' + (e && e.message ? e.message : e)); process.exit(1); });
