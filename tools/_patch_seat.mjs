import fs from 'node:fs';

const f = new URL('../server.mjs', import.meta.url);
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`count ${n} :: ${a.slice(0, 60)}`);
  s = s.replace(a, b);
}

/* 座位表：断开后把角色存起来，同一浏览器回来还是原来那个 */
rep(
  `let hostId = null;               /* 房主＝第一个进来的人，关卡进度跟着他走 */`,
  `let hostId = null;               /* 房主＝第一个进来的人，关卡进度跟着他走 */
const SEAT_TTL = 10 * 60 * 1000; /* 断线后角色留 10 分钟，回来还是原来那个 */
const seats = new Map();         /* token -> { p, wasHost, at } */`);

/* 新角色记下 token */
rep(
  `      const id = seq++;
      const p = makePlayer(id, msg.name);`,
  `      const id = seq++;
      const p = makePlayer(id, msg.name);
      p.token = token;`);

/* join 时先看有没有旧座位 */
rep(
  `    if (msg.t === 'join') {
      if (ws.id && players.has(ws.id)) {`,
  `    if (msg.t === 'join') {
      const token = String(msg.token || '').slice(0, 64);
      const seat = token ? seats.get(token) : null;
      if (seat && seat.p) {
        seats.delete(token);
        if (ws.id && players.has(ws.id) && sockets.get(ws.id) === ws) {
          const old = players.get(ws.id);
          players.delete(ws.id);
          sockets.delete(ws.id);
          effects.push({ k: 'left', name: old.name });
        }
        const p = seat.p;
        p.name = String(msg.name || p.name).slice(0, 12);
        p.paused = false; p.dirx = 0; p.diry = 0; p.vx = 0; p.vy = 0;
        players.set(p.id, p);
        sockets.set(p.id, ws);
        ws.id = p.id;
        const host = hostPlayer();
        if (seat.wasHost && (!host || host === p || p.stage >= host.stage)) {
          hostId = p.id;
        } else if (host && host !== p) {
          p.stage = host.stage;
          p.stageKills = host.stageKills;
          p.stageNeed = host.stageNeed;
          if (host.intermission) { p.intermission = true; p.up = false; p.offers = []; p.ready = false; }
        }
        ws.send(JSON.stringify({ t: 'welcome', id: p.id, world: WORLD_R, resumed: 1 }));
        effects.push({ k: 'join', name: p.name, x: p.x, y: p.y });
        return;
      }
      if (ws.id && players.has(ws.id)) {`);

/* 断线：把角色放进座位表，别直接扔掉 */
rep(
  `  ws.on('close', () => {
    if (ws.id && players.has(ws.id)) {
      const p = players.get(ws.id);
      players.delete(ws.id);
      sockets.delete(ws.id);
      if (ws.id === hostId) { hostId = null; hostPlayer(); }
      effects.push({ k: 'left', name: p.name });
      if (players.size === 0) resetWorld();
    }
  });`,
  `  ws.on('close', () => {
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
      }, SEAT_TTL);
    }
    if (wasHost) { hostId = null; hostPlayer(); }
    if (players.size === 0) resetWorld();
  });`);

fs.writeFileSync(f, s, 'utf8');
console.log('server patched');
