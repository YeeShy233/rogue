import fs from 'fs';
const src=fs.readFileSync('server.mjs','utf8');
function grabFunc(name){const idx=src.search(new RegExp('function '+name+'\\b'));if(idx<0)throw new Error('not found '+name);let i=src.indexOf('{',idx),depth=0;for(;i<src.length;i++){if(src[i]==='{')depth++;else if(src[i]==='}'){depth--;if(depth===0)break;}}return src.slice(idx,i+1);}
console.log(JSON.stringify(grabFunc('fillOffers').slice(0,160)));
console.log('---tail---');
console.log(JSON.stringify(grabFunc('fillOffers').slice(-200)));
