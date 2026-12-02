import fs from 'node:fs';

const f = new URL('../public/game.js', import.meta.url);
let s = fs.readFileSync(f, 'utf8');
function rep(a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`count ${n} :: ${a.slice(0, 60)}`);
  s = s.replace(a, b);
}

/* token：同一个浏览器回来还是同一个角色 */
rep(
  `  let myName = '';
  let retryN = 0;`,
  `  let myName = '';
  let retryN = 0;

  /* 角色凭证：存在 localStorage，断线重连或关掉页面再进来都还是这个角色 */
  const TOKEN_KEY = 'rogue_token_v1';
  function loadToken() {
    try {
      let t = localStorage.getItem(TOKEN_KEY);
      if (!t) {
        t = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
        localStorage.setItem(TOKEN_KEY, t);
      }
      return t;
    } catch (e) {
      /* 隐私模式存不了，就这一局临时用 */
      return sessionToken || (sessionToken = Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
    }
  }
  let sessionToken = '';`);

rep(
  `      try { ws.send(JSON.stringify({ t: 'join', name: myName })); } catch (e) { /* 下一个 tick 再说 */ }`,
  `      try { ws.send(JSON.stringify({ t: 'join', name: myName, token: loadToken() })); } catch (e) { /* 下一个 tick 再说 */ }`);

rep(
  `        toast(back ? '回来了，接着杀' : '进战场了，走起来');`,
  `        if (s.resumed) toast('角色接上了，接着杀');
        else toast(back ? '回来了，接着杀' : '进战场了，走起来');`);

fs.writeFileSync(f, s, 'utf8');
console.log('client patched');
