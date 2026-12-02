import fs from 'fs';
const a=fs.readFileSync('server.mjs','utf8').split('\n'), b=fs.readFileSync('tools/_fast_server.mjs','utf8').split('\n');
a.forEach((l,i)=>{ if(l!==b[i]) console.log(i+1, '\n -', l, '\n +', b[i]); });
