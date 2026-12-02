import fs from 'fs';
let s = fs.readFileSync('server.mjs', 'utf8');
const from = "const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : Math.round((10 + (stage - 1) * 2) * (mode === 'horde' ? 1.25 : 1) * (curChallenges.includes('swarm') ? 1.4 : 1));";
const to = "const stageNeedFor = (stage) => stageIsBoss(stage) ? 1 : 3;";
if (!s.includes(from)) { console.log('pattern not found'); process.exit(1); }
s = s.split(from).join(to);
fs.writeFileSync('tools/_fast_server.mjs', s, 'utf8');
console.log('written fast server');
