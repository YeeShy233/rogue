import fs from 'fs';
import crypto from 'crypto';

const dir = 'tools/data';
const file = dir + '/accounts.json';
let acc = { v: 1, users: {} };
try { acc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
function mkUser(name, pass, cores) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pass, salt, 64).toString('hex');
  acc.users[name] = { salt, hash, created: Date.now(), sessions: [], lastToken: '',
    cores, totalCores: cores, up: { atk: 0, hp: 0, spd: 0, range: 0, crit: 0, cdmg: 0 },
    runs: 0, bestStage: 0, bestKills: 0 };
}
mkUser('购买甲', '1234', 30);
mkUser('购买乙', '1234', 2000);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, JSON.stringify(acc));
console.log('seeded accounts: 购买甲(30) 购买乙(2000)');
