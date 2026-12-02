/* _idcheck.mjs - 查 game.js 引用的 DOM id 在 index.html 里是否都存在 */
import { readFileSync } from 'node:fs';
const js = readFileSync(new URL('../public/game.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const ids = new Set();
for (const m of js.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)) ids.add(m[1]);
for (const m of js.matchAll(/getElementById\('([A-Za-z0-9_-]+)'\)/g)) ids.add(m[1]);
const have = new Set([...html.matchAll(/id="([A-Za-z0-9_-]+)"/g)].map((m) => m[1]));
const miss = [...ids].filter((x) => !have.has(x));
console.log('js 引用 id:', ids.size, '| html 定义:', have.size);
console.log('缺失:', miss.length ? miss.join(', ') : '无');
