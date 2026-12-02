import fs from 'fs';
for (const f of ['server.mjs','public/game.js']) {
  const lines=fs.readFileSync(f,'utf8').split('\n');
  const map=new Map();
  for(let i=0;i+4<=lines.length;i++){
    const key=lines.slice(i,i+4).map(s=>s.trim()).join('\n');
    if(key.replace(/\s/g,'').length<60) continue;
    if(!map.has(key)) map.set(key,[]); map.get(key).push(i+1);
  }
  const dups=[...map.entries()].filter(([,v])=>v.length>1);
  console.log('==',f,'duplicate 4-line blocks:',dups.length);
  dups.slice(0,8).forEach(([k,v])=>console.log('  lines',v.join(','),'|',k.split('\n')[0].slice(0,70)));
}
