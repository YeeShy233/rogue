import fs from 'fs';

/* 直接修改测试账号的 maps 解锁数与升级项（跳过正常解锁流程，专用于验收 #3/#8/#9/#10/#11） */
const file = 'tools/data/accounts.json';
const name = process.argv[2] || '种图七号';
const maps = Number(process.env.MAPS || '4');
const atk = Number(process.env.ATK || '0');
const hp = Number(process.env.HP || '10');

const j = JSON.parse(fs.readFileSync(file, 'utf8'));
const u = j.users[name];
if (!u) { console.log('账号不存在:', name); process.exit(1); }
u.maps = maps;
u.up = { atk, hp, spd: 0, range: 0, crit: 0, cdmg: 0 };
fs.writeFileSync(file, JSON.stringify(j), 'utf8');
console.log('seeded', name, 'maps=' + maps, 'atk=' + atk, 'hp=' + hp);
