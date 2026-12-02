import { makeBot, auth, join, me, waitFor, wait } from './_t8_helpers.mjs';
const bot = makeBot('verprobe');
await auth(bot, 'testbot', 'pass1234');
await join(bot);
await waitFor(() => bot.lastSnap, 6000);
const p = me(bot);
console.log('myId', bot.id, 'fields', p ? ['dm','cd','lc','ofv'].map(k => k + '=' + (p[k] === undefined ? 'MISSING' : JSON.stringify(p[k]))).join(' ') : 'no player');
bot.ws.close();
await wait(200);
process.exit(0);

