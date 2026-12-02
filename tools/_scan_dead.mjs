import fs from 'fs';
for (const f of ['server.mjs','public/game.js']) {
  const src=fs.readFileSync(f,'utf8');
  const fns=[...src.matchAll(/^function ([A-Za-z_$][\w$]*)/gm)].map(m=>m[1]);
  const consts=[...src.matchAll(/^const ([A-Za-z_$][\w$]*)/gm)].map(m=>m[1]);
  const cnt=n=>{const re=new RegExp('\\b'+n+'\\b','g');return (src.match(re)||[]).length;};
  console.log(f,'fns',fns.length,'consts',consts.length);
  console.log('  unused fns:',fns.filter(n=>cnt(n)<=1).join(', ')||'(none)');
  console.log('  single-ref consts:',consts.filter(n=>cnt(n)<=1).join(', ')||'(none)');
}
