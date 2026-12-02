/* _t13_hordemap.mjs - v0.13.1：狂潮不受选图影响（固定第 1 关），主线/一命仍按图起始关 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');

function grabBlock(decl) {
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].startsWith(decl + ' =')) { start = i; break; } }
  if (start < 0) throw new Error('block not found: ' + decl);
  const out = [];
  for (let i = start; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; }
  return out.join('\n');
}

const mapsSrc = grabBlock('const MAPS');
const lineM = src.match(/const startStage = [^\n]*;/);
if (!lineM) throw new Error('startStage line not found');
const startSrc = lineM[0];

const ctx = { mode: 'standard', mapIdx: 1 };
vm.runInNewContext(mapsSrc + '\n' + startSrc.replace('const startStage', 'globalThis.startStage'), ctx);

let ok = true;
const check = (n, c) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n); if (!c) ok = false; };

for (const mp of [1, 2, 3, 4]) {
  ctx.mapIdx = mp;
  ctx.mode = 'horde';
  vm.runInNewContext('globalThis.startStage = undefined;' + startSrc.replace('const startStage', 'globalThis.startStage'), ctx);
  check(`狂潮 mapIdx=${mp} -> 第 1 关`, ctx.startStage === 1);
}
for (const mp of [1, 2, 3, 4]) {
  ctx.mapIdx = mp;
  ctx.mode = 'standard';
  vm.runInNewContext('globalThis.startStage = undefined;' + startSrc.replace('const startStage', 'globalThis.startStage'), ctx);
  check(`主线 mapIdx=${mp} -> 第 ${(mp - 1) * 10 + 1} 关`, ctx.startStage === (mp - 1) * 10 + 1);
}
ctx.mapIdx = 2; ctx.mode = 'onelife';
vm.runInNewContext('globalThis.startStage = undefined;' + startSrc.replace('const startStage', 'globalThis.startStage'), ctx);
check('一命 mapIdx=2 -> 第 11 关', ctx.startStage === 11);

check('map 消息对狂潮回拒', src.includes("if (mode === 'horde') { try { ws.send(JSON.stringify({ t: 'map:err', msg: '狂潮固定从第 1 关开始' })); } catch (e) {} return; }"));

const cli = fs.readFileSync('public/game.js', 'utf8');
check('客户端狂潮藏选图行', cli.includes("const showMaps = !!cur && cur !== 'horde';"));
check('客户端狂潮提示固定第 1 关', cli.includes("（狂潮固定第 1 关，不选图）"));

console.log(ok ? 'ALL PASS' : 'HAS FAIL');
process.exit(ok ? 0 : 1);
