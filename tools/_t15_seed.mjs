/* _t15_seed.mjs - 一次性预置测试账号 t15gear（晶核 + 5 件装备），供 8799 真机验装备四件事用。
   只写 tools/data/accounts.json（测试档），不影响根 data/。密码 pass1234。 */
import fs from 'fs';
import crypto from 'crypto';

const FILE = 'tools/data/accounts.json';
const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
j.users = j.users || {};

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync('pass1234', salt, 64).toString('hex');

j.users['t15gear'] = {
  salt, hash, created: Date.now(), sessions: [], lastToken: '',
  cores: 9999, totalCores: 9999,
  up: { atk: 0, hp: 0, spd: 0, range: 0, crit: 0, cdmg: 0 },
  runs: 0, bestStage: 0, bestKills: 0,
  maps: 1, clears: 0,
  bag: [
    { uid: 'g1', gid: 'g_gloves_lava',  q: 'green',  a: [] },
    { uid: 'g2', gid: 'g_gloves_frost', q: 'green',  a: [] },
    { uid: 'g3', gid: 'g_gloves_wild',  q: 'green',  a: [] },
    { uid: 'g4', gid: 'g_gloves_void',  q: 'blue',   a: [] },
    { uid: 'g5', gid: 'g_chest_lava',   q: 'purple', a: [] },
  ],
  worn: {}, gearSeq: 5, insured: [], claims: [], best: {},
};

fs.writeFileSync(FILE, JSON.stringify(j));
console.log('seeded t15gear (cores 9999, bag 5 件), accounts users =', Object.keys(j.users).length);
