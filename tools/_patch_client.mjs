import fs from 'node:fs';

const f = new URL('../public/game.js', import.meta.url);
let s = fs.readFileSync(f, 'utf8');

function rep(a, b) {
  const n = s.split(a).length - 1;
  if (n !== 1) throw new Error(`count ${n} :: ${a.slice(0, 60)}`);
  s = s.replace(a, b);
}

rep(
  "        weapons: p.wp || {}, bossStage: !!p.bs,",
  "        weapons: p.wp || {}, bossStage: !!p.bs, host: p.hd === 1, ready: p.rdy === 1,");

rep(
  "        `<div class=\"row${p.id === myId ? ' me' : ''}\">${esc(p.name)}　Lv.${p.lv}　💀${p.kills}</div>`",
  "        `<div class=\"row${p.id === myId ? ' me' : ''}\">${p.host ? '👑 ' : ''}${esc(p.name)}　Lv.${p.lv}　💀${p.kills}${p.ready ? '　✔' : ''}</div>`");

rep(
  "    } else if (panelKey !== 'next') {\n      showNext(my);",
  "    } else if (my.ready) {\n      showWaiting(my);\n    } else if (panelKey !== 'next') {\n      showNext(my);");

rep(
  "  function closePanel() {",
  `  function showWaiting(my) {
    panelOpen = true;
    panelKey = 'wait';
    $('levelup').classList.remove('hidden');
    $('cards').innerHTML = '';
    $('rerollBtn').classList.add('hidden');
    $('nextBtn').classList.add('hidden');
    $('lvtitle').textContent = '第 ' + my.stage + ' 关 通过！';
    const waiters = [...P.values()].filter(p => p.intermission && !p.ready);
    $('lvsub').textContent = waiters.length
      ? '等 ' + waiters.map(p => p.name).join('、') + ' 点「进入下一关」'
      : '全员准备，出发…';
  }

  function closePanel() {`);

fs.writeFileSync(f, s, 'utf8');
console.log('patched');
