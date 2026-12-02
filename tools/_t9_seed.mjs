import fs from 'fs';
import crypto from 'crypto';

/* 1. 还原项目根 data/accounts.json（移除误加的测试账号） */
const real = JSON.parse(fs.readFileSync('data/accounts.json', 'utf8'));
for (const k of ['testbot', 'testbot2']) if (real.users[k]) delete real.users[k];
fs.writeFileSync('data/accounts.json', JSON.stringify(real));
console.log('cleaned real accounts.json');

/* 2. 为审计/加速服的 tools/data/accounts.json 播种强测试账号 */
const file = 'tools/data/accounts.json';
const acc = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const name of ['testbot', 'testbot2']) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync('pass1234', salt, 64).toString('hex');
  acc.users[name] = {
    salt, hash, created: Date.now(), sessions: [], lastToken: '',
    cores: 999999, totalCores: 0,
    up: { atk: 10, hp: 10, spd: 8, range: 8, crit: 8, cdmg: 6 },
    runs: 0, bestStage: 0, bestKills: 0, maps: 4, clears: 0,
    /* 任务 11：预置装备（身上 2 件熔岩 + 库中若干件，便于测试换下/出售/回保） */
    bag: [
      { uid: 'sg1', gid: 'g_head_frost', q: 'purple' },
      { uid: 'sg2', gid: 'g_chest_wild', q: 'blue' },
      { uid: 'sg3', gid: 'g_boots_royal', q: 'gold' },
      { uid: 'sg4', gid: 'g_relic_bone', q: 'white' },
    ],
    worn: {
      head: { uid: 'sg5', gid: 'g_head_lava', q: 'green' },
      gloves: { uid: 'sg6', gid: 'g_gloves_lava', q: 'blue' },
      chest: { uid: 'sg7', gid: 'g_chest_frost', q: 'white' },
      boots: { uid: 'sg8', gid: 'g_boots_wild', q: 'green' },
      neck: { uid: 'sg9', gid: 'g_neck_void', q: 'purple' },
      relic: { uid: 'sg10', gid: 'g_relic_bone', q: 'blue' },
    },
    gearSeq: 12, insured: [], claims: [],
  };
  console.log('seeded', name, 'into tools/data/accounts.json');
}
fs.writeFileSync(file, JSON.stringify(acc));
