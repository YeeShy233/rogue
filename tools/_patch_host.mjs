import fs from 'node:fs';

const file = new URL('../server.mjs', import.meta.url);
let s = fs.readFileSync(file, 'utf8');

function rep(a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`match count ${n} for: ${a.slice(0, 60)}`);
  s = s.replace(a, b);
}

/* 1. 房主 */
rep(
`let waveStage = 0, waveLeft = 0; /* 每关固定的出怪额度 */`,
`let waveStage = 0, waveLeft = 0; /* 每关固定的出怪额度 */
let hostId = null;               /* 房主＝第一个进来的人，关卡进度跟着他走 */
function hostPlayer() {
  const h = hostId !== null ? players.get(hostId) : null;
  if (h) return h;
  for (const p of players.values()) { hostId = p.id; return p; }
  hostId = null;
  return null;
}`);

/* 2. 关卡额度按房主关卡计算，换关时清场 */
rep(
`function ensureWave() {
  const st = Math.max(1, Math.ceil(avgStage()));
  if (waveStage === st) return;
  waveStage = st;
  waveLeft = stageIsBoss(st) ? 0 : stageNeedFor(st);
}`,
`function ensureWave(st) {
  if (waveStage === st) return;
  waveStage = st;
  waveLeft = stageIsBoss(st) ? 0 : stageNeedFor(st);
  monsters = []; mbullets = [];
}`);

/* 3. player 加 ready 标记 */
rep(
`    stage: 1, stageKills: 0, stageNeed: stageNeedFor(1),`,
`    stage: 1, stageKills: 0, stageNeed: stageNeedFor(1), ready: false,`);

/* 4. 结算时清场 */
rep(
`function clearStage(p) {
  if (p.intermission) return;
  p.clearT = 0;`,
`function clearStage(p) {
  if (p.intermission) return;
  monsters = []; mbullets = [];   /* 结算这一刻场上清干净，别带着怪进选卡 */
  p.ready = false;
  p.clearT = 0;`);

/* 5. 换关：所有玩家确认后共同进入 */
rep(
`function nextStage(p) {
  p.stage++;
  p.stageKills = 0;
  p.stageNeed = stageNeedFor(p.stage);
  p.intermission = false;
  p.clearT = 0;
  p.pending = 0;
  p.pendingTotal = 0;
  p.up = false; p.offers = [];
  effects.push({ k: 'stage', x: p.x, y: p.y, id: p.id, stage: p.stage });
}`,
`function advanceTo(p, stage) {
  p.stage = stage;
  p.stageKills = 0;
  p.stageNeed = stageNeedFor(stage);
  p.intermission = false;
  p.clearT = 0;
  p.ready = false;
  p.pending = 0;
  p.pendingTotal = 0;
  p.up = false; p.offers = [];
  effects.push({ k: 'stage', x: p.x, y: p.y, id: p.id, stage: p.stage });
}

/* 下一关要屋里所有人都点过「进入下一关」才放行 */
function advanceIfAllReady() {
  const list = [...players.values()].filter(p => !p.paused);
  if (!list.length) return;
  if (!list.every(p => p.intermission && !p.up && p.ready)) return;
  const host = hostPlayer() || list[0];
  const target = host.stage + 1;
  for (const p of list) advanceTo(p, Math.max(p.stage + 1, target));
}`);

/* 6. 击杀进度仅以房主为准 */
rep(
`  if (m.kind === 'boss') {
    effects.push({ k: 'boom', x: m.x, y: m.y, big: true, boss: true });
    for (let i = 0; i < 14; i++) orbs.push({ x: m.x + rnd(-40, 40), y: m.y + rnd(-40, 40), v: 4, id: seq++ });
    for (const pp of players.values()) {
      if (pp.intermission || pp.paused) continue;
      if (stageIsBoss(pp.stage)) { pp.stageKills = pp.stageNeed; if (pp.clearT <= 0) pp.clearT = STAGE_SETTLE; }
    }
    return;
  }`,
`  if (m.kind === 'boss') {
    effects.push({ k: 'boom', x: m.x, y: m.y, big: true, boss: true });
    for (let i = 0; i < 14; i++) orbs.push({ x: m.x + rnd(-40, 40), y: m.y + rnd(-40, 40), v: 4, id: seq++ });
    const host = hostPlayer();
    for (const pp of players.values()) {
      if (pp.paused || pp.intermission) continue;
      if (host) { pp.stage = host.stage; pp.stageNeed = host.stageNeed; }
      if (stageIsBoss(pp.stage)) { pp.stageKills = pp.stageNeed; if (pp.clearT <= 0) pp.clearT = STAGE_SETTLE; }
    }
    return;
  }`);

rep(
`  if (!stageIsBoss(p.stage)) {
    /* 多人同关时进度共享：谁打死的都算在还留在这一关的人头上，免得有人卡在 3/10 永远等不到结算 */
    for (const pp of players.values()) {
      if (pp.intermission || pp.paused) continue;
      if (pp.stage !== p.stage) continue;
      if (pp.stageKills < pp.stageNeed) pp.stageKills++;
      if (pp.stageKills >= pp.stageNeed && pp.clearT <= 0) pp.clearT = STAGE_SETTLE;
    }
  }`,
`  /* 进度只记在房主身上：其他人跟着他的关卡和计数，谁打死的都算同一份进度 */
  const host = hostPlayer();
  if (host && !stageIsBoss(host.stage)) {
    if (host.stageKills < host.stageNeed) host.stageKills++;
    for (const pp of players.values()) {
      if (pp === host || pp.paused || pp.intermission) continue;
      pp.stage = host.stage;
      pp.stageNeed = host.stageNeed;
      pp.stageKills = host.stageKills;
    }
    if (host.stageKills >= host.stageNeed) {
      for (const pp of players.values()) {
        if (pp.paused || pp.intermission) continue;
        if (pp.stage !== host.stage) continue;
        if (pp.clearT <= 0) pp.clearT = STAGE_SETTLE;
      }
    }
  }`);

/* 7. tick 内按房主关卡刷怪并补充缺额 */
rep(
`  ensureWave();
  if (waveLeft > 0 && monsters.length < monsterTarget()) { spawnMonster(); waveLeft--; }`,
`  const host = hostPlayer();
  if (host) ensureWave(host.stage);
  if (host && waveLeft > 0 && monsters.length < monsterTarget()) { spawnMonster(); waveLeft--; }`);

rep(
`  if (waveLeft <= 0 && monsters.length === 0 && !stageIsBoss(waveStage)) {
    for (const p of players.values()) {
      if (p.intermission || p.paused) continue;
      if (p.stage !== waveStage) continue;
      if (p.stageKills < p.stageNeed) p.stageKills = p.stageNeed;
      if (p.clearT <= 0) p.clearT = STAGE_SETTLE;
    }
  }`,
`  if (host && waveLeft <= 0 && monsters.length === 0 && !stageIsBoss(host.stage)) {
    if (host.stageKills < host.stageNeed) host.stageKills = host.stageNeed;
    for (const p of players.values()) {
      if (p.paused || p.intermission) continue;
      if (p.stage !== host.stage) continue;
      if (p.clearT <= 0) p.clearT = STAGE_SETTLE;
    }
  }`);

/* 8. 新玩家加入后跟随房主进度 */
rep(
`      players.set(id, p);
      sockets.set(id, ws);`,
`      players.set(id, p);
      sockets.set(id, ws);
      const hp0 = hostPlayer();
      if (hp0 && hp0 !== p) {
        p.stage = hp0.stage;
        p.stageKills = hp0.stageKills;
        p.stageNeed = hp0.stageNeed;
        if (hp0.intermission) { p.intermission = true; p.ready = false; p.up = false; p.offers = []; }
      }`);

/* 9. 房主离开后移交 */
rep(
`      players.delete(ws.id);
      sockets.delete(ws.id);`,
`      players.delete(ws.id);
      sockets.delete(ws.id);
      if (ws.id === hostId) { hostId = null; hostPlayer(); }`);

/* 10. 「进入下一关」改成投票 */
rep(
`    } else if (msg.t === 'next') {
      if (p.intermission && !p.up) nextStage(p);
    }`,
`    } else if (msg.t === 'next') {
      if (p.intermission && !p.up) { p.ready = true; advanceIfAllReady(); }
    }`);

/* 11. 快照带房主标记 */
rep(
`      bs: stageIsBoss(p.stage) ? 1 : 0,`,
`      bs: stageIsBoss(p.stage) ? 1 : 0, hd: p.id === hostId ? 1 : 0,
      rdy: p.ready ? 1 : 0,`);

fs.writeFileSync(file, s, 'utf8');
console.log('patched');
