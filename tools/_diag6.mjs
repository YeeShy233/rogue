import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';
const bot = makeBot('testbot'); await auth(bot,'testbot','pass1234'); await join(bot);
bot.send({t:'mode',mode:'standard'}); await wait(300); bot.send({t:'ready',on:true});
await waitFor(()=>bot.lastSnap&&bot.lastSnap.ph===1,10000);
const t0=Date.now();
let prev=new Map();
while(Date.now()-t0<60000){
  const p=me(bot);
  if(p&&p.im===1){ const off=[...(p.ofw||[]),...(p.ofs||[])]; if(p.up&&off.length) bot.send({t:'upgrade',id:off[0].id}); else if(!p.up) bot.send({t:'next'}); }
  const s=bot.lastSnap;
  if(s){
    for(const m of (s.m||[])) if(m.type===7){
      const old=prev.get(m.i);
      if(old!==undefined && old!==m.hp) console.log('elite',m.i,'hp',old,'->',m.hp,'mh',m.mhp,'aur',m.au);
      prev.set(m.i,m.hp);
    }
  }
  await wait(400);
}
const p=me(bot);
console.log('stage',p&&p.st,'dmg',p&&p.d,'a',p&&p.a,'wp',JSON.stringify(p&&p.wp));
bot.ws.close();
