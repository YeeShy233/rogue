import https from 'node:https';
import fs from 'node:fs';

function get(u, redirects = 0) {
  return new Promise((res, rej) => {
    https.get(u, { timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && redirects < 5) {
        r.resume();
        return res(get(new URL(r.headers.location, u).href, redirects + 1));
      }
      const chunks = [];
      r.on('data', (d) => chunks.push(d));
      r.on('end', () => res({ code: r.statusCode, headers: r.headers, buf: Buffer.concat(chunks) }));
    }).on('error', rej);
  });
}

const page = await get('https://www.cpolar.com/download');
const html = page.buf.toString('utf8');
console.log('page', page.code, html.length);
const links = [...new Set([...html.matchAll(/href="([^"]*(?:zip|msi|exe)[^"]*)"/gi)].map((m) => m[1]))];
console.log(links.slice(0, 20).join('\n') || 'none');
