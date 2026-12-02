import fs from 'fs';import crypto from 'crypto';
const h=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
console.log('audit same:', h('server.mjs')===h('tools/_audit_server.mjs'));
/* fast 副本与主文件故意只差 stageNeedFor 一行（= 1 删 1 增 = 2 行差异） */
const lines=f=>fs.readFileSync(f,'utf8').split('\n');
const onlyIn=(x,y)=>{const s=new Map();for(const l of y)s.set(l,(s.get(l)||0)+1);let n=0;for(const l of x){const c=s.get(l)||0;if(c>0)s.set(l,c-1);else n++;}return n;};
const A=lines('server.mjs'),B=lines('tools/_fast_server.mjs');
console.log('fastDiff:', onlyIn(A,B)+onlyIn(B,A));
