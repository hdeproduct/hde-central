import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, seed } from './helpers/fixtures.js';

const ok = (r) => { assert.ok(r.success, JSON.stringify(r)); return r.data; };
const code = (r) => { assert.equal(r.success, false, 'expected failure'); return r.error.code; };

// Order with `qty` units of an INTERNAL-assembly product, confirmed, units numbered with serials.
function world(qty = 2, assembly = 'INTERNAL') {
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
const finishAssembly = (w, ids) => {
  ok(w.A('assembly.assign', { unit_ids: ids, pic_id: w.pic.pic_id, target_date: '2026-12-20' }));
  w.A('assembly.list', { pageSize: 100 });
  const asm = ok(w.A('assembly.list', { pageSize: 100 })).rows.filter((a) => ids.includes(a.unit_id));
  asm.forEach((a) => ok(w.A('assembly.complete', { assembly_id: a.assembly_id, completion_date: '2026-12-10' })));
};
const passItems = (w, qcId, over = {}) => ok(w.A('qc.getDetail', { qc_id: qcId })).details.map((d) => ({ template_item_id: d.template_item_id, result: over[d.item_name_snapshot] || 'PASS', notes: over[d.item_name_snapshot] === 'FAIL' ? 'retak' : '' }));
const inspect = (w, unitId) => ok(w.A('qc.createInspection', { unit_id: unitId, inspector_pic_id: w.pic.pic_id, inspection_date: '2026-12-11' }));
const passQc = (w, unitId) => { const q = inspect(w, unitId); ok(w.A('qc.submitResult', { qc_id: q.qc_id, details: passItems(w, q.qc_id) })); return q; };

test('assembly: assign rules, progress log, hold needs blocker, complete, cancel + reassign', () => {
  const w = world(2), [u1, u2] = w.units, A = w.A;
  assert.equal(code(A('assembly.assign', { unit_ids: [u1.unit_id], pic_id: w.pic.pic_id })), 'VALIDATION_ERROR'); // target date missing
  const base = { unit_ids: [u1.unit_id], pic_id: w.pic.pic_id, target_date: '2026-12-20' };
  ok(A('assembly.assign', base));
  assert.equal(code(A('assembly.assign', base)), 'INVALID_STATE'); // already has assembly
  assert.equal(w.g.call('order.getDetail', { order_id: w.order.order_id }, w.g.admin).data.order.order_status, 'IN_PROGRESS', 'first activity starts the order');
  const a = ok(A('assembly.list', {})).rows[0];
  assert.equal(a.status, 'SCHEDULED');
  assert.equal(code(A('assembly.updateProgress', { assembly_id: a.assembly_id, progress_percent: 40 })), 'VALIDATION_ERROR'); // description required
  assert.equal(code(A('assembly.updateProgress', { assembly_id: a.assembly_id, progress_percent: 100, description: 'x' })), 'VALIDATION_ERROR');
  assert.equal(code(A('assembly.updateProgress', { assembly_id: a.assembly_id, progress_percent: 40, status: 'ON_HOLD', description: 'tunggu part' })), 'VALIDATION_ERROR'); // blocker
  const r = ok(A('assembly.updateProgress', { assembly_id: a.assembly_id, progress_percent: 40, description: 'rangka selesai', activity_date: '2026-12-05' }));
  assert.equal(r.status, 'IN_PROGRESS');
  ok(A('assembly.updateProgress', { assembly_id: a.assembly_id, progress_percent: 30, status: 'ON_HOLD', blocker: 'menunggu panel', description: 'rework' }));
  const h = ok(A('assembly.getHistory', { assembly_id: a.assembly_id })).history;
  assert.deepEqual(h.map((x) => `${x.previous_progress}>${x.current_progress}`), ['40>30', '0>40']);
  assert.equal(w.g.call('unit.list', { order_id: w.order.order_id, pageSize: 100 }, w.g.admin).data.rows.find((u) => u.unit_id === u1.unit_id).assembly_status, 'ON_HOLD');
  assert.equal(code(A('assembly.complete', { assembly_id: a.assembly_id })), 'VALIDATION_ERROR'); // completion date
  ok(A('assembly.complete', { assembly_id: a.assembly_id, completion_date: '2026-12-12' }));
  assert.equal(code(A('assembly.updateProgress', { assembly_id: a.assembly_id, progress_percent: 50, description: 'x' })), 'INVALID_STATE');
  // cancel -> unit is assignable again; the cancelled record stays
  ok(A('assembly.assign', { unit_ids: [u2.unit_id], pic_id: w.pic.pic_id, target_date: '2026-12-20' }));
  const a2 = ok(A('assembly.list', {})).rows.find((x) => x.unit_id === u2.unit_id);
  assert.equal(code(A('assembly.cancel', { assembly_id: a2.assembly_id })), 'VALIDATION_ERROR');
  ok(A('assembly.cancel', { assembly_id: a2.assembly_id, reason: 'salah unit' }));
  ok(A('assembly.assign', { unit_ids: [u2.unit_id], pic_id: w.pic.pic_id, target_date: '2026-12-22' }));
  assert.equal(ok(A('assembly.list', {})).total, 3);
});

test('assembly: VENDOR needs vendor, NONE needs no assembly', () => {
  const v = world(1, 'VENDOR');
  assert.equal(code(v.A('assembly.assign', { unit_ids: [v.units[0].unit_id], pic_id: v.pic.pic_id, target_date: '2026-12-20' })), 'VALIDATION_ERROR');
  ok(v.A('assembly.assign', { unit_ids: [v.units[0].unit_id], pic_id: v.pic.pic_id, vendor_id: v.vendor.vendor_id, target_date: '2026-12-20' }));
  assert.equal(ok(v.A('assembly.list', {})).rows[0].vendor_name, 'Vendor X');
  const n = world(1, 'NONE');
  assert.equal(n.units[0].assembly_status, 'NOT_REQUIRED');
  assert.equal(code(n.A('assembly.assign', { unit_ids: [n.units[0].unit_id], pic_id: n.pic.pic_id, target_date: '2026-12-20' })), 'INVALID_STATE');
});

test('qc: blocked without template, serial, or finished assembly; checklist rules; fail -> reinspection -> pass', () => {
  const w = world(1), A = w.A, u = w.units[0];
  assert.equal(code(A('qc.createInspection', { unit_id: u.unit_id, inspector_pic_id: w.pic.pic_id })), 'INVALID_STATE'); // assembly not done
  finishAssembly(w, [u.unit_id]);
  assert.equal(code(A('qc.createInspection', { unit_id: u.unit_id, inspector_pic_id: w.pic.pic_id })), 'QC_TEMPLATE_MISSING');
  assert.equal(code(A('qc.createTemplate', { ...w.tpl, items: [] })), 'VALIDATION_ERROR');
  ok(A('qc.createTemplate', w.tpl));
  assert.equal(code(A('qc.createTemplate', w.tpl)), 'DUPLICATE');
  const q1 = inspect(w, u.unit_id);
  assert.equal(q1.template_version, '1');
  assert.equal(code(A('qc.createInspection', { unit_id: u.unit_id, inspector_pic_id: w.pic.pic_id })), 'INVALID_STATE'); // open inspection exists
  const det = ok(A('qc.getDetail', { qc_id: q1.qc_id })).details;
  assert.equal(det.length, 3);
  // mandatory item missing
  assert.equal(code(A('qc.submitResult', { qc_id: q1.qc_id, details: [{ template_item_id: det[0].template_item_id, result: 'PASS' }] })), 'VALIDATION_ERROR');
  // FAIL without note
  assert.equal(code(A('qc.submitResult', { qc_id: q1.qc_id, details: det.map((d) => ({ template_item_id: d.template_item_id, result: d.item_name_snapshot === 'Layar' ? 'FAIL' : 'PASS' })), defect_summary: 'x' })), 'VALIDATION_ERROR');
  // FAIL without defect summary
  assert.equal(code(A('qc.submitResult', { qc_id: q1.qc_id, details: passItems(w, q1.qc_id, { Layar: 'FAIL' }) })), 'VALIDATION_ERROR');
  ok(A('qc.submitResult', { qc_id: q1.qc_id, details: passItems(w, q1.qc_id, { Layar: 'FAIL' }), defect_summary: 'layar retak, ganti panel' }));
  let unit = ok(A('unit.list', { order_id: w.order.order_id })).rows[0];
  assert.equal(unit.qc_status, 'FAIL'); assert.equal(unit.delivery_status, 'NOT_READY');
  assert.equal(code(A('qc.submitResult', { qc_id: q1.qc_id, details: passItems(w, q1.qc_id) })), 'INVALID_STATE'); // finished QC is immutable
  assert.equal(code(A('delivery.create', { order_id: w.order.order_id, scheduled_date: '2026-12-20', delivery_address: 'Jl. A', unit_ids: [u.unit_id] })), 'INVALID_STATE'); // FAIL blocks gate
  // reinspection links to the failed one and keeps old history
  const q2 = inspect(w, u.unit_id);
  assert.equal(q2.reinspection_of, q1.qc_id);
  ok(A('qc.submitResult', { qc_id: q2.qc_id, details: passItems(w, q2.qc_id) }));
  unit = ok(A('unit.list', { order_id: w.order.order_id })).rows[0];
  assert.equal(unit.qc_status, 'PASS'); assert.equal(unit.delivery_status, 'READY');
  assert.equal(ok(A('qc.getHistory', { unit_id: u.unit_id })).history.length, 2);
  assert.equal(code(A('qc.createInspection', { unit_id: u.unit_id, inspector_pic_id: w.pic.pic_id })), 'INVALID_STATE'); // already passed
  assert.equal(ok(A('qc.getDetail', { qc_id: q1.qc_id })).qc.qc_result, 'FAIL', 'old QC untouched');
});

test('qc: CONDITIONAL needs documented approval; template version snapshot survives a newer version', () => {
  const w = world(1), A = w.A, u = w.units[0];
  finishAssembly(w, [u.unit_id]);
  ok(A('qc.createTemplate', w.tpl));
  const q = inspect(w, u.unit_id);
  const d = passItems(w, q.qc_id, { Aksesori: 'FAIL' });
  assert.equal(code(A('qc.submitResult', { qc_id: q.qc_id, details: d, result: 'CONDITIONAL', defect_summary: 'baret kecil' })), 'VALIDATION_ERROR'); // no approval
  assert.equal(code(A('qc.submitResult', { qc_id: q.qc_id, details: passItems(w, q.qc_id), result: 'CONDITIONAL', defect_summary: 'x', approved_by: 'Kepala', approval_note: 'ok' })), 'VALIDATION_ERROR'); // nothing failed
  ok(A('qc.submitResult', { qc_id: q.qc_id, details: d, result: 'CONDITIONAL', defect_summary: 'baret kecil', approved_by: 'Kepala Teknik', approval_note: 'dapat diterima' }));
  const qc = ok(A('qc.getDetail', { qc_id: q.qc_id })).qc;
  assert.equal(qc.qc_result, 'CONDITIONAL'); assert.equal(qc.conditional_approved_by, 'Kepala Teknik');
  assert.equal(ok(A('unit.list', { order_id: w.order.order_id })).rows[0].delivery_status, 'READY');
  ok(A('qc.createTemplate', { ...w.tpl, version: '2', effective_date: '2026-12-02' }));
  assert.equal(ok(A('qc.getDetail', { qc_id: q.qc_id })).qc.template_version, '1');
});

test('delivery: gate, partial delivery, no double assignment, receipt rules, order completion', () => {
  const w = world(3), A = w.A, ids = w.units.map((u) => u.unit_id);
  finishAssembly(w, ids); ok(A('qc.createTemplate', w.tpl));
  const D = (p) => A('delivery.create', { order_id: w.order.order_id, scheduled_date: '2026-12-20', delivery_address: 'Jl. Contoh 1', ...p });
  assert.equal(code(D({ unit_ids: [ids[0]] })), 'INVALID_STATE'); // not QC'd
  ids.forEach((id) => passQc(w, id));
  assert.equal(code(D({ unit_ids: [] })), 'VALIDATION_ERROR');
  assert.equal(code(D({ unit_ids: ['HDE-UNIT-1900-000001'] })), 'VALIDATION_ERROR');
  assert.equal(code(D({ unit_ids: [ids[0], ids[0]] })), 'VALIDATION_ERROR');
  const d1 = ok(D({ unit_ids: [ids[0], ids[1]] }));
  assert.match(d1.delivery_number, /^HDE-DLV-\d{4}-000001$/);
  assert.equal(code(D({ unit_ids: [ids[1]] })), 'INVALID_STATE'); // already in an active delivery
  const d2 = ok(D({ unit_ids: [ids[2]] }));
  assert.equal(ok(A('delivery.getEligibleUnits', { order_id: w.order.order_id })).length, 0);
  // status rules
  const S = (id, status, extra) => A('delivery.updateStatus', { delivery_id: id, status, ...extra });
  assert.equal(code(S(d1.delivery_id, 'SHIPPED')), 'INVALID_STATE'); // must be READY first
  assert.equal(code(S(d1.delivery_id, 'DELIVERED')), 'INVALID_STATE'); // only via confirmReceived
  ok(S(d1.delivery_id, 'READY'));
  assert.equal(code(S(d1.delivery_id, 'SHIPPED')), 'VALIDATION_ERROR'); // ship date
  assert.equal(code(A('delivery.confirmReceived', { delivery_id: d1.delivery_id, received_date: '2026-12-21', receiver_name: 'Andi' })), 'INVALID_STATE'); // not shipped
  ok(S(d1.delivery_id, 'SHIPPED', { actual_ship_date: '2026-12-19', courier: 'JNE', tracking_number: 'T123' }));
  assert.equal(code(A('delivery.addUnits', { delivery_id: d1.delivery_id, unit_ids: [] })), 'INVALID_STATE');
  assert.equal(code(S(d1.delivery_id, 'CANCELLED', { reason: 'x' })), 'INVALID_STATE'); // cannot cancel after shipping
  ok(S(d1.delivery_id, 'IN_TRANSIT'));
  assert.equal(code(A('order.updateStatus', { order_id: w.order.order_id, status: 'CANCELLED', reason: 'batal' })), 'INVALID_STATE'); // units in delivery
  assert.equal(code(A('delivery.confirmReceived', { delivery_id: d1.delivery_id, received_date: '2026-12-21' })), 'VALIDATION_ERROR'); // receiver
  assert.equal(code(A('delivery.confirmReceived', { delivery_id: d1.delivery_id, received_date: '2026-12-18', receiver_name: 'Andi' })), 'VALIDATION_ERROR'); // before ship date
  assert.equal(code(A('delivery.confirmReceived', { delivery_id: d1.delivery_id, received_date: '2026-12-21', receiver_name: 'Andi', items: [{ unit_id: ids[1], received: false }] })), 'VALIDATION_ERROR'); // note required
  const done = ok(A('delivery.confirmReceived', { delivery_id: d1.delivery_id, received_date: '2026-12-21', receiver_name: 'Andi', bast_number: 'BAST-1', items: [{ unit_id: ids[1], received: false, notes: 'dus rusak' }] }));
  assert.equal(done.delivery_status, 'PARTIAL_DELIVERED');
  const st = (id) => ok(A('unit.list', { order_id: w.order.order_id, pageSize: 100 })).rows.find((u) => u.unit_id === id).delivery_status;
  assert.deepEqual([st(ids[0]), st(ids[1]), st(ids[2])], ['DELIVERED', 'READY', 'ASSIGNED']);
  assert.equal(code(A('order.updateStatus', { order_id: w.order.order_id, status: 'COMPLETED' })), 'INVALID_STATE'); // not all delivered
  // delivered units cannot be re-delivered; the refused unit can be
  assert.equal(code(D({ unit_ids: [ids[0]] })), 'INVALID_STATE');
  const d3 = ok(D({ unit_ids: [ids[1]] }));
  [d2, d3].forEach((d) => { ok(S(d.delivery_id, 'READY')); ok(S(d.delivery_id, 'SHIPPED', { actual_ship_date: '2026-12-22' })); ok(A('delivery.confirmReceived', { delivery_id: d.delivery_id, received_date: '2026-12-23', receiver_name: 'Andi' })); });
  assert.equal(ok(A('delivery.getDetail', { delivery_id: d2.delivery_id })).delivery.delivery_status, 'DELIVERED');
  ok(A('order.updateStatus', { order_id: w.order.order_id, status: 'COMPLETED' }));
});

test('delivery: edit units, cancel/failed return units to the gate', () => {
  const w = world(2), A = w.A, ids = w.units.map((u) => u.unit_id);
  finishAssembly(w, ids); ok(A('qc.createTemplate', w.tpl)); ids.forEach((id) => passQc(w, id));
  const d = ok(A('delivery.create', { order_id: w.order.order_id, scheduled_date: '2026-12-20', delivery_address: 'Jl. A', unit_ids: [ids[0]] }));
  ok(A('delivery.addUnits', { delivery_id: d.delivery_id, unit_ids: [ids[1]] }));
  ok(A('delivery.removeUnits', { delivery_id: d.delivery_id, unit_ids: [ids[1]] }));
  assert.equal(ok(A('delivery.getEligibleUnits', { order_id: w.order.order_id })).length, 1);
  assert.equal(code(A('delivery.updateStatus', { delivery_id: d.delivery_id, status: 'CANCELLED' })), 'VALIDATION_ERROR'); // reason
  ok(A('delivery.updateStatus', { delivery_id: d.delivery_id, status: 'CANCELLED', reason: 'ditunda customer' }));
  assert.equal(ok(A('delivery.getEligibleUnits', { order_id: w.order.order_id })).length, 2);
  const d2 = ok(A('delivery.create', { order_id: w.order.order_id, scheduled_date: '2026-12-21', delivery_address: 'Jl. A', unit_ids: ids }));
  ok(A('delivery.updateStatus', { delivery_id: d2.delivery_id, status: 'READY' })); ok(A('delivery.updateStatus', { delivery_id: d2.delivery_id, status: 'SHIPPED', actual_ship_date: '2026-12-21' }));
  ok(A('delivery.updateStatus', { delivery_id: d2.delivery_id, status: 'FAILED', reason: 'alamat tidak ditemukan' }));
  assert.equal(ok(A('delivery.getEligibleUnits', { order_id: w.order.order_id })).length, 2);
  assert.ok(w.g.call('delivery.list', {}, w.g.lead).success);
  assert.equal(w.g.call('delivery.create', {}, w.g.lead).error.code, 'FORBIDDEN');
});

test('users: create, unique email, roles enforced, last super admin protected, temp password forces change', () => {
  const g = boot(), S = (a, p) => g.call(a, p, g.sa);
  ok(S('auth.changePassword', { oldPassword: g.tempPw, newPassword: 'NewPassw0rd-99' }));
  assert.equal(code(g.call('user.list', {}, g.admin)), 'FORBIDDEN');
  assert.equal(code(g.call('user.list', {}, g.lead)), 'FORBIDDEN');
  const made = ok(S('user.create', { full_name: 'Sari', email: 'Sari@Example.test', role_id: 'ADMIN_HDE' }));
  assert.equal(made.user.email, 'sari@example.test'); assert.ok(made.temporaryPassword);
  const raw = JSON.stringify(ok(S('user.list', {})));
  assert.ok(!raw.includes('password_hash') && !raw.includes('password_salt'), 'list never exposes hashes');
  assert.equal(code(S('user.create', { full_name: 'Dup', email: 'SARI@example.test', role_id: 'LEAD_PBS' })), 'DUPLICATE');
  assert.equal(code(S('user.create', { full_name: 'Bad', email: 'nope', role_id: 'LEAD_PBS' })), 'VALIDATION_ERROR');
  assert.equal(code(S('user.create', { full_name: 'Bad', email: 'x@y.test', role_id: 'GOD' })), 'VALIDATION_ERROR');
  const login = g.call('auth.login', { email: 'sari@example.test', password: made.temporaryPassword });
  assert.equal(login.data.user.mustChangePassword, true);
  assert.equal(code(g.call('order.list', {}, login.data.token)), 'PASSWORD_CHANGE_REQUIRED');
  const me = ok(S('user.list', {})).find((u) => u.email === 'boss@example.test');
  assert.equal(code(S('user.setActive', { user_id: me.user_id, is_active: false })), 'INVALID_STATE'); // self
  assert.equal(code(S('user.changeRole', { user_id: me.user_id, role_id: 'ADMIN_HDE' })), 'INVALID_STATE'); // last super admin
  ok(S('user.setActive', { user_id: made.user.user_id, is_active: false }));
  assert.equal(code(g.call('auth.login', { email: 'sari@example.test', password: made.temporaryPassword })), 'INVALID_CREDENTIALS');
  const re = ok(S('user.resetPassword', { user_id: made.user.user_id }));
  assert.ok(re.temporaryPassword && re.temporaryPassword !== made.temporaryPassword);
});
