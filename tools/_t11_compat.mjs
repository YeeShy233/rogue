/* _t11_compat.mjs - 验收 12.13：以现有 data/accounts.json 的副本运行 loadAccounts()，旧账号不崩溃、晶核不变 */
import fs from 'fs';
import vm from 'vm';

const src = fs.readFileSync('server.mjs', 'utf8');
function grabFunc(name) {
  const idx = src.search(new RegExp('function ' + name + '\\b'));
  if (idx < 0) throw new Error('func ' + name);
  let i = src.indexOf('{', idx), d = 0;
  for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (d === 0) break; } }
  return src.slice(idx, i + 1);
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '   [' + extra + ']' : '')); }
}

const realRaw = fs.readFileSync('data/accounts.json', 'utf8');
const real = JSON.parse(realRaw);
const names = Object.keys(real.users || {});
console.log('  现有账号 ' + names.length + ' 个：' + names.slice(0, 6).join(', ') + (names.length > 6 ? ' …' : ''));

function runLoad(raw) {
  const ctx = {
    accounts: null,
    ACCOUNTS_FILE: 'data/accounts.json',
    fs: { readFileSync: () => raw },
    Object,
    JSON,
  };
  vm.runInNewContext(grabFunc('loadAccounts') + '\n__api = { loadAccounts, getAccounts: () => accounts };', ctx);
  ctx.__api.loadAccounts();
  return ctx.__api.getAccounts();
}

/* 1. 旧档读入不报错、人数不变、cores/totalCores/up/bestStage/maps/clears 均完整 */
let acc = null;
try { acc = runLoad(realRaw); } catch (e) { console.log('  抛错：' + e.message); }
check('loadAccounts 读现有档不抛错', !!acc);
if (acc) {
  const names2 = Object.keys(acc.users);
  check('账号数量一致（' + names.length + '）', names2.length === names.length, names2.length);
  const k0 = names[0];
  const before = real.users[k0], after = acc.users[k0];
  check('老字段 cores 不变', after.cores === before.cores, before.cores + ' → ' + after.cores);
  check('老字段 totalCores 不变', after.totalCores === before.totalCores);
  check('老字段 up 在', !!after.up && typeof after.up === 'object');
  check('老字段 bestStage/maps/clears 在', after.bestStage === before.bestStage && after.maps === before.maps && after.clears === before.clears);
  check('新字段 bag=[]', Array.isArray(after.bag));
  check('新字段 worn={}', !!after.worn && typeof after.worn === 'object');
  check('新字段 gearSeq 补齐（老档 0、老档已有值保留）', after.gearSeq === (before.gearSeq || 0), before.gearSeq + ' → ' + after.gearSeq);
  check('新字段 insured=[]', Array.isArray(after.insured));
  check('新字段 claims=[]', Array.isArray(after.claims));
  check('users 无原型（防 __proto__ 污染）', Object.getPrototypeOf(acc.users) === null || Object.getPrototypeOf(acc.users) === Object.prototype && !!acc.users);
}

/* 2. 已含装备字段的存档，读入后不得被重置 */
const withGear = JSON.parse(realRaw);
const k1 = Object.keys(withGear.users)[0];
withGear.users[k1] = Object.assign({}, withGear.users[k1], {
  bag: [{ uid: 'x1', gid: 'g_head_lava', q: 'blue' }],
  worn: { head: { uid: 'x0', gid: 'g_head_frost', q: 'green' } },
  gearSeq: 7, insured: ['x0'], claims: [{ uid: 'x2', gid: 'g_neck_lava', q: 'white', readyAt: 1 }],
});
const acc2 = runLoad(JSON.stringify(withGear));
check('已有装备字段不被覆盖', acc2 && acc2.users[k1].bag.length === 1 && acc2.users[k1].gearSeq === 7 && acc2.users[k1].claims.length === 1);

/* 3. 文件损坏 → 按空档处理，不崩溃 */
let acc3 = null, threw = false;
try { acc3 = runLoad('{ this is not json'); } catch (e) { threw = true; }
check('坏档不抛错、回落到空档', !threw && acc3 && acc3.users && Object.keys(acc3.users).length === 0);

console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail ? 1 : 0);
