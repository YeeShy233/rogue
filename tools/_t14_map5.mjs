/* _t14_map5.mjs - v0.15.1 离线验收：第 5 张图余烬天穹
   mapIdxOf(41..50)=5、genHazards(45) 出 2 个 ash、Boss 名池含灰烬使徒、新怪编码 8/9 在快照映射、老图行为不变 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
const cli = fs.readFileSync('public/game.js', 'utf8');

function grabFunc(name) {
  const idx = src.search(new RegExp('function ' + name + '\\b'));
  if (idx < 0) throw new Error('func not found: ' + name);
  let i = src.indexOf('{', idx), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(idx, i + 1);
}
function grabConst(name) {
  const m = src.match(new RegExp('^const ' + name + '\\s*=\\s*.+;?$', 'm'));
  if (!m) throw new Error('const not found: ' + name);
  return m[0];
}
function grabBlock(decl) {
  const lines = src.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].startsWith(decl + ' =')) { start = i; break; } }
  if (start < 0) throw new Error('block not found: ' + decl);
  const out = [];
  for (let i = start; i < lines.length; i++) { out.push(lines[i]); if (/^\s*[}\]];\s*$/.test(lines[i])) break; }
  return out.join('\n');
}

const mapIdxLine = src.match(/const mapIdxOf = \(st\) =>[^\n]*;/);
if (!mapIdxLine) throw new Error('mapIdxOf line not found');

const code = `
${mapIdxLine[0]}
${grabFunc('mulberry32')}
var hazards = [];
var riftT = 0;
var riftRand = null;
${grabFunc('genHazards')}
globalThis.mapIdxOf = mapIdxOf;
globalThis.genHazards = genHazards;
globalThis.getHazards = () => hazards;
`;
const ctx = {};
vm.runInNewContext(code, ctx);

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra !== undefined ? '  (' + extra + ')' : '')); if (!c) ok = false; };

/* 1. mapIdxOf 41~50 = 5；老图 1~40 不变 */
for (let st = 41; st <= 50; st++) check(`mapIdxOf(${st})=5`, ctx.mapIdxOf(st) === 5, ctx.mapIdxOf(st));
check('mapIdxOf(40)=4', ctx.mapIdxOf(40) === 4);
check('mapIdxOf(31)=4', ctx.mapIdxOf(31) === 4);
check('mapIdxOf(30)=3', ctx.mapIdxOf(30) === 3);
check('mapIdxOf(20)=2', ctx.mapIdxOf(20) === 2);
check('mapIdxOf(10)=1', ctx.mapIdxOf(10) === 1);
check('mapIdxOf(1)=1', ctx.mapIdxOf(1) === 1);
check('mapIdxOf(51) 上限封 5', ctx.mapIdxOf(51) === 5, ctx.mapIdxOf(51));

/* 2. genHazards：第 5 图生成 2 个 ash(r170)，旧图行为保持不变 */
ctx.genHazards(45);
const h45 = ctx.getHazards();
check('genHazards(45) 出 2 个 ash', h45.length === 2 && h45.every(h => h.t === 'ash' && h.r === 170), JSON.stringify(h45));
ctx.genHazards(5);
check('genHazards(5) 3 个 rubble', ctx.getHazards().length === 3 && ctx.getHazards().every(h => h.t === 'rubble'));
ctx.genHazards(15);
check('genHazards(15) 3 个 ice', ctx.getHazards().length === 3 && ctx.getHazards().every(h => h.t === 'ice'));
ctx.genHazards(25);
check('genHazards(25) 2 个 lava', ctx.getHazards().length === 2 && ctx.getHazards().every(h => h.t === 'lava'));
ctx.genHazards(35);
check('genHazards(35) 0 个（rift 走计时）', ctx.getHazards().length === 0);

/* 3. Boss 名池：含灰烬使徒，且第 6 位；老 5 个不变 */
const BOSS_NAMES = (() => { const c = {}; vm.runInNewContext(grabConst('BOSS_NAMES') + '\nthis.n = BOSS_NAMES;', c); return c.n; })();
check('BOSS_NAMES 6 个', BOSS_NAMES.length === 6, BOSS_NAMES.length);
check('含灰烬使徒（第 6 位）', BOSS_NAMES[5] === '灰烬使徒');
check('老 5 个名字不变', BOSS_NAMES.slice(0, 5).join(',') === ['铁皮暴君', '连环重炮', '钢筋屠夫', '血色公爵', '钢齿巨兽'].join(','));
check('spawnBoss 第 5 图用灰烬使徒、老图 %5', src.includes("isAsh ? BOSS_NAMES[5] : BOSS_NAMES[(stage / bossEvery - 1) % 5]"));

/* 4. 新怪编码 8/9 在快照映射 */
check('快照 type 映射含 emberling=8', src.includes("m.kind === 'emberling' ? 8"));
check('快照 type 映射含 sentinel=9', src.includes("m.kind === 'sentinel' ? 9"));

/* 5. 客户端第 5 图配色 + 新怪外观 */
check('客户端 MAP_PALETTE 第 5 条', cli.includes("5: { name: '余烬天穹'"));
check('客户端余烬天穹强调色 #ff9ad5', cli.includes("accent: '#ff9ad5'"));
check('客户端 drawMonster 有 emberling 分支', cli.includes('m.type === 8'));
check('客户端 drawMonster 有 sentinel 分支', cli.includes('m.type === 9'));
check('客户端 drawHazards 有 ash 分支', cli.includes("h.t === 'ash'"));
check('客户端地图选择循环到 5', cli.includes('mi <= 5'));

/* 6. MODES cap 40→50（标准/一命），狂潮仍 0 */
const MODES = (() => { const c = {}; vm.runInNewContext(grabBlock('const MODES') + '\nthis.m = MODES;', c); return c.m; })();
check('standard cap=50', MODES.standard.cap === 50, MODES.standard.cap);
check('onelife cap=50', MODES.onelife.cap === 50, MODES.onelife.cap);
check('horde cap=0 不封顶', MODES.horde.cap === 0);

/* 7. Boss 新技能与灰烬分身落地 */
check('tickBoss 环形火雨 ashfall', src.includes("kind: 'ashfall'"));
check('tickMinions ashfall 伤玩家', src.includes("if (mn.kind === 'ashfall')"));
check('灰烬分身 ashclone', src.includes("bossKind: 'ashclone'"));
check('分身 12s 消散', src.includes('ashCloneT: 12'));
check('分身不触发真 Boss 结算', src.includes("m.bossKind === 'ashclone'"));

console.log(ok ? 'ALL PASS' : 'HAS FAIL');
process.exit(ok ? 0 : 1);
