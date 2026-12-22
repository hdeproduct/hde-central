import assert from 'node:assert/strict';
import { createGas } from './gas.js';

// hashPassword is private to Auth; expose it for fixtures via the same algorithm.
function withHash(g) {
  g.run(`var TEST_HASH=function(pw,salt){var h=salt;for(var i=0;i<1500;i++){h=Utilities.base64Encode(Utilities.computeHmacSha256Signature(h+i,pw));}return h;}`);
}
export function boot() {
  const g = createGas();
  withHash(g);
  g.run('initializeHDeCentral()');
  let pw = '';
  g.ctx.console = { log: (m) => { const x = /: (\S+) \(wajib/.exec(String(m)); if (x) pw = x[1]; }, error() {} };
  g.run("var P=PropertiesService.getScriptProperties();P.setProperty('INITIAL_ADMIN_EMAIL','boss@example.test');P.setProperty('INITIAL_ADMIN_NAME','Boss');createInitialSuperAdmin()");
  for (const [email, role] of [['admin@example.test', 'ADMIN_HDE'], ['lead@example.test', 'LEAD_PBS']]) {
    g.run(`Db.insert('M_User',{user_id:newId('USR'),full_name:'${role}',email:'${email}',role_id:'${role}',is_active:true,password_salt:'s',password_hash:TEST_HASH('Passw0rd-12345','s'),must_change_password:false})`);
  }
  const tok = (email, p) => { const r = g.call('auth.login', { email, password: p }); assert.ok(r.success, JSON.stringify(r)); return r.data.token; };
  g.tempPw = pw;
  g.sa = tok('boss@example.test', pw);
  g.admin = tok('admin@example.test', 'Passw0rd-12345');
  g.lead = tok('lead@example.test', 'Passw0rd-12345');
  return g;
}

export function seed(g) {
  const cat = g.call('master.list', { entity: 'category' }, g.admin).data.rows.find((c) => c.category_code === 'IFP');
  const cus = g.call('master.create', { entity: 'customer', data: { customer_name: 'PT Contoh' } }, g.admin);
  assert.ok(cus.success, JSON.stringify(cus));
  const prod = g.call('master.create', { entity: 'product', data: { category_id: cat.category_id, product_code: 'T-1', product_name: 'Uji Panel', model: 'M1', requires_assembly: false } }, g.admin);
  assert.ok(prod.success, JSON.stringify(prod));
  return { customer: cus.data, product: prod.data };
}

