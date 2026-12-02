/* _t9_hazard.mjs - 验收 9.10：场地环境（确定性 + 类型 + 移速/受伤系数 + 快照 hz 抽查） */
import fs from 'fs';
import vm from 'vm';
import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';

const src = fs.readFileSync('server.mjs', 'utf8');

/* 提取单行 const */
function grabConst(name) {
  const re = new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm');
  const m = src.match(re);
  if (!m) throw new Error('const not found: ' + name);
  return m[0];
}
/* 提取函数（按花括号配对，自 function NAME 起） */
function grabFunc(name) {
  const re = new RegExp('function ' + name + '\\b');
  const idx = src.search(re);
  if (idx < 0) throw new Error('func not found: ' + name);
  let i = src.indexOf('{', idx);
  let depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(idx, i + 1);
}

const code = `
${grabConst('rnd')}
${grabConst('d2')}
${grabConst('mapIdxOf')}
${grabConst('stageDmg')}
var hazards = [];
var riftT = 12;
var riftRand = null;
${grabFunc('mulberry32')}
${grabFunc('genHazards')}
${grabFunc('hazardSpeedMul')}
${grabFunc('hazardDamageMul')}
__api = { mulberry32, genHazards, hazardSpeedMul, hazardDamageMul, mapIdxOf, stageDmg };
`;
const ctx = {};
vm.runInNewContext(code, ctx);
const { genHazards, hazardSpeedMul, hazardDamageMul, mapIdxOf, stageDmg } = ctx.__api;

let ok = true;
const check = (name, cond) => { console.log((cond ? 'OK  ' : 'FAIL') + ' ' + name); if (!cond) ok = false; };

// 1. 确定性：同一 st 两次生成位置一致
ctx.hazards = [];
ctx.riftT = 12;
genHazards(7);
const a = ctx.hazards.map(h => h.x + ',' + h.y + ',' + h.t);
ctx.hazards = [];
ctx.riftT = 12;
genHazards(7);
const b = ctx.hazards.map(h => h.x + ',' + h.y + ',' + h.t);
check('确定性(同一 st 两次一致)', JSON.stringify(a) === JSON.stringify(b));

// 2. 类型：map1 rubble×3 / map2 ice×3 / map3 lava×2 / map4 空(裂隙计时)
function typesFor(st) { ctx.hazards = []; ctx.riftT = 12; genHazards(st); return ctx.hazards.map(h => h.t); }
check('map1 rubble×3', JSON.stringify(typesFor(3)) === JSON.stringify(['rubble', 'rubble', 'rubble']));
check('map2 ice×3', JSON.stringify(typesFor(13)) === JSON.stringify(['ice', 'ice', 'ice']));
check('map3 lava×2', JSON.stringify(typesFor(23)) === JSON.stringify(['lava', 'lava']));
check('map4 空', typesFor(33).length === 0);
check('mapIdxOf 边界', mapIdxOf(10) === 1 && mapIdxOf(11) === 2 && mapIdxOf(31) === 4);

// 3. 移速/受伤系数
ctx.hazards = [{ t: 'rubble', x: 0, y: 0, r: 160 }];
check('rubble 移速×0.92', Math.abs(hazardSpeedMul(0, 0) - 0.92) < 1e-9);
ctx.hazards = [{ t: 'ice', x: 0, y: 0, r: 180 }];
check('ice 移速×1.15', Math.abs(hazardSpeedMul(0, 0) - 1.15) < 1e-9);
check('ice 受伤×1.10', Math.abs(hazardDamageMul(0, 0) - 1.10) < 1e-9);
ctx.hazards = [{ t: 'rubble', x: 0, y: 0, r: 160 }, { t: 'ice', x: 0, y: 0, r: 180 }];
check('rubble+ice 冰面优先(×1.15)', Math.abs(hazardSpeedMul(0, 0) - 1.15) < 1e-9);
ctx.hazards = [{ t: 'rubble', x: 0, y: 0, r: 160 }];
check('圈外不受影响', Math.abs(hazardSpeedMul(500, 500) - 1) < 1e-9);
ctx.hazards = [{ t: 'lava', x: 0, y: 0, r: 140 }];
check('lava 不影响移速/受伤', Math.abs(hazardSpeedMul(0, 0) - 1) < 1e-9 && Math.abs(hazardDamageMul(0, 0) - 1) < 1e-9);

console.log('stageDmg(8, st=5)=', stageDmg(8, 5));

// 4. 快照 hz 抽查：以 8799 起一局，map1 应下发 rubble
const user = 'testbot';
const bot = makeBot(user);
await auth(bot, user, 'pass1234');
await join(bot);
bot.send({ t: 'mode', mode: 'standard' });
await wait(300);
bot.send({ t: 'ready', on: true });
await wait(300);
await waitFor(() => bot.lastSnap && bot.lastSnap.ph === 1, 10000);
await wait(2000);
const hz = bot.hz || (bot.lastSnap && bot.lastSnap.hz) || [];
console.log('hz 快照 =', JSON.stringify(hz.slice(0, 5)));
check('快照含 rubble', hz.some(h => h.t === 'rubble'));
bot.ws.close();

console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exitCode = 1;
