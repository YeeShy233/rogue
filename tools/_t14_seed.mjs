/* _t14_seed.mjs - 一次性预置测试账号：t14boss（maps=5、超限强化），供 8799 真机验第 5 图用。
   只写 tools/data/accounts.json（测试档），不影响根 data/。密码 pass1234。
   注：up 数值有意超过 UI 上限（10），因 BOSS_EVERY=1 时无普通怪、无法升级获取卡牌，
   需为测试号提供足够 DPS/血量才能击败第 41 关 Boss，此为测试专用加速，不进入线上。 */
import fs from 'fs';
import crypto from 'crypto';

const FILE = 'tools/data/accounts.json';
const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
j.users = j.users || {};

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync('pass1234', salt, 64).toString('hex');

j.users['t14boss'] = {
  salt, hash, created: Date.now(), sessions: [], lastToken: '',
  cores: 9999, totalCores: 9999,
  up: { atk: 40, hp: 40, spd: 20, range: 20, crit: 20, cdmg: 10 },
  runs: 0, bestStage: 0, bestKills: 0,
  maps: 5, clears: 0,
  bag: [], worn: {}, gearSeq: 0, insured: [], claims: [], best: {},
};

fs.writeFileSync(FILE, JSON.stringify(j));
console.log('seeded t14boss (maps=5, up boosted), accounts users =', Object.keys(j.users).length);
