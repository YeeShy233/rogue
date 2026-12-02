import fs from 'fs';

// ① game.js：只剩 WNAME 一行
{
  let s = fs.readFileSync('public/game.fix.js', 'utf8');
  const good = "  const WNAME = { shield: '回旋盾', chain: '闪电链', burst: '三连发', flame: '喷火', frost: '冰霜圈', dagger: '追踪飞刀' };";
  const bad = s.split('\n').find(l => l.includes('const WNAME'));
  s = s.replace(bad, good);
  fs.writeFileSync('public/game.js', s, 'utf8');
  console.log('game.js written', s.length);
}

// ② index.html：逐处恢复被吞字符
{
  let s = fs.readFileSync('public/index.fix.html', 'utf8');
  const fixes = [
    ['<div id="stats">\uFFFD?12', '<div id="stats">⚔ 12'],
    ['<div id="stagebox">\uFFFD?1 关', '<div id="stagebox">第 1 关'],
    ['<span id="roomtxt">房间 1 \uFFFD?</span>', '<span id="roomtxt">房间 1 人</span>'],
    ['title="暂停 / 继续 (ESC \uFFFD?P)">\uFFFD?</button>', 'title="暂停 / 继续 (ESC 或 P)">⏸</button>'],
    ['ESC \uFFFD?P 暂停', 'ESC 或 P 暂停'],
    ['>进入下一\uFFFD?</button>', '>进入下一关</button>'],
    ['你倒了…\uFFFD?3 秒后自动复活', '你倒了……3 秒后自动复活'],
    ['<div class="pausetxt">暂停\uFFFD?</div>', '<div class="pausetxt">暂停中</div>'],
    ['<div class="pausehint">\uFFFD?ESC 继续</div>', '<div class="pausehint">按 ESC 继续</div>'],
    ['title="点一下复\uFFFD?">\uFFFD?</div>', 'title="点一下复制">…</div>'],
    ['<div id="rotatetip" class="hidden">\uFFFD?横屏玩更顺手</div>', '<div id="rotatetip" class="hidden">📱 横屏玩更顺手</div>'],
  ];
  let miss = [];
  for (const [a, b] of fixes) {
    if (!s.includes(a)) { miss.push(a); continue; }
    s = s.split(a).join(b);
  }
  fs.writeFileSync('public/index.html', s, 'utf8');
  console.log('index.html written', s.length, 'miss', miss.length);
  miss.forEach(m => console.log('MISS', JSON.stringify(m)));
  console.log('remaining bad', (s.match(/\uFFFD/g) || []).length);
}
