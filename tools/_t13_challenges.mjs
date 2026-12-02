/* _t13_challenges.mjs - v0.15.0 离线验收：8 个挑战词条的口径
   词条叠加后的怪物数量/血量倍率、rush 与狂潮互斥、score 计算、最高分取 max、不选词条倍率全 1 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');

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

const sNeedLine = src.match(/const stageNeedFor = \(stage\) =>[^\n]*;/);
if (!sNeedLine) throw new Error('stageNeedFor line not found');

/* 主 ctx：CHALLENGES / challengeHpMul / challengeCdMul / challengeScore */
const code = `
${grabBlock('const CHALLENGES')}
${grabConst('challengeHpMul')}
${grabConst('challengeCdMul')}
${grabFunc('challengeScore')}
globalThis.CHALLENGES = CHALLENGES;
globalThis.challengeHpMul = challengeHpMul;
globalThis.challengeCdMul = challengeCdMul;
globalThis.challengeScore = challengeScore;
`;
const ctx = { curChallenges: [], mode: 'standard' };
vm.runInNewContext(code, ctx);

/* stageNeedFor 单独 ctx（依赖 stageIsBoss / bossEvery / mode / curChallenges） */
function evalStageNeed(mode, challenges, stage, bossEvery = 10) {
  const c2 = {
    mode, curChallenges: challenges, bossEvery,
    stageIsBoss: (st) => st % bossEvery === 0,
  };
  vm.runInNewContext(sNeedLine[0].replace('const stageNeedFor', 'globalThis.stageNeedFor'), c2);
  return c2.stageNeedFor(stage);
}

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra !== undefined ? '  (' + extra + ')' : '')); if (!c) ok = false; };

/* 1. 词条表：恰好 8 个，id 与任务单一致 */
const ids = Object.keys(ctx.CHALLENGES).sort();
check('CHALLENGES 共 8 个', ids.length === 8, ids.length);
check('id 集合对', ids.join(',') === ['burnout','elite','fragile','frenzy','greed','rush','swarm','tank'].join(','));
check('名字对', ctx.CHALLENGES.swarm.name === '群体' && ctx.CHALLENGES.rush.name === '速通' && ctx.CHALLENGES.elite.name === '精英狂潮');

/* 2. 不选词条：数量/血量/攻速倍率全 1 */
check('stageNeedFor(1) 无词条 = 10', evalStageNeed('standard', [], 1) === 10, evalStageNeed('standard', [], 1));
check('stageNeedFor(3) 无词条 = 14', evalStageNeed('standard', [], 3) === 14, evalStageNeed('standard', [], 3));
check('challengeHpMul 无词条 = 1', ctx.challengeHpMul() === 1);
check('challengeCdMul 无词条 = 1', ctx.challengeCdMul() === 1);

/* 3. swarm：怪数量 +40% */
check('swarm stage1 = 14', evalStageNeed('standard', ['swarm'], 1) === 14, evalStageNeed('standard', ['swarm'], 1));
check('swarm stage2 = 17', evalStageNeed('standard', ['swarm'], 2) === 17, evalStageNeed('standard', ['swarm'], 2));
check('swarm stage3 = 20', evalStageNeed('standard', ['swarm'], 3) === 20, evalStageNeed('standard', ['swarm'], 3));
check('swarm boss 关 = 1（不乘）', evalStageNeed('standard', ['swarm'], 10) === 1);
check('swarm 与 horde 叠加 stage1 = 18', evalStageNeed('horde', ['swarm'], 1) === 18, evalStageNeed('horde', ['swarm'], 1));

/* 4. 血量倍率：tank +35% / greed +25%，叠加 */
check('tank = 1.35', (() => { ctx.curChallenges = ['tank']; return ctx.challengeHpMul(); })() === 1.35);
check('greed = 1.25', (() => { ctx.curChallenges = ['greed']; return ctx.challengeHpMul(); })() === 1.25);
check('tank+greed = 1.6875', (() => { ctx.curChallenges = ['tank', 'greed']; return ctx.challengeHpMul(); })() === 1.6875);
ctx.curChallenges = [];

/* 5. 攻速倍率：frenzy ×0.8 */
check('frenzy = 0.8', (() => { ctx.curChallenges = ['frenzy']; return ctx.challengeCdMul(); })() === 0.8);
ctx.curChallenges = [];

/* 6. score 计算 */
const S = (stage, kills, over, ch) => vm.runInNewContext('challengeScore(' + stage + ',' + kills + ',' + over + ',' + JSON.stringify(ch) + ')', ctx);
check('score 无词条 stage5 kill20 = 540', S(5, 20, 0, []) === 540, S(5, 20, 0, []));
check('score 2 词条(无 rush) stage5 kill20 = 790', S(5, 20, 0, ['swarm', 'tank']) === 790, S(5, 20, 0, ['swarm', 'tank']));
check('score rush stage5 kill20 over10 = 615', S(5, 20, 10, ['rush']) === 615, S(5, 20, 10, ['rush']));
check('score rush over100 扣满 min(250)=415', S(5, 20, 100, ['rush']) === 415, S(5, 20, 100, ['rush']));
check('score 最低不为负（over 极大）', S(1, 0, 100000, ['rush']) >= 0, S(1, 0, 100000, ['rush']));
check('score 3 词条含 rush stage10 kill30 over3', S(10, 30, 3, ['rush', 'tank', 'elite']) === (() => { const n = 3; let s = 10 * 100 * (1 + 0.25 * n) + 30 * 2; s -= Math.min(500, 15); return Math.round(s); })(), S(10, 30, 3, ['rush', 'tank', 'elite']));

/* 7. 源码级：rush 与狂潮互斥、runover 带 score/mods、hub 带 ch/best */
check('ch 消息 rush 与狂潮互斥回落', src.includes("if (mode === 'horde' && id === 'rush') continue;"));
check('换模式时清掉互斥 rush', src.includes("if (mode === 'horde') curChallenges = curChallenges.filter(c => c !== 'rush');"));
check('runover 带 score 与 mods', src.includes('score, mods: curChallenges.slice()'));
check('hub 带 ch 与 best', src.includes('ch: curChallenges.slice(), best'));
check('snapshot 变化时才发 ch', src.includes("if (chSent.get(forId) !== chKey)"));
check('最高分取 max', src.includes('u.best[mode] = Math.max(u.best[mode] || 0, score);'));

console.log(ok ? 'ALL PASS' : 'HAS FAIL');
process.exit(ok ? 0 : 1);
