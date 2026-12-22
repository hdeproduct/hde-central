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


export const ok = (r) => { assert.ok(r.success, JSON.stringify(r)); return r.data; };
export const code = (r) => { assert.equal(r.success, false, 'expected failure'); return r.error.code; };

// Order with `qty` units of an INTERNAL-assembly product, confirmed, units numbered with serials.
export function world(qty = 2, assembly = 'INTERNAL') {
  const g = boot(), { customer, product } = seed(g), A = (a, p) => g.call(a, p, g.admin);
  ok(A('master.update', { entity: 'product', id: product.product_id, data: { requires_assembly: assembly !== 'NONE', assembly_type_default: assembly } }));
  const pic = ok(A('master.create', { entity: 'pic', data: { pic_name: 'Budi' } }));
  const vendor = ok(A('master.create', { entity: 'vendor', data: { vendor_name: 'Vendor X' } }));
  const o = ok(A('order.create', { customer_id: customer.customer_id, order_date: '2026-12-01', items: [{ product_id: product.product_id, quantity: qty }] })).order;
  ok(A('order.updateStatus', { order_id: o.order_id, status: 'VALIDATED' })); ok(A('order.updateStatus', { order_id: o.order_id, status: 'CONFIRMED' }));
  const units = ok(A('unit.list', { order_id: o.order_id, sort: 'unit_id', dir: 'asc', pageSize: 100 })).rows;
  units.forEach((u, i) => ok(A('unit.updateSerial', { unit_id: u.unit_id, serial_number: `SN-${o.order_id.slice(-3)}-${i + 1}` })));
  const tpl = { category_id: product.category_id, template_name: 'Uji', version: '1', effective_date: '2026-01-01', items: [{ item_name: 'Layar', inspection_method: 'visual' }, { item_name: 'Suara', inspection_method: 'tes', is_mandatory: true }, { item_name: 'Aksesori', is_mandatory: false }] };
  return { g, A, customer, product, pic, vendor, order: o, units, tpl, product };
}
export const finishAssembly = (w, ids) => {
  ok(w.A('assembly.assign', { unit_ids: ids, pic_id: w.pic.pic_id, target_date: '2026-12-20' }));
  w.A('assembly.list', { pageSize: 100 });
  const asm = ok(w.A('assembly.list', { pageSize: 100 })).rows.filter((a) => ids.includes(a.unit_id));
  asm.forEach((a) => ok(w.A('assembly.complete', { assembly_id: a.assembly_id, completion_date: '2026-12-10' })));
};
export const passItems = (w, qcId, over = {}) => ok(w.A('qc.getDetail', { qc_id: qcId })).details.map((d) => ({ template_item_id: d.template_item_id, result: over[d.item_name_snapshot] || 'PASS', notes: over[d.item_name_snapshot] === 'FAIL' ? 'retak' : '' }));
export const inspect = (w, unitId) => ok(w.A('qc.createInspection', { unit_id: unitId, inspector_pic_id: w.pic.pic_id, inspection_date: '2026-12-11' }));
export const passQc = (w, unitId) => { const q = inspect(w, unitId); ok(w.A('qc.submitResult', { qc_id: q.qc_id, details: passItems(w, q.qc_id) })); return q; };


// Ships and receives every unit of the world's order: returns the unit ids. Uses real API calls end to end.
export function deliverAll(w) {
  const ids = w.units.map((u) => u.unit_id);
  if (w.units[0].assembly_status !== 'NOT_REQUIRED') finishAssembly(w, ids);
  ok(w.A('qc.createTemplate', w.tpl));
  ids.forEach((id) => passQc(w, id));
  const d = ok(w.A('delivery.create', { order_id: w.order.order_id, scheduled_date: '2026-12-20', delivery_address: 'Jl. A', unit_ids: ids }));
  ok(w.A('delivery.updateStatus', { delivery_id: d.delivery_id, status: 'READY' }));
  ok(w.A('delivery.updateStatus', { delivery_id: d.delivery_id, status: 'SHIPPED', actual_ship_date: '2026-12-21' }));
  ok(w.A('delivery.confirmReceived', { delivery_id: d.delivery_id, received_date: '2026-12-22', receiver_name: 'Andi' }));
  return ids;
}
