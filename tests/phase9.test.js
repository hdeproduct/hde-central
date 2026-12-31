import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, seed, ok, code } from './helpers/fixtures.js';

function setup() {
  const g = boot();
  const { product } = seed(g);
  const A = (a, p) => g.call(a, p, g.admin);
  return { g, A, pid: product.product_id };
}
const counts = (A, pid) => ok(A('stock.listSummary', {})).rows.find((r) => r.product_id === pid);

test('receive: counts per pool, rejects duplicates and bad input', () => {
  const { A, pid } = setup();
  assert.equal(ok(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['s-001', 's-002', 's-003'], date: '2026-12-01' })).received, 3);
  assert.equal(ok(A('stock.receive', { product_id: pid, pool: 'REPLACEMENT', serials: ['R-001'] })).received, 1);
  const c = counts(A, pid);
  assert.deepEqual([c.sale, c.replacement, c.total], [3, 1, 4]);
  assert.equal(code(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['S-001'] })), 'DUPLICATE'); // case-insensitive, any pool
  assert.equal(code(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['X-1', 'X-1'] })), 'DUPLICATE');
  assert.equal(code(A('stock.receive', { product_id: pid, pool: 'NOPE', serials: ['X-100'] })), 'VALIDATION_ERROR');
  assert.equal(code(A('stock.receive', { product_id: pid, pool: 'SALE', serials: [] })), 'VALIDATION_ERROR');
  assert.equal(code(A('stock.receive', { product_id: 'PRD-NONE', pool: 'SALE', serials: ['X-100'] })), 'NOT_FOUND');
  assert.equal(counts(A, pid).total, 4); // failed calls changed nothing
});

test('issue: reduces the pool, cannot issue twice, adjustment needs a note', () => {
  const { A, pid } = setup();
  ok(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['S-001', 'S-002'] }));
  const rows = ok(A('stock.listUnits', { product_id: pid, stock_status: 'IN_STOCK' })).rows;
  const id = (sn) => rows.find((r) => r.serial_number === sn).stock_id;
  assert.equal(ok(A('stock.issue', { stock_ids: [id('S-001')], out_reason: 'SOLD' })).issued, 1);
  assert.equal(counts(A, pid).sale, 1);
  assert.equal(code(A('stock.issue', { stock_ids: [id('S-001')], out_reason: 'SOLD' })), 'INVALID_STATE');
  assert.equal(code(A('stock.issue', { stock_ids: [id('S-002')], out_reason: 'ADJUSTMENT' })), 'VALIDATION_ERROR');
  assert.equal(code(A('stock.issue', { stock_ids: [id('S-002')], out_reason: 'SOLD', order_id: 'ORD-NONE' })), 'NOT_FOUND');
  assert.equal(counts(A, pid).sale, 1);
  // all-or-nothing: one bad id leaves the good one untouched
  assert.equal(code(A('stock.issue', { stock_ids: [id('S-002'), id('S-001')], out_reason: 'SOLD' })), 'INVALID_STATE');
  assert.equal(counts(A, pid).sale, 1);
});

test('transfer between pools keeps the total; same-pool is rejected', () => {
  const { A, pid } = setup();
  ok(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['S-001', 'S-002'] }));
  const ids = ok(A('stock.listUnits', { product_id: pid })).rows.map((r) => r.stock_id);
  assert.equal(code(A('stock.transfer', { stock_ids: ids, to_pool: 'SALE' })), 'VALIDATION_ERROR');
  assert.equal(ok(A('stock.transfer', { stock_ids: [ids[0]], to_pool: 'REPLACEMENT' })).moved, 1);
  const c = counts(A, pid);
  assert.deepEqual([c.sale, c.replacement, c.total], [1, 1, 2]);
});

test('a unit that returns to the office is received again on the same row', () => {
  const { A, pid } = setup();
  ok(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['S-001'] }));
  const sid = ok(A('stock.listUnits', {})).rows[0].stock_id;
  ok(A('stock.issue', { stock_ids: [sid], out_reason: 'SOLD' }));
  ok(A('stock.receive', { product_id: pid, pool: 'REPLACEMENT', serials: ['S-001'] }));
  const rows = ok(A('stock.listUnits', {})).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].pool, 'REPLACEMENT');
  assert.equal(rows[0].stock_status, 'IN_STOCK');
  const types = ok(A('stock.listMoves', { stock_id: sid })).rows.map((m) => m.move_type).sort();
  assert.deepEqual(types, ['IN', 'IN', 'OUT']);
});

test('minimum stock flags low pools; summary lists a product with only a minimum set', () => {
  const { A, pid } = setup();
  assert.equal(code(A('stock.setMin', { product_id: pid, min_stock_sale: -1 })), 'VALIDATION_ERROR');
  assert.equal(code(A('stock.setMin', { product_id: pid, min_stock_sale: 1.5 })), 'VALIDATION_ERROR');
  ok(A('stock.setMin', { product_id: pid, min_stock_sale: 2, min_stock_replacement: 1 }));
  let c = counts(A, pid);
  assert.deepEqual([c.total, c.low_sale, c.low_replacement], [0, true, true]);
  ok(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['S-001', 'S-002'] }));
  c = counts(A, pid);
  assert.deepEqual([c.low_sale, c.low_replacement], [false, true]);
  assert.equal(ok(A('stock.listSummary', { low: true })).rows.length, 1);
});

test('LEAD_PBS reads stock but cannot change it; unauthenticated is refused', () => {
  const { g, A, pid } = setup();
  ok(A('stock.receive', { product_id: pid, pool: 'SALE', serials: ['S-001'] }));
  assert.equal(ok(g.call('stock.listSummary', {}, g.lead)).total, 1);
  assert.ok(ok(g.call('stock.listUnits', {}, g.lead)).rows.length);
  assert.ok(ok(g.call('stock.listMoves', {}, g.lead)).rows.length);
  for (const a of ['stock.receive', 'stock.issue', 'stock.transfer', 'stock.setMin']) assert.equal(code(g.call(a, {}, g.lead)), 'FORBIDDEN', a);
  assert.equal(code(g.call('stock.listSummary', {}, '')), 'UNAUTHENTICATED');
});
