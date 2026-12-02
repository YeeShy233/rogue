/* 仅写入 tools/data（测试副本），不改动根 data/accounts.json */
import fs from 'fs';
import crypto from 'crypto';
const file = 'tools/data/accounts.json';
const acc = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const name of ['testbot']) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync('pass1234', salt, 64).toString('hex');
  acc.users[name] = {
    salt, hash, created: Date.now(), sessions: [], lastToken: '',
    cores: 999999, totalCores: 0,
    up: { atk: 10, hp: 10, spd: 8, range: 8, crit: 8, cdmg: 6 },
    runs: 0, bestStage: 0, bestKills: 0, maps: 4, clears: 0,
    bag: [], worn: {}, gearSeq: 0, insured: [], claims: [],
  };
  console.log('seeded', name);
}
fs.writeFileSync(file, JSON.stringify(acc));
