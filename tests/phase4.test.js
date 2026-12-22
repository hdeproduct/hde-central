import test from 'node:test';
import assert from 'node:assert/strict';
import { ok, code, world, deliverAll } from './helpers/fixtures.js';

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const PDF = b64([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x31, 0x32, 0x33]);
const upload = (w, p) => w.A('document.upload', { document_type: 'OTHER', file_name: 'dok.pdf', data_base64: PDF, ...p });
const rel = (w, days) => w.g.run(`addDays(todayIso(), ${days})`);

test('documents: type by real signature, size limit, sanitized name, private Drive folder, roundtrip, access control', () => {
  const w = world(1, 'NONE'), O = w.order.order_id;
  const d = ok(upload(w, { reference_type: 'ORDER', reference_id: O, document_type: 'PO', file_name: '../../PO Customer.pdf' }));
  assert.equal(d.mime_type, 'application/pdf');
  assert.ok(!d.file_name.includes('/') && d.file_name.startsWith(O + '_PO_') && d.file_name.endsWith('_PO_Customer.pdf'));
  const folder = w.g.run("Db.find('M_Configuration','drive.folder.HDE_CENTRAL/01_ORDERS/PO').config_value");
  assert.equal(w.g.files.get(d.drive_file_id).folderId, folder, 'stored in the PO folder');
  assert.equal(w.g.files.get(d.drive_file_id).sharing, null, 'no sharing change: file stays private');
  const got = ok(w.A('document.getFile', { document_id: d.document_id }));
  assert.equal(got.data_base64, PDF);
  assert.equal(ok(w.g.call('document.list', { reference_type: 'ORDER', reference_id: O }, w.g.lead)).length, 1);
  assert.ok(w.g.call('document.getFile', { document_id: d.document_id }, w.g.lead).success);
  assert.equal(code(w.g.call('document.upload', { reference_type: 'ORDER', reference_id: O, file_name: 'x.pdf', data_base64: PDF }, w.g.lead)), 'FORBIDDEN');
  assert.equal(code(w.g.call('document.getFile', { document_id: d.document_id })), 'UNAUTHENTICATED');
  assert.ok(w.g.run("Db.list('T_Activity_Log').some(function(a){return a.activity_action==='DOWNLOAD'})"));
  // rejected content
  assert.equal(code(upload(w, { reference_type: 'ORDER', reference_id: O, data_base64: b64([0x4d, 0x5a, 0x90, 0, 3, 0]) })), 'VALIDATION_ERROR'); // exe renamed .pdf
  assert.equal(code(upload(w, { reference_type: 'ORDER', reference_id: O, data_base64: b64([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]) })), 'VALIDATION_ERROR'); // gif not allowed
  assert.equal(code(upload(w, { reference_type: 'ORDER', reference_id: O, data_base64: '***' })), 'VALIDATION_ERROR');
  assert.equal(code(upload(w, { reference_type: 'ORDER', reference_id: 'NOPE' })), 'VALIDATION_ERROR');
  assert.equal(code(upload(w, { reference_type: 'BOGUS', reference_id: O })), 'VALIDATION_ERROR');
  w.g.run("Db.update('M_Configuration','file.max_size_mb',{config_value:'0.001'})");
  assert.equal(code(upload(w, { reference_type: 'ORDER', reference_id: O, data_base64: b64([0x25, 0x50, 0x44, 0x46, ...new Array(2000).fill(65)]) })), 'VALIDATION_ERROR'); // over the limit
});

test('after-sales: needs a delivered unit; claims go through warranty; workflow rules; SLA overdue', () => {
  const pre = world(1, 'NONE');
  assert.equal(code(pre.A('case.create', { unit_id: pre.units[0].unit_id, case_type: 'COMPLAINT', customer_complaint: 'x' })), 'INVALID_STATE'); // not delivered yet
  const w = world(2, 'NONE'), ids = deliverAll(w), A = w.A;
  const base = { unit_id: ids[0], case_type: 'COMPLAINT', customer_complaint: 'layar berkedip' };
  assert.equal(code(A('case.create', { ...base, case_type: 'WARRANTY_CLAIM' })), 'VALIDATION_ERROR');
  assert.equal(code(A('case.create', { ...base, customer_complaint: '' })), 'VALIDATION_ERROR');
  assert.equal(code(A('case.create', { ...base, handling_party: 'VENDOR' })), 'VALIDATION_ERROR'); // vendor required
  const c = ok(A('case.create', { ...base, assigned_pic_id: w.pic.pic_id, sla_due_date: rel(w, 5) }));
  assert.match(c.case_number, /^HDE-CASE-\d{4}-000001$/); assert.equal(c.case_status, 'ASSIGNED');
  const S = (status, extra) => A('case.updateStatus', { case_id: c.case_id, status, ...extra });
  assert.equal(code(S('CLOSED', { resolution: 'x' })), 'INVALID_STATE');
  assert.equal(code(S('WAITING_VENDOR')), 'INVALID_STATE'); // not allowed from ASSIGNED
  ok(S('IN_PROGRESS'));
  assert.equal(code(S('WAITING_VENDOR')), 'VALIDATION_ERROR'); // not vendor-handled
  ok(S('WAITING_PART', { note: 'tunggu panel' })); ok(S('IN_PROGRESS'));
  assert.equal(code(S('RESOLVED')), 'VALIDATION_ERROR'); // resolution required
  ok(A('case.update', { case_id: c.case_id, diagnosis: 'panel rusak' }));
  ok(S('RESOLVED', { resolution: 'Panel diganti' }));
  const closed = ok(S('CLOSED'));
  assert.ok(closed.closed_date);
  assert.equal(code(A('case.update', { case_id: c.case_id, diagnosis: 'x' })), 'INVALID_STATE');
  assert.equal(code(A('case.addLog', { case_id: c.case_id, description: 'x' })), 'INVALID_STATE');
  const logs = ok(A('case.getDetail', { case_id: c.case_id })).logs;
  assert.deepEqual(logs.filter((l) => l.activity_type === 'STATUS').map((l) => l.status_after), ['CLOSED', 'RESOLVED', 'IN_PROGRESS', 'WAITING_PART', 'IN_PROGRESS']);
  // SLA
  const late = ok(A('case.create', { ...base, reported_date: rel(w, -10), sla_due_date: rel(w, -3) }));
  assert.equal(ok(A('case.list', { overdue: true })).rows.map((x) => x.case_id).join(), late.case_id);
  assert.equal(ok(A('case.list', { overdue: true, status: 'CLOSED' })).total, 0);
  assert.ok(w.g.call('case.list', {}, w.g.lead).success);
  assert.equal(code(w.g.call('case.create', base, w.g.lead)), 'FORBIDDEN');
});

test('after-sales: replacement links old and new unit, blocks close without link, new unit used once', () => {
  const w = world(2, 'NONE'), ids = deliverAll(w), A = w.A;
  const c = ok(A('case.create', { unit_id: ids[0], case_type: 'REPLACEMENT', customer_complaint: 'unit mati total' }));
  ok(A('case.updateStatus', { case_id: c.case_id, status: 'IN_PROGRESS' }));
  ok(A('case.updateStatus', { case_id: c.case_id, status: 'RESOLVED', resolution: 'Diganti baru' }));
  assert.equal(code(A('case.updateStatus', { case_id: c.case_id, status: 'CLOSED' })), 'VALIDATION_ERROR'); // no replacement yet
  assert.equal(code(A('case.linkReplacement', { case_id: c.case_id, replacement_unit_id: ids[0] })), 'VALIDATION_ERROR'); // itself
  assert.equal(code(A('case.linkReplacement', { case_id: c.case_id, replacement_unit_id: 'NOPE' })), 'VALIDATION_ERROR');
  ok(A('case.linkReplacement', { case_id: c.case_id, replacement_unit_id: ids[1] }));
  assert.equal(code(A('case.linkReplacement', { case_id: c.case_id, replacement_unit_id: ids[1] })), 'INVALID_STATE'); // already linked
  const rows = ok(A('unit.list', { order_id: w.order.order_id, pageSize: 10 })).rows;
  assert.equal(rows.find((u) => u.unit_id === ids[0]).unit_status, 'REPLACED');
  ok(A('case.updateStatus', { case_id: c.case_id, status: 'CLOSED' }));
  const other = ok(A('case.create', { unit_id: ids[1], case_type: 'COMPLAINT', customer_complaint: 'x' }));
  assert.equal(code(A('case.linkReplacement', { case_id: other.case_id, replacement_unit_id: ids[0] })), 'INVALID_STATE'); // COMPLAINT cannot link
  const detail = ok(A('case.getDetail', { case_id: c.case_id }));
  assert.equal(detail.replacement_unit.unit_id, ids[1]);
  const complaintOnNew = ok(A('case.getDetail', { case_id: other.case_id }));
  assert.equal(complaintOnNew.replaces_case, c.case_number);
  assert.equal(code(A('case.create', { unit_id: ids[0], case_type: 'COMPLAINT', customer_complaint: 'y' })), 'INVALID_STATE'); // replaced unit takes no new cases
});

test('warranty: explicit dates and basis, computed status, verification, claims, void, history', () => {
  const w = world(2, 'NONE'), ids = deliverAll(w), A = w.A;
  let u0 = ok(A('unit.list', { order_id: w.order.order_id, sort: 'unit_id', dir: 'asc' })).rows[0];
  assert.equal(u0.warranty_start, '', 'delivery never starts a warranty by itself');
  assert.equal(ok(A('warranty.verify', { unit_id: ids[0] })).status, 'NONE');
  assert.equal(code(A('warranty.claim', { unit_id: ids[0], customer_complaint: 'rusak' })), 'WARRANTY_INVALID');
  assert.equal(code(A('warranty.create', { unit_id: ids[0], warranty_duration: 12, warranty_terms: 'x' })), 'VALIDATION_ERROR'); // start required
  assert.equal(code(A('warranty.create', { unit_id: ids[0], warranty_start: '2026-01-01', warranty_duration: 12 })), 'VALIDATION_ERROR'); // no basis
  assert.equal(code(A('warranty.create', { unit_id: ids[0], warranty_start: '2026-01-01', warranty_duration: 0, warranty_terms: 'x' })), 'VALIDATION_ERROR');
  assert.equal(code(A('warranty.create', { unit_id: ids[0], warranty_start: '2026-01-01', warranty_duration: 12, source_document_id: 'DOC-NOPE' })), 'VALIDATION_ERROR');
  const expiredWarranty = ok(A('warranty.create', { unit_id: ids[1], warranty_start: '2024-01-01', warranty_duration: 12, warranty_terms: 'Garansi principal 12 bulan' }));
  const doc = ok(upload(w, { reference_type: 'WARRANTY', reference_id: expiredWarranty.warranty_id, document_type: 'CONTRACT' }));
  assert.ok(doc.document_id);
  // expired (unit 1)
  assert.equal(ok(A('warranty.verify', { unit_id: ids[1] })).status, 'EXPIRED');
  assert.equal(code(A('warranty.claim', { unit_id: ids[1], customer_complaint: 'rusak' })), 'WARRANTY_INVALID');
  // active (unit 0), end computed, mirrored on the unit
  const wa = ok(A('warranty.create', { unit_id: ids[0], warranty_start: rel(w, -30), warranty_duration: 12, warranty_type: 'Principal', source_document_id: doc.document_id }));
  assert.equal(wa.warranty_end, w.g.run(`warrantyEnd('${rel(w, -30)}', 12)`));
  u0 = ok(A('unit.list', { order_id: w.order.order_id, sort: 'unit_id', dir: 'asc' })).rows[0];
  assert.equal(u0.warranty_end, wa.warranty_end);
  assert.equal(ok(A('warranty.verify', { unit_id: ids[0] })).status, 'ACTIVE');
  assert.equal(ok(A('warranty.verify', { unit_id: ids[0], date: rel(w, -60) })).status, 'NOT_STARTED');
  const claim = ok(A('warranty.claim', { unit_id: ids[0], customer_complaint: 'layar mati', assigned_pic_id: w.pic.pic_id }));
  assert.equal(claim.case.case_type, 'WARRANTY_CLAIM');
  assert.equal(ok(A('warranty.list', { status: 'CLAIMED' })).rows[0].unit_id, ids[0]);
  assert.equal(ok(A('case.getDetail', { case_id: claim.case.case_id })).case.case_type, 'WARRANTY_CLAIM');
  // expiring soon
  const soon = ok(A('warranty.create', { unit_id: ids[1], warranty_start: rel(w, -335), warranty_duration: 12, warranty_terms: 'extended' }));
  assert.equal(ok(A('warranty.list', { status: 'EXPIRING_SOON' })).rows.map((r) => r.warranty_id).join(), soon.warranty_id);
  assert.equal(ok(A('warranty.verify', { unit_id: ids[1] })).valid, true, 'extended warranty covers the unit again');
  assert.equal(ok(A('warranty.list', { expiring_within_days: 40 })).total, 1);
  // update needs reason, keeps history; void blocks claims
  assert.equal(code(A('warranty.update', { warranty_id: wa.warranty_id, warranty_duration: 24 })), 'VALIDATION_ERROR');
  const up = ok(A('warranty.update', { warranty_id: wa.warranty_id, warranty_duration: 24, reason: 'perpanjangan kontrak' }));
  assert.ok(up.warranty_end > wa.warranty_end);
  const hist = ok(A('warranty.getHistory', { unit_id: ids[0] }));
  assert.ok(hist.history.some((h) => h.field_name === 'warranty_duration' && h.old_value === '12' && h.new_value === '24' && h.activity_description === 'perpanjangan kontrak'));
  assert.equal(hist.claims.length, 1);
  ok(A('warranty.void', { warranty_id: wa.warranty_id, reason: 'salah unit' }));
  assert.equal(ok(A('warranty.verify', { unit_id: ids[0] })).status, 'NONE');
  assert.equal(code(A('warranty.update', { warranty_id: wa.warranty_id, warranty_duration: 6, reason: 'x' })), 'INVALID_STATE');
  assert.ok(w.g.call('warranty.verify', { unit_id: ids[0] }, w.g.lead).success);
  assert.equal(code(w.g.call('warranty.create', { unit_id: ids[0] }, w.g.lead)), 'FORBIDDEN');
});

test('unit detail aggregates the whole life of a unit', () => {
  const w = world(1, 'INTERNAL'), ids = deliverAll(w), d = ok(w.A('unit.getDetail', { unit_id: ids[0] }));
  assert.equal(d.assembly.length, 1); assert.equal(d.qc.length, 1); assert.equal(d.deliveries.length, 1);
  assert.equal(d.unit.delivery_status, 'DELIVERED'); assert.equal(d.customer.customer_name, 'PT Contoh');
  const actions = d.activity.map((a) => a.activity_action);
  for (const a of ['CREATE', 'SET_SERIAL', 'ASSEMBLY_ASSIGNED', 'ASSEMBLY_COMPLETED', 'QC_CREATED', 'QC_RESULT', 'DELIVERY_ASSIGNED', 'DELIVERED']) assert.ok(actions.includes(a), a);
  assert.ok(d.activity[0].timestamp >= d.activity[d.activity.length - 1].timestamp, 'newest first');
});
