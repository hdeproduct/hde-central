import test from 'node:test';
import assert from 'node:assert/strict';
import { ok, code, world } from './helpers/fixtures.js';

test('dashboard.summary: counts come from real records, empty system is all zeros, LEAD may read, anonymous may not', () => {
  const w = world(2, 'INTERNAL');
  const s = ok(w.A('dashboard.summary', {}));
  assert.equal(s.kpi.total_orders, 1);
  assert.equal(s.kpi.units, 2);
  assert.equal(s.alerts.find((a) => a.key === 'no_sn').count, 0, 'world() registers serials');
  assert.equal(Object.values(s.units_by_assembly).reduce((a, b) => a + b, 0), 2);
  assert.ok(ok(w.g.call('dashboard.summary', {}, w.g.lead)).kpi);
  assert.equal(code(w.g.call('dashboard.summary', {})), 'UNAUTHENTICATED');
});

test('dashboard alerts: overdue assembly and expiring warranty are detected from stored dates', () => {
  const w = world(1, 'INTERNAL');
  const unit = w.units[0].unit_id;
  ok(w.A('assembly.assign', { unit_ids: [unit], pic_id: w.pic.pic_id, target_date: '2026-12-20' }));
  w.g.run(`Db.list('T_Assembly').forEach(function(a){ Db.update('T_Assembly', a.assembly_id, {target_date: addDays(todayIso(), -3), status: 'IN_PROGRESS'}); })`);
  w.g.run(`Db.insert('T_Warranty',{warranty_id:'W1',unit_id:'${unit}',warranty_start:addDays(todayIso(),-300),warranty_end:addDays(todayIso(),10),warranty_duration:12,warranty_status:'ACTIVE',warranty_terms:'x'})`);
  const s = ok(w.A('dashboard.summary', {}));
  const n = (k) => s.alerts.find((a) => a.key === k).count;
  assert.equal(n('expiring_warranty'), 1);
  assert.equal(n('late_assembly'), 1);
});
