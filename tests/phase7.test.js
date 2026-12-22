import test from 'node:test';
import assert from 'node:assert/strict';
import { ok, code, world } from './helpers/fixtures.js';

test('expandSerialRange: pads, validates, caps', () => {
  const w = world(1, 'NONE');
  assert.deepEqual(JSON.parse(JSON.stringify(w.g.run("expandSerialRange('HDE-','001','003','')"))), ['HDE-001', 'HDE-002', 'HDE-003']);
  assert.throws(() => w.g.run("expandSerialRange('A','5','x','')"));
  assert.throws(() => w.g.run("expandSerialRange('A','5','1','')"));
  assert.throws(() => w.g.run("expandSerialRange('A','1','2000','')"));
});

test('order + item carry project, segment, contract date and vendor tracking fields', () => {
  const w = world(2, 'INTERNAL');
  const o = ok(w.A('order.create', { customer_id: w.customer.customer_id, order_date: '2026-12-02', project_name: 'Proyek A', segment: 'B2G', contract_date: '2026-11-30',
    items: [{ product_id: w.product.product_id, quantity: 1, vendor_id: w.vendor.vendor_id, vendor_pic: 'Ali', vendor_payment_status: 'DP_PAID', vendor_stage: 'ON_GOING' }] })).order;
  assert.equal(o.segment, 'B2G');
  const d = ok(w.A('order.getDetail', { order_id: o.order_id }));
  assert.equal(d.items[0].vendor_pic, 'Ali');
  assert.equal(code(w.A('order.create', { customer_id: w.customer.customer_id, order_date: '2026-12-02', segment: 'XX', items: [{ product_id: w.product.product_id, quantity: 1 }] })), 'VALIDATION_ERROR');
  assert.equal(code(w.A('order.updateItem', { item_id: d.items[0].item_id, vendor_stage: 'NOPE' })), 'VALIDATION_ERROR');
});

test('unit.assignSerials: fills in sequence, rejects duplicates and overflow', () => {
  const w = world(3, 'INTERNAL');
  w.g.run("Db.list('T_Unit').forEach(function(u){Db.update('T_Unit',u.unit_id,{serial_number:'',unit_status:'PENDING_SERIAL'});})");
  const item = w.units[0].item_id;
  assert.equal(code(w.A('unit.assignSerials', { item_id: item, serials: ['AAA-1', 'AAA-1'] })), 'DUPLICATE');
  assert.equal(code(w.A('unit.assignSerials', { item_id: item, serials: ['A-1', 'A-2', 'A-3', 'A-4'] })), 'VALIDATION_ERROR');
  const r = ok(w.A('unit.assignSerials', { item_id: item, serials: ['AAA-1', 'AAA-2'] }));
  assert.equal(r.remaining, 1);
  const rows = ok(w.A('unit.list', { item_id: item, sort: 'unit_id', dir: 'asc', pageSize: 100 })).rows;
  assert.deepEqual(rows.map((u) => u.serial_number), ['AAA-1', 'AAA-2', '']);
  assert.equal(code(w.A('unit.assignSerials', { item_id: item, serials: ['AAA-2'] })), 'DUPLICATE');
});

test('bulk flow: ready for QC, bulk QC pass, tracking row, LEAD can read tracking only', () => {
  const w = world(3, 'INTERNAL');
  const item = w.units[0].item_id;
  ok(w.A('qc.createTemplate', w.tpl));
  const r = ok(w.A('assembly.readyForQc', { item_id: item, pic_id: w.pic.pic_id, date: '2026-12-10' }));
  assert.equal(r.completed, 3);
  const ids = w.units.map((u) => u.unit_id);
  const q = ok(w.A('qc.bulkPass', { unit_ids: ids, inspector_pic_id: w.pic.pic_id, inspection_date: '2026-12-11', qc_method: 'ONSITE' }));
  assert.equal(q.passed.length, 3);
  const t = ok(w.A('order.listTracking', {})).rows.find((x) => x.item_id === item);
  assert.equal(t.qc_pass, 3);
  assert.equal(t.qc_method, 'ONSITE');
  assert.equal(t.vendor_stage, 'READY_FOR_QC');
  assert.equal(t.ready_to_ship, 3);
  assert.equal(t.sn_filled, 3);
  assert.ok(ok(w.g.call('order.listTracking', {}, w.g.lead)).rows.length);
  assert.equal(code(w.g.call('qc.bulkPass', { unit_ids: ids, inspector_pic_id: w.pic.pic_id }, w.g.lead)), 'FORBIDDEN');
});

test('bulk QC pass reports failures per unit instead of aborting', () => {
  const w = world(2, 'NONE');
  ok(w.A('qc.createTemplate', w.tpl));
  w.g.run("Db.update('T_Unit','" + w.units[1].unit_id + "',{serial_number:''})");
  const q = ok(w.A('qc.bulkPass', { unit_ids: w.units.map((u) => u.unit_id), inspector_pic_id: w.pic.pic_id, inspection_date: '2026-12-11' }));
  assert.equal(q.passed.length, 1);
  assert.equal(q.failed.length, 1);
});

test('delivery stores estimated arrival and sender', () => {
  const w = world(1, 'NONE');
  ok(w.A('qc.createTemplate', w.tpl));
  const id = w.units[0].unit_id;
  ok(w.A('qc.bulkPass', { unit_ids: [id], inspector_pic_id: w.pic.pic_id, inspection_date: '2026-12-11' }));
  const d = ok(w.A('delivery.create', { order_id: w.order.order_id, scheduled_date: '2026-12-20', delivery_address: 'Jl. A', unit_ids: [id], estimated_arrival: '2026-12-23', sender_name: 'Rudi' }));
  const row = ok(w.A('delivery.getDetail', { delivery_id: d.delivery_id }));
  assert.equal((row.delivery || row).sender_name, 'Rudi');
  assert.equal((row.delivery || row).estimated_arrival, '2026-12-23');
});

test('readyForQc works for VENDOR assembly using the item vendor, and says so when the vendor is missing', () => {
  const w = world(2, 'VENDOR');
  const item = w.units[0].item_id;
  assert.equal(code(w.A('assembly.readyForQc', { item_id: item, pic_id: w.pic.pic_id })), 'VALIDATION_ERROR');
  ok(w.A('order.updateItem', { item_id: item, vendor_id: w.vendor.vendor_id }));
  assert.equal(ok(w.A('assembly.readyForQc', { item_id: item, pic_id: w.pic.pic_id })).completed, 2);
});
