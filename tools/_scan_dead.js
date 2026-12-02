const fs=require('fs');
for (const f of ['server.mjs','public/game.js']) {
  const src=fs.readFileSync(f,'utf8');
  const fns=[...src.matchAll(/^function ([A-Za-z_$][\w$]*)/gm)].map(m=>m[1]);
  const consts=[...src.matchAll(/^const ([A-Za-z_$][\w$]*)/gm)].map(m=>m[1]);
  const unused=[...fns,...consts].filter(n=>{
    const re=new RegExp('\\b'+n.replace(/\$/g,'\\$')+'\\b','g');
    return (src.match(re)||[]).length<=1;
  });
  const fnsUnused=fns.filter(n=>{const re=new RegExp('\\b'+n+'\\b','g');return (src.match(re)||[]).length<=1;});
  console.log(f,'top-level fns',fns.length,'consts',consts.length);
  console.log('  unused fns:',fnsUnused.join(', ')||'(none)');
  console.log('  unused single-ref consts:',unused.filter(n=>!fns.includes(n)).join(', ')||'(none)');
}
