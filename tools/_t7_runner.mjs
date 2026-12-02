import { spawn } from 'node:child_process';
import http from 'node:http';

/* 每个测试启动独立 server，测毕即终止，避免残留上一局的 phase/座位 */
const test = process.argv[2];
const port = process.env.PORT || '8799';
const serverFile = process.env.SERVER_FILE || 'tools/_audit_server.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function health() {
  return new Promise((res) => {
    const req = http.get('http://127.0.0.1:' + port + '/healthz', (r) => { r.resume(); r.on('end', () => res(true)); });
    req.on('error', () => res(false));
    req.setTimeout(2000, () => { req.destroy(); res(false); });
  });
}
async function waitHealth() {
  for (let i = 0; i < 40; i++) { if (await health()) return true; await wait(250); }
  return false;
}

const server = spawn(process.execPath, [serverFile], { env: { ...process.env, PORT: port }, stdio: 'inherit' });
let code = 1;
try {
  if (!(await waitHealth())) { console.log('!! server 起不来'); }
  else {
    const child = spawn(process.execPath, [test], { env: { ...process.env, PORT: port }, stdio: 'inherit' });
    code = await new Promise((res) => child.on('exit', res));
  }
} finally {
  server.kill();
  await wait(300);
  process.exit(code || 0);
}
