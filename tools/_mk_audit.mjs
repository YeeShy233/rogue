import fs from 'fs';
const map = {
  '_twobot.mjs': '_audit2.mjs',
  '_nextgate.mjs': '_audit3.mjs',
  '_hostswap.mjs': '_audit4.mjs',
  '_reseat.mjs': '_audit5.mjs',
};
for (const [src, dst] of Object.entries(map)) {
  let s = fs.readFileSync('tools/' + src, 'utf8');
  s = s.split('8731').join('8799');
  fs.writeFileSync('tools/' + dst, s, 'utf8');
  console.log(dst, 'ok');
}
fs.copyFileSync('server.mjs', 'tools/_audit_server.mjs');
console.log('server copy ok');
