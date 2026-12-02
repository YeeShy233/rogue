import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';

const url = 'https://www.cpolar.com/static/downloads/releases/3.3.12/cpolar-stable-windows-amd64-setup.zip';
const outDir = path.resolve('D:/DeepSeek Harness/WORKPLACE/1/game/rogue/tools/cpolar');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'cpolar-stable-windows-amd64-setup.zip');

function fetchOnce(u, redirects = 0) {
  return new Promise((res, rej) => {
    https.get(u, { timeout: 60000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && redirects < 6) {
        r.resume();
        return res(fetchOnce(new URL(r.headers.location, u).href, redirects + 1));
      }
      if (r.statusCode !== 200) { r.resume(); return rej(new Error('status ' + r.statusCode)); }
      const total = Number(r.headers['content-length'] || 0);
      const fd = fs.openSync(out, 'w');
      let got = 0, last = 0;
      r.on('data', (d) => {
        fs.writeSync(fd, d);
        got += d.length;
        if (Date.now() - last > 3000) {
          last = Date.now();
          console.log(`downloaded ${(got / 1048576).toFixed(2)} MB` + (total ? ` / ${(total / 1048576).toFixed(2)} MB` : ''));
        }
      });
      r.on('end', () => { fs.closeSync(fd); res({ got, total }); });
      r.on('error', rej);
    }).on('error', rej);
  });
}

const r = await fetchOnce(url);
console.log('done', r.got, 'bytes');
