import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, seed, ok, code, passQc } from './helpers/fixtures.js';

// A PO for 5 units to the end user, ordered as 7 from the vendor, product without assembly.
function setup(qtyVendor = 7, qtyCustomer = 5) {
  const g = boot(), { customer, product } = seed(g), A = (a, p) => g.call(a, p, g.admin);
  const pic = ok(A('master.create', { entity: 'pic', data: { pic_name: 'Budi' } }));
  const vendor = ok(A('master.create', { entity: 'vendor', data: { vendor_name: 'Vendor X' } }));
  const tpl = { category_id: product.category_id, template_name: 'Uji', version: '1', effective_date: '2026-01-01', items: [{ item_name: 'Layar', inspection_method: 'visual' }] };
  ok(A('qc.createTemplate', tpl));
  const { order_id } = ok(A('po.create', { customer_id: customer.customer_id, po_number: 'PO-1', segment: 'B2G', pi_number: 'PI-9', pi_date: '2026-12-02',
    items: [{ product_id: product.product_id, quantity: qtyVendor, qty_customer: qtyCustomer, vendor_id: vendor.vendor_id, vendor_po_number: 'HV-1' }] }));
  const w = { g, A, pic, tpl, customer, product, vendor, order_id };
  const units = () => ok(A('unit.list', { order_id, sort: 'unit_id', dir: 'asc', pageSize: 100 })).rows;
  return Object.assign(w, { units });
}
const qcAll = (w) => {
  const us = w.units(), item = us[0].item_id;
  ok(w.A('unit.assignSerials', { item_id: item, serials: us.map((_, i) => 'HV-' + (i + 1)) }));
  us.forEach((u) => passQc(w, u.unit_id));
  return w.units().map((u) => u.unit_id);
};
const ship = (w, ids, route, extra = {}) => {
  const d = ok(w.A('delivery.create', Object.assign({ order_id: w.order_id, scheduled_date: '2026-12-20', delivery_address: 'Jl. A', unit_ids: ids, route }, extra)));
  ok(w.A('delivery.updateStatus', { delivery_id: d.delivery_id, status: 'READY' }));
  ok(w.A('delivery.updateStatus', { delivery_id: d.delivery_id, status: 'SHIPPED', actual_ship_date: '2026-12-21' }));
  ok(w.A('delivery.confirmReceived', { delivery_id: d.delivery_id, received_date: '2026-12-22', receiver_name: 'Penerima' }));
  return d;
};

test('po.create confirms the PO and makes units for the vendor quantity; surplus is the difference', () => {
  const w = setup();
  const d = ok(w.A('po.get', { order_id: w.order_id }));
  assert.equal(d.order.order_status, 'CONFIRMED');
  assert.equal(d.order.pi_number, 'PI-9');
  const it = d.items[0];
  assert.deepEqual([it.units_total, it.qty_vendor, it.qty_customer, it.surplus, it.vendor_po_number], [7, 7, 5, 2, 'HV-1']);
  assert.equal(code(w.A('po.create', { customer_id: w.customer.customer_id, po_number: 'X', items: [{ product_id: w.product.product_id, quantity: 3, qty_customer: 4 }] })), 'VALIDATION_ERROR');
  assert.equal(code(w.A('po.create', { customer_id: w.customer.customer_id, items: [{ product_id: w.product.product_id, quantity: 1 }] })), 'VALIDATION_ERROR'); // PO number required
  assert.equal(ok(w.A('po.list', {})).rows.length, 1); // the two rejected calls left nothing behind
});

test('whole flow: direct shipment, transit via Mabel, ship on, surplus to stock, PO completes', () => {
  const w = setup();
  const ids = qcAll(w);
  const direct = ids.slice(0, 4), transit = ids.slice(4);
  ship(w, direct, 'DIRECT');
  ship(w, transit, 'TO_MABEL', { receiver_name: 'Gudang Mabel' });
  let m = ok(w.A('po.listAtMabel', {}));
  assert.equal(m.total, 3);
  assert.equal(m.rows[0].po_number, 'PO-1');
  assert.equal(code(w.A('delivery.create', { order_id: w.order_id, scheduled_date: '2026-12-23', delivery_address: 'x', unit_ids: [transit[0]], route: 'DIRECT' })), 'INVALID_STATE');
  assert.equal(code(w.A('delivery.create', { order_id: w.order_id, scheduled_date: '2026-12-23', delivery_address: 'x', unit_ids: [direct[0]], route: 'FROM_MABEL' })), 'INVALID_STATE');
  assert.deepEqual(ok(w.A('delivery.getEligibleUnits', { order_id: w.order_id, route: 'FROM_MABEL' })).map((u) => u.unit_id).sort(), transit.slice().sort());
  assert.equal(ok(w.A('delivery.getEligibleUnits', { order_id: w.order_id })).length, 0);
  let row = ok(w.A('po.list', {})).rows[0];
  assert.deepEqual([row.delivered, row.at_mabel, row.stocked], [4, 3, 0]);
  ship(w, [transit[0]], 'FROM_MABEL');
  assert.equal(ok(w.A('po.listAtMabel', {})).total, 2);
  assert.equal(code(w.A('po.toStock', { unit_ids: [transit[1]], pool: 'NOPE' })), 'VALIDATION_ERROR');
  assert.equal(ok(w.A('po.toStock', { unit_ids: [transit[1], transit[2]], pool: 'SALE' })).stocked, 2);
  assert.equal(code(w.A('po.toStock', { unit_ids: [transit[1]], pool: 'SALE' })), 'INVALID_STATE'); // already stock
  const stock = ok(w.A('stock.listSummary', {})).rows[0];
  assert.deepEqual([stock.sale, stock.replacement, stock.total], [2, 0, 2]);
  assert.match(ok(w.A('stock.listUnits', {})).rows[0].received_note, /PO-1/);
  row = ok(w.A('po.list', {})).rows[0];
  assert.deepEqual([row.delivered, row.at_mabel, row.stocked], [5, 0, 2]);
  assert.equal(ok(w.A('po.get', { order_id: w.order_id })).deliveries.length, 3);
  // delivered 5 = what the end user ordered; the 2 stocked units no longer block completion
  assert.equal(ok(w.A('order.updateStatus', { order_id: w.order_id, status: 'COMPLETED' })).order_status, 'COMPLETED');
  assert.equal(ok(w.A('stock.listUnits', { stock_status: 'IN_STOCK' })).total, 2);
});

test('a unit that is not at Mabel or has not passed QC cannot become stock', () => {
  const w = setup(2, 1);
  const us = w.units();
  assert.equal(code(w.A('po.toStock', { unit_ids: [us[0].unit_id], pool: 'SALE' })), 'INVALID_STATE');
  assert.equal(code(w.A('po.toStock', { unit_ids: [], pool: 'SALE' })), 'VALIDATION_ERROR');
});

test('stale edits are refused with CONFLICT, fresh ones go through', () => {
  const w = setup();
  const d = ok(w.A('po.get', { order_id: w.order_id }));
  const item = d.items[0];
  const touch = (table, id) => w.g.run(`Db.update('${table}','${id}',{updated_at:'2026-12-31T10:00:00+07:00'})`); // "another admin saved later"
  touch('T_Order_Item', item.item_id);
  assert.equal(code(w.A('order.updateItem', { item_id: item.item_id, notes: 'lain', expected_updated_at: item.updated_at })), 'CONFLICT');
  ok(w.A('order.updateItem', { item_id: item.item_id, notes: 'menunggu part', expected_updated_at: '2026-12-31T10:00:00+07:00' }));
  const o = d.order;
  touch('T_Order', o.order_id);
  assert.equal(code(w.A('order.update', { order_id: o.order_id, customer_id: o.customer_id, order_date: o.order_date, project_name: 'P2', expected_updated_at: o.updated_at })), 'CONFLICT');
  assert.equal(code(w.A('order.updateStatus', { order_id: o.order_id, status: 'CANCELLED', reason: 'x', expected_updated_at: o.updated_at })), 'CONFLICT');
  const cur = ok(w.A('po.get', { order_id: w.order_id })).order;
  assert.equal(code(w.A('order.updateStatus', { order_id: o.order_id, status: 'CANCELLED', expected_updated_at: cur.updated_at })), 'VALIDATION_ERROR'); // reason is required
  assert.equal(ok(w.A('order.updateStatus', { order_id: o.order_id, status: 'CANCELLED', reason: 'PO dibatalkan end user', expected_updated_at: cur.updated_at })).order_status, 'CANCELLED');
});

test('po.addItem on a confirmed PO creates its units; quantity change keeps qty_customer within bounds', () => {
  const w = setup(2, 2);
  const it = ok(w.A('po.addItem', { order_id: w.order_id, product_id: w.product.product_id, quantity: 3, qty_customer: 2 }));
  assert.equal(w.units().length, 5);
  assert.equal(it.qty_customer, 2);
  assert.equal(code(w.A('order.updateItem', { item_id: it.item_id, qty_customer: 9 })), 'VALIDATION_ERROR');
  assert.equal(ok(w.A('order.updateItem', { item_id: it.item_id, qty_customer: 1, vendor_po_number: 'HV-2', vendor_stage: 'SPK_ISSUED' })).vendor_stage, 'SPK_ISSUED');
});

test('LEAD_PBS reads POs but cannot change them', () => {
  const w = setup(1, 1);
  const g = w.g;
  assert.equal(ok(g.call('po.list', {}, g.lead)).total, 1);
  assert.ok(ok(g.call('po.get', { order_id: w.order_id }, g.lead)).items.length);
  assert.ok(ok(g.call('po.listAtMabel', {}, g.lead)));
  for (const a of ['po.create', 'po.addItem', 'po.toStock']) assert.equal(code(g.call(a, {}, g.lead)), 'FORBIDDEN', a);
});
