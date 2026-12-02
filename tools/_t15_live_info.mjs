/* _t15_live_info.mjs - 真机（8799）：welcome 后收到 defs 图鉴，18 武器 + 18 技能，
   每项有名称、上限、各等级效果，供局内 HUD 悬停查看 */
import { makeBot, auth, join, waitFor } from './_t8_helpers.mjs';

let ok = true;
const check = (n, c, extra) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (extra ? '  ' + extra : '')); if (!c) ok = false; };

async function main() {
  const bot = makeBot('t15info');
  await auth(bot, 'testbot', 'pass1234');
  await join(bot);
  await waitFor(() => !!bot.defs, 6000);

  const d = bot.defs;
  check('收到 defs 图鉴', !!d);
  if (!d) { console.log('FAIL'); process.exitCode = 1; bot.ws.close(); return; }

  const wk = Object.keys(d.w || {}), kk = Object.keys(d.k || {});
  check('武器 18 条', wk.length === 18, 'got ' + wk.length);
  check('技能 18 条', kk.length === 18, 'got ' + kk.length);

  const bad = [];
  for (const [id, v] of Object.entries(d.w)) {
    if (!v || typeof v.n !== 'string' || !v.n || typeof v.m !== 'number' || !Array.isArray(v.d) || v.d.length !== v.m) bad.push('w:' + id);
  }
  for (const [id, v] of Object.entries(d.k)) {
    if (!v || typeof v.n !== 'string' || !v.n || typeof v.m !== 'number' || !Array.isArray(v.d) || v.d.length !== v.m) bad.push('k:' + id);
  }
  check('每条都有名称/上限/逐级效果', bad.length === 0, bad.slice(0, 4).join(','));
  check('回旋盾名称正确', d.w.shield && d.w.shield.n === '回旋盾');
  check('圣光射线在图鉴里', !!d.w.beam, d.w.beam ? 'Lv1: ' + d.w.beam.d[0].slice(0, 18) : '');

  console.log(ok ? 'PASS' : 'FAIL');
  bot.ws.close();
  process.exitCode = ok ? 0 : 1;
}

main().catch(e => { console.log('FAIL ' + e.message); process.exitCode = 1; });
