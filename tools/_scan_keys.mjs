import fs from 'fs';
const s = fs.readFileSync('server.mjs','utf8');
const c = fs.readFileSync('public/game.js','utf8');
const i = s.indexOf('const e = {');
const j = s.indexOf('\n    };', i);
let blob = s.slice(i, j);
/* 收集 e 对象的键：形如  xx: 或 xx,  （跳过 p.xxx: 计算式里的） */
const keys = [...blob.matchAll(/^\s{6}([a-zA-Z]{1,3}):/gm)].map(m=>m[1]);
const unused = keys.filter(k => !new RegExp('p\\.'+k+'\\b').test(c));
console.log('snapshot keys', keys.length, ':', keys.join(','));
console.log('client 不读的:', unused.join(',') || 'none');
