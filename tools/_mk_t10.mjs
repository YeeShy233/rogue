/* _mk_t10.mjs - 生成任务 10 专用测试副本 tools/_t10_server.mjs（给 _t10_live.mjs 用）
   与主文件仅两处差异，用于「短时间将单把武器提升至 Lv5」：
   1) stageNeedFor 每关固定 3
   2) 升级所需经验 10 + level*4.5 → 4 + level*1
   线上 server.mjs 不作任何改动。运行方式：node tools\_mk_t10.mjs */
import fs from 'fs';
let s = fs.readFileSync('server.mjs', 'utf8');

const pairs = [
  ["const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : Math.round((10 + (stage - 1) * 2) * (mode === 'horde' ? 1.25 : 1));",
   "const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : 3;"],
  ['p.need = Math.round(10 + p.level * 4.5);', 'p.need = Math.round(4 + p.level * 1);'],
  ['exp: 0, need: 10, level: 1,', 'exp: 0, need: 4, level: 1,'],
  ['p.level = 1; p.exp = 0; p.need = 10;', 'p.level = 1; p.exp = 0; p.need = 4;'],
];
for (const [from, to] of pairs) {
  if (!s.includes(from)) { console.log('pattern not found: ' + from.slice(0, 40)); process.exit(1); }
  s = s.split(from).join(to);
}
fs.writeFileSync('tools/_t10_server.mjs', s, 'utf8');
console.log('written t10 server (stageNeed=3, need=4+lv*1)');
