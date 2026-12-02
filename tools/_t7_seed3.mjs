import fs from 'fs';
const file = 'tools/data/accounts.json';
const j = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const name of ['通关七号', '狂潮七号', '一命七号']) {
  const u = j.users[name];
  if (!u) { console.log('缺', name); continue; }
  u.maps = 1;
  u.up = { atk: 150, hp: 150, spd: 8, range: 8, crit: 8, cdmg: 6 };
  console.log('seed', name, 'up=', JSON.stringify(u.up), 'maps=', u.maps);
}
fs.writeFileSync(file, JSON.stringify(j), 'utf8');
