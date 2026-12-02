/* _t11_bag.mjs - 验收 12.11 + 12.14：存档补默认 / 带出 / 失利全丢 / 库满 / 穿卸出售 / 回保 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabConst(name) { const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm')); if (!m) throw new Error('const ' + name); return m[0]; }
function grabBlock(decl) { const lines = src.split('\n'); let s = -1; for (let i = 0; i < lines.length; i++) if (lines[i].startsWith(decl + ' =')) { s = i; break; } const out = []; for (let i = s; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; } return out.join('\n'); }
function grabFunc(name) { const idx = src.search(new RegExp('function ' + name + '\\b')); if (idx < 0) throw new Error('func ' + name); let i = src.indexOf('{', idx), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } } return src.slice(idx, i + 1); }

const code = `
var effects = [];
var mode = 'standard';
const MODES = { standard: { mul: 1.0 }, horde: { mul: 1.3 }, onelife: { mul: 1.5 } };
var accounts = { users: {} };
const players = new Map();
const sockets = new Map();
function saveAccounts() {}
function backToHub() {}
function sendMeta() {}
${grabConst('GEAR_SLOTS')}
${grabConst('BAG_CAP')}
${grabConst('INS_DELAY')}
${grabConst('QUAL_PRICE')}
${grabBlock('const GEAR')}
${grabFunc('claimInsurance')}
${grabFunc('gearWear')}
${grabFunc('gearOff')}
${grabFunc('gearSell')}
${grabFunc('gearInsure')}
${grabFunc('settleRun')}
__api = { settleRun, claimInsurance, gearWear, gearOff, gearSell, gearInsure, accounts, players, setMode: (m) => { mode = m; } };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { settleRun, claimInsurance, gearWear, gearOff, gearSell, gearInsure, accounts, players, setMode } = ctx.__api;

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

/* 老账号字段补全（loadAccounts 文本断言） */
check('loadAccounts 补 bag/worn/gearSeq/insured/claims', ['u.bag = u.bag || []', 'u.worn = u.worn || {}', 'u.gearSeq = u.gearSeq || 0', 'u.insured = u.insured || []', 'u.claims = u.claims || []'].every(s => src.includes(s)));

function mkU() { return { cores: 0, totalCores: 0, runs: 0, bestStage: 0, bestKills: 0, clears: 0, bag: [], worn: {}, gearSeq: 0, insured: [], claims: [], maps: 1 }; }
function mkP(gear) { return { id: 'p1', user: 'u1', inGame: true, stage: 5, bossKills: 1, kills: 20, downs: 0, gear: gear || { head: null, chest: null, boots: null, neck: null, gloves: null, relic: null }, loose: [], gm: { core: 0 } }; }

// 1. 胜利带出
{
  const u = mkU();
  accounts.users.u1 = u;
  players.set('p1', mkP({ head: { uid: 'g1', gid: 'g_head_lava', q: 'blue' }, chest: null, boots: null, neck: null, gloves: null, relic: null }));
  settleRun(true);
  check('赢：worn.head.uid===g1', u.worn.head && u.worn.head.uid === 'g1');
  check('赢：bag 有 g1', u.bag.some(g => g.uid === 'g1'));
  check('赢：bag 不重复', new Set(u.bag.map(g => g.uid)).size === u.bag.length);
}

// 2. 失败全部丢失（无回保）
{
  const u = mkU();
  accounts.users.u1 = u;
  players.set('p1', mkP({ head: { uid: 'g1', gid: 'g_head_lava', q: 'blue' }, chest: null, boots: null, neck: null, gloves: null, relic: null }));
  settleRun(false);
  check('输：worn 清空', Object.keys(u.worn).length === 0 || u.worn.head == null);
  check('输：bag 无 g1', !u.bag.some(g => g.uid === 'g1'));
  check('输：claims 空（没投保）', u.claims.length === 0);
}

// 3. 库满无法带出
{
  const u = mkU();
  for (let i = 0; i < 60; i++) u.bag.push({ uid: 'b' + i, gid: 'g_head_frost', q: 'white' });
  accounts.users.u1 = u;
  const captured = [];
  const p = mkP({ head: { uid: 'gNew', gid: 'g_head_lava', q: 'blue' }, chest: null, boots: null, neck: null, gloves: null, relic: null });
  players.set('p1', p);
  settleRun(true);
  check('库满：bag 仍 60', u.bag.length === 60);
}

// 4. gearWear / gearOff / gearSell
{
  const u = mkU();
  u.bag.push({ uid: 'ga', gid: 'g_head_lava', q: 'purple' });
  u.bag.push({ uid: 'gb', gid: 'g_head_frost', q: 'green' });
  check('wear：穿上后 worn.head 正确', gearWear(u, 'ga').ok && u.worn.head.uid === 'ga');
  check('wear：bag 少一件', u.bag.length === 1);
  check('wear：替换后旧件回库', gearWear(u, 'gb').ok && u.worn.head.uid === 'gb' && u.bag.some(g => g.uid === 'ga'));
  check('off：卸下回库', gearOff(u, 'head').ok && u.worn.head == null && u.bag.some(g => g.uid === 'gb'));
  const cores0 = u.cores;
  check('sell：卖紫装 cores+80', gearSell(u, 'ga').ok && u.cores - cores0 === 80 && !u.bag.some(g => g.uid === 'ga'));
  u.worn.head = { uid: 'gb', gid: 'g_head_frost', q: 'green' };
  check('sell：穿身上的被拒', gearSell(u, 'gb').err);
}

// 5. 回保：勾选满 6 件不截断 + 失败进入 claims + 到期返还
{
  const u = mkU();
  for (const [i, slot] of ['head', 'chest', 'boots', 'neck', 'gloves', 'relic'].entries()) {
    u.worn[slot] = { uid: 'w' + i, gid: 'g_' + slot + '_lava', q: 'blue' };
  }
  for (const slot of ['head', 'chest', 'boots', 'neck', 'gloves', 'relic']) gearInsure(u, slot, true);
  check('insure：勾满 6 件不截断', u.insured.length === 6);
  check('insure：勾没穿的被拒', gearInsure({ worn: {}, insured: [] }, 'head', true).err);

  accounts.users.u1 = u;
  players.set('p1', mkP({ head: u.worn.head, chest: u.worn.chest, boots: u.worn.boots, neck: u.worn.neck, gloves: u.worn.gloves, relic: u.worn.relic }));
  settleRun(false);
  check('输：被保的进 claims(6 件)', u.claims.length === 6);
  check('claims readyAt ≈ now+30min', Math.abs(u.claims[0].readyAt - (Date.now() + 30 * 60 * 1000)) < 5000);

  // 未到期不返还
  claimInsurance(u);
  check('未到点不返还', u.claims.length === 6 && u.bag.length === 0);
  // 到期返还
  u.claims.forEach(c => c.readyAt = Date.now() - 1000);
  const back = claimInsurance(u);
  check('到点返还：claims 清空、bag 有 6 件', u.claims.length === 0 && u.bag.length === 6 && back.length === 6);
}

// 6. 库满时到期不返还
{
  const u = mkU();
  for (let i = 0; i < 60; i++) u.bag.push({ uid: 'b' + i, gid: 'g_head_frost', q: 'white' });
  u.claims.push({ uid: 'c1', gid: 'g_head_lava', q: 'red', readyAt: Date.now() - 1000 });
  claimInsurance(u);
  check('库满时到点仍在 claims', u.claims.length === 1 && u.bag.length === 60);
}

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
