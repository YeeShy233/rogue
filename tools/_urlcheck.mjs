/* _urlcheck.mjs - 探一个 URL 的状态码/字节数/耗时
   用法：node tools\_urlcheck.mjs http://7038c0e3.r6.cpolar.cn/healthz */
import http from 'http';
import https from 'https';

const url = process.argv[2] || 'http://127.0.0.1:8731/healthz';
const mod = url.startsWith('https') ? https : http;
const t0 = Date.now();
mod.get(url, { timeout: 15000 }, (r) => {
  let n = 0;
  r.on('data', (c) => { n += c.length; });
  r.on('end', () => console.log('status', r.statusCode, 'bytes', n, 'ms', Date.now() - t0));
}).on('error', (e) => console.log('ERR', e.message));
