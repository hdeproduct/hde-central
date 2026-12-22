import test from 'node:test';
import assert from 'node:assert/strict';
import { createGas } from './helpers/gas.js';

// hashPassword is private to Auth; expose it for fixtures via the same algorithm.
function withHash(g) {
  g.run(`var TEST_HASH=function(pw,salt){var h=salt;for(var i=0;i<1500;i++){h=Utilities.base64Encode(Utilities.computeHmacSha256Signature(h+i,pw));}return h;}`);
}
function boot() {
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

function seed(g) {
  const cat = g.call('master.list', { entity: 'category' }, g.admin).data.rows.find((c) => c.category_code === 'IFP');
  const cus = g.call('master.create', { entity: 'customer', data: { customer_name: 'PT Contoh' } }, g.admin);
  assert.ok(cus.success, JSON.stringify(cus));
  const prod = g.call('master.create', { entity: 'product', data: { category_id: cat.category_id, product_code: 'T-1', product_name: 'Uji Panel', model: 'M1', requires_assembly: false } }, g.admin);
  assert.ok(prod.success, JSON.stringify(prod));
  return { customer: cus.data, product: prod.data };
}

test('initialization is idempotent and keeps data', () => {
  const g = boot();
  const shape = () => g.sheets.filter((s) => s.name !== 'T_Activity_Log').map((s) => s.getLastRow()).join(); // the audit log legitimately grows
  const before = shape();
  const r = g.run('initializeHDeCentral()');
  assert.equal(r.ok, true, JSON.stringify(r.steps.validation));
  assert.equal(shape(), before);
  assert.equal(g.folders.length, 38); // root + 9 + 28
  assert.equal(g.run('Db.list("M_Role").length'), 3);
  assert.equal(g.sheets.some((s) => s.name === 'Sheet1'), false);
});

test('auth: wrong password, unknown action, no token, RBAC', () => {
  const g = boot();
  assert.equal(g.call('auth.login', { email: 'boss@example.test', password: 'nope' }).error.code, 'INVALID_CREDENTIALS');
  assert.equal(g.call('order.list', {}).error.code, 'UNAUTHENTICATED');
  assert.equal(g.call('nothing.here', {}, g.sa).error.code, 'NOT_FOUND');
  assert.equal(g.call('system.initialize', {}, g.admin).error.code, 'FORBIDDEN');
  assert.equal(g.call('system.getConfiguration', {}, g.lead).error.code, 'FORBIDDEN');
  assert.equal(g.call('order.create', { items: [] }, g.lead).error.code, 'FORBIDDEN');
  assert.ok(g.call('order.list', {}, g.lead).success);
  assert.equal(g.call('system.getStatus', {}, g.admin).data.ok, true);
});

test('auth: lockout after repeated failures', () => {
  const g = boot();
  for (let i = 0; i < 5; i++) g.call('auth.login', { email: 'lead@example.test', password: 'bad' });
  assert.equal(g.call('auth.login', { email: 'lead@example.test', password: 'Passw0rd-12345' }).error.code, 'LOCKED');
});

test('order: validation, multi-item, sequential id, audit', () => {
  const g = boot(), { customer, product } = seed(g);
  const base = { customer_id: customer.customer_id, order_date: '2026-12-01', items: [{ product_id: product.product_id, quantity: 2 }] };
  assert.equal(g.call('order.create', { ...base, items: [] }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('order.create', { ...base, items: [{ product_id: product.product_id, quantity: 0 }] }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('order.create', { ...base, items: [{ product_id: product.product_id, quantity: 1.5 }] }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('order.create', { ...base, customer_id: 'X' }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('order.create', { ...base, target_delivery: '2026-11-01' }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.run('Db.list("T_Order").length'), 0, 'failed creates must write nothing');
  const a = g.call('order.create', { ...base, items: [{ product_id: product.product_id, quantity: 2 }, { product_id: product.product_id, quantity: 3 }] }, g.admin);
  const b = g.call('order.create', base, g.admin);
  assert.ok(a.success && b.success);
  assert.match(a.data.order.order_id, /^HDE-ORD-\d{4}-000001$/);
  assert.match(b.data.order.order_id, /-000002$/);
  assert.equal(a.data.items.length, 2);
  assert.equal(a.data.items[0].assembly_type, 'NONE');
  assert.equal(g.call('order.getDetail', { order_id: a.data.order.order_id }, g.lead).data.activity.length, 1);
});

test('units: generated on CONFIRMED, count matches quantity, idempotent, IDs unique', () => {
  const g = boot(), { customer, product } = seed(g);
  const o = g.call('order.create', { customer_id: customer.customer_id, order_date: '2026-12-01', items: [{ product_id: product.product_id, quantity: 2 }, { product_id: product.product_id, quantity: 3 }] }, g.admin).data.order;
  assert.equal(g.call('order.updateStatus', { order_id: o.order_id, status: 'CONFIRMED' }, g.admin).error.code, 'INVALID_STATE'); // must validate first
  assert.equal(g.call('unit.generate', { order_id: o.order_id }, g.admin).error.code, 'INVALID_STATE');
  assert.ok(g.call('order.updateStatus', { order_id: o.order_id, status: 'VALIDATED' }, g.admin).success);
  assert.ok(g.call('order.updateStatus', { order_id: o.order_id, status: 'CONFIRMED' }, g.admin).success);
  const units = g.call('unit.list', { order_id: o.order_id, pageSize: 100 }, g.admin).data;
  assert.equal(units.total, 5);
  assert.equal(new Set(units.rows.map((u) => u.unit_id)).size, 5);
  assert.match(units.rows[0].unit_id, /^HDE-UNIT-\d{4}-\d{6}$/);
  assert.ok(units.rows.every((u) => u.unit_status === 'PENDING_SERIAL' && u.assembly_status === 'NOT_REQUIRED' && u.delivery_status === 'NOT_READY' && u.warranty_start === ''));
  assert.equal(g.call('unit.generate', { order_id: o.order_id }, g.admin).data.created, 0);
  assert.equal(g.call('unit.list', { order_id: o.order_id }, g.admin).data.total, 5);
  const item = g.call('order.getDetail', { order_id: o.order_id }, g.admin).data.items[0];
  assert.equal(g.call('order.updateItem', { item_id: item.item_id, quantity: 9 }, g.admin).error.code, 'INVALID_STATE');
});

test('serial numbers: pending, unique globally (case-insensitive), change needs reason, history kept', () => {
  const g = boot(), { customer, product } = seed(g);
  const mk = () => { const o = g.call('order.create', { customer_id: customer.customer_id, order_date: '2026-12-01', items: [{ product_id: product.product_id, quantity: 2 }] }, g.admin).data.order;
    g.call('order.updateStatus', { order_id: o.order_id, status: 'VALIDATED' }, g.admin); g.call('order.updateStatus', { order_id: o.order_id, status: 'CONFIRMED' }, g.admin);
    return g.call('unit.list', { order_id: o.order_id, sort: 'unit_id', dir: 'asc' }, g.admin).data.rows; };
  const [u1, u2] = mk(), [u3] = mk();
  assert.equal(g.call('unit.updateSerial', { unit_id: u1.unit_id, serial_number: 'ab' }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('unit.updateSerial', { unit_id: u1.unit_id, serial_number: 'a b!' }, g.admin).error.code, 'VALIDATION_ERROR');
  const set = g.call('unit.updateSerial', { unit_id: u1.unit_id, serial_number: ' sn-0001 ' }, g.admin);
  assert.equal(set.data.serial_number, 'SN-0001');
  assert.equal(set.data.unit_status, 'REGISTERED');
  assert.equal(g.call('unit.updateSerial', { unit_id: u2.unit_id, serial_number: 'SN-0001' }, g.admin).error.code, 'DUPLICATE');
  assert.equal(g.call('unit.updateSerial', { unit_id: u3.unit_id, serial_number: 'sn-0001' }, g.admin).error.code, 'DUPLICATE');
  assert.equal(g.call('unit.updateSerial', { unit_id: u1.unit_id, serial_number: 'SN-0002' }, g.admin).error.code, 'VALIDATION_ERROR'); // reason required
  assert.ok(g.call('unit.updateSerial', { unit_id: u1.unit_id, serial_number: 'SN-0002', reason: 'salah input' }, g.admin).success);
  assert.ok(g.call('unit.updateSerial', { unit_id: u2.unit_id, serial_number: 'SN-0001' }, g.admin).success, 'freed SN can be reused');
  const h = g.call('unit.getHistory', { unit_id: u1.unit_id }, g.lead).data.history;
  assert.deepEqual(h.filter((x) => x.field_name === 'serial_number').map((x) => `${x.old_value}>${x.new_value}`).sort(), ['>SN-0001', 'SN-0001>SN-0002']);
  assert.equal(g.call('unit.updateSerial', { unit_id: u1.unit_id, serial_number: 'SN-9' }, g.lead).error.code, 'FORBIDDEN');
});

test('order lifecycle: hold/resume, cancel needs reason and cancels units, completion guarded', () => {
  const g = boot(), { customer, product } = seed(g);
  const o = g.call('order.create', { customer_id: customer.customer_id, order_date: '2026-12-01', items: [{ product_id: product.product_id, quantity: 1 }] }, g.admin).data.order;
  const st = (status, reason) => g.call('order.updateStatus', { order_id: o.order_id, status, reason }, g.admin);
  assert.equal(st('ON_HOLD').error.code, 'VALIDATION_ERROR');
  st('VALIDATED'); st('CONFIRMED');
  assert.ok(st('ON_HOLD', 'menunggu PO').success);
  assert.equal(st('IN_PROGRESS').error.code, 'INVALID_STATE'); // resume only to the status held from
  assert.ok(st('CONFIRMED').success);
  assert.ok(st('IN_PROGRESS').success);
  assert.equal(st('COMPLETED').error.code, 'INVALID_STATE'); // units not delivered
  assert.equal(st('CANCELLED').error.code, 'VALIDATION_ERROR');
  assert.ok(st('CANCELLED', 'customer batal').success);
  assert.equal(g.call('unit.list', { order_id: o.order_id }, g.admin).data.rows[0].unit_status, 'CANCELLED');
  assert.equal(g.call('order.update', { order_id: o.order_id, notes: 'x' }, g.admin).error.code, 'INVALID_STATE');
});

test('master data: unique product code, JSON spec validation, audit trail, lead is read-only', () => {
  const g = boot(), { product } = seed(g);
  assert.equal(g.call('master.create', { entity: 'product', data: { category_id: product.category_id, product_code: 't-1', product_name: 'Dup', model: 'x' } }, g.admin).error.code, 'DUPLICATE');
  assert.equal(g.call('master.create', { entity: 'product', data: { category_id: 'nope', product_code: 'Z', product_name: 'Z', model: 'x' } }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('master.update', { entity: 'product', id: product.product_id, data: { default_specification_json: '[1]' } }, g.admin).error.code, 'VALIDATION_ERROR');
  assert.ok(g.call('master.update', { entity: 'product', id: product.product_id, data: { warranty_months: 12, default_specification_json: '{"size":"75"}' } }, g.admin).success);
  assert.equal(g.call('master.create', { entity: 'vendor', data: { vendor_name: 'V' } }, g.lead).error.code, 'FORBIDDEN');
  assert.ok(g.run(`Db.list('T_Activity_Log').some(function(a){return a.reference_id==='${product.product_id}'&&a.field_name==='warranty_months'})`));
});

test('first login: must change password before anything else, same session then works', () => {
  const g = boot();
  const blocked = g.call('order.list', {}, g.sa);
  assert.equal(blocked.error.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.ok(g.call('system.getCurrentUser', {}, g.sa).success);
  assert.equal(g.call('auth.changePassword', { oldPassword: 'wrong-pass-123', newPassword: 'NewPassw0rd-99' }, g.sa).error.code, 'INVALID_CREDENTIALS');
  assert.equal(g.call('order.list', {}, g.sa).error.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal(g.call('auth.changePassword', { oldPassword: g.tempPw, newPassword: 'short1' }, g.sa).error.code, 'VALIDATION_ERROR');
  assert.equal(g.call('auth.changePassword', { oldPassword: g.tempPw, newPassword: 'onlyletterspassword' }, g.sa).error.code, 'VALIDATION_ERROR');
  assert.ok(g.call('auth.changePassword', { oldPassword: g.tempPw, newPassword: 'NewPassw0rd-99' }, g.sa).success);
  assert.ok(g.call('order.list', {}, g.sa).success, 'same session works after the change');
  assert.equal(g.call('auth.login', { email: 'boss@example.test', password: g.tempPw }).error.code, 'INVALID_CREDENTIALS');
  assert.equal(g.call('auth.login', { email: 'boss@example.test', password: 'NewPassw0rd-99' }).data.user.mustChangePassword, false);
});
