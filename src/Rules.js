/** Pure business rules and helpers (no Apps Script globals except AppError from Util.js). Unit-tested in Node. */
var ENUM = {
  ORDER_STATUS: ['RECEIVED', 'VALIDATED', 'CONFIRMED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  // Priority and order_source lists are working defaults; the spec does not define them.
  PRIORITY: ['LOW', 'NORMAL', 'HIGH', 'URGENT'],
  ASSEMBLY_TYPE: ['INTERNAL', 'VENDOR', 'NONE', 'CONFIGURATION'],
  ITEM_STATUS: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  ASSEMBLY_STATUS: ['NOT_STARTED', 'SCHEDULED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  QC_ITEM_RESULT: ['PASS', 'FAIL', 'NOT_APPLICABLE'],
  QC_RESULT: ['PASS', 'FAIL', 'CONDITIONAL'],
  DELIVERY_STATUS: ['PREPARATION', 'READY', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'PARTIAL_DELIVERED', 'FAILED', 'CANCELLED']
};
var MAX_QTY_PER_ITEM = 1000; // sanity cap against typos; change if a real order exceeds it.

var ORDER_TRANSITIONS = {
  RECEIVED: ['VALIDATED', 'ON_HOLD', 'CANCELLED'],
  VALIDATED: ['CONFIRMED', 'ON_HOLD', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'ON_HOLD', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'ON_HOLD', 'CANCELLED'],
  ON_HOLD: [], // resumes only to the status held before (see Orders.updateStatus)
  COMPLETED: [],
  CANCELLED: []
};

function canTransition(from, to) {
  return (ORDER_TRANSITIONS[from] || []).indexOf(to) >= 0;
}

function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function toPositiveInt(v, max, label) {
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n <= 0) throw new AppError('VALIDATION_ERROR', (label || 'Jumlah') + ' harus bilangan bulat lebih dari 0.');
  if (max && n > max) throw new AppError('VALIDATION_ERROR', (label || 'Jumlah') + ' maksimal ' + max + '.');
  return n;
}

function oneOf(v, list, label) {
  if (list.indexOf(v) < 0) throw new AppError('VALIDATION_ERROR', label + ' tidak valid.');
  return v;
}

function clip(v, max) {
  var s = v == null ? '' : String(v).trim();
  if (s.length > (max || 500)) throw new AppError('VALIDATION_ERROR', 'Teks terlalu panjang (maks ' + (max || 500) + ' karakter).');
  return s;
}

/** The principal's real SN format is unknown, so the rule is permissive: 3-64 of A-Z 0-9 - _ . / */
function normalizeSerial(s) {
  var v = String(s == null ? '' : s).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9\-_\/.]{2,63}$/.test(v)) {
    throw new AppError('VALIDATION_ERROR', 'Serial Number tidak valid (3-64 karakter: huruf, angka, - _ . /).');
  }
  return v;
}

function pad(n, width) { return ('000000000' + n).slice(-width); }

function paginate(rows, page, pageSize) {
  var size = Math.min(Math.max(Number(pageSize) || 25, 1), 100);
  var total = rows.length, pages = Math.max(Math.ceil(total / size), 1);
  var p = Math.min(Math.max(Number(page) || 1, 1), pages);
  return { rows: rows.slice((p - 1) * size, p * size), total: total, page: p, pageSize: size, pages: pages };
}

function sortRows(rows, key, dir, allowed) {
  if (!key || allowed.indexOf(key) < 0) return rows;
  var m = dir === 'asc' ? 1 : -1;
  return rows.slice().sort(function (a, b) {
    var x = a[key], y = b[key];
    // Sheets may hand numbers back as text; compare numerically when both look numeric.
    if (x !== '' && y !== '' && x != null && y != null && isFinite(x) && isFinite(y)) { x = Number(x); y = Number(y); }
    if (x === y) return 0;
    return (x > y ? 1 : -1) * m;
  });
}

function matchesQuery(row, q, fields) {
  if (!q) return true;
  var needle = String(q).toLowerCase();
  return fields.some(function (f) { return String(row[f] == null ? '' : row[f]).toLowerCase().indexOf(needle) >= 0; });
}


// Delivery. DELIVERED / PARTIAL_DELIVERED are reached only through confirmReceived.
var DELIVERY_TRANSITIONS = {
  PREPARATION: ['READY', 'CANCELLED'],
  READY: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['IN_TRANSIT', 'FAILED'],
  IN_TRANSIT: ['FAILED'],
  DELIVERED: [], PARTIAL_DELIVERED: [], FAILED: [], CANCELLED: []
};
function canDeliveryTransition(from, to) { return (DELIVERY_TRANSITIONS[from] || []).indexOf(to) >= 0; }

/** A unit may enter a delivery only when its QC opened the gate. CONDITIONAL always carries a documented approval (see Qc.submitResult). */
function deliveryGateOpen(unit) {
  return (unit.qc_status === 'PASS' || unit.qc_status === 'CONDITIONAL') && unit.delivery_status === 'READY';
}

function assemblyDone(unit) { return unit.assembly_status === 'COMPLETED' || unit.assembly_status === 'NOT_REQUIRED'; }

/**
 * Validates a QC submission against the template items and decides the result.
 * items: [{template_item_id, is_mandatory}], details: [{template_item_id, result, notes}], requested: optional 'CONDITIONAL'.
 */
function evaluateQc(items, details, requested) {
  var byId = {};
  details.forEach(function (d) { byId[d.template_item_id] = d; });
  var hasFail = false;
  items.forEach(function (it) {
    var d = byId[it.template_item_id], r = d ? String(d.result || '') : '';
    if (!r) {
      if (toBool(it.is_mandatory)) throw new AppError('VALIDATION_ERROR', 'Semua item checklist wajib harus diisi.');
      return;
    }
    oneOf(r, ENUM.QC_ITEM_RESULT, 'Hasil item');
    if (r === 'FAIL') {
      hasFail = true;
      if (!String(d.notes || '').trim()) throw new AppError('VALIDATION_ERROR', 'Item FAIL wajib memiliki catatan defect atau tindakan perbaikan.');
    }
  });
  if (requested && requested !== 'CONDITIONAL') throw new AppError('VALIDATION_ERROR', 'Hasil yang boleh diminta hanya CONDITIONAL.');
  if (requested === 'CONDITIONAL' && !hasFail) throw new AppError('VALIDATION_ERROR', 'CONDITIONAL hanya berlaku jika ada item FAIL.');
  return { hasFail: hasFail, result: !hasFail ? 'PASS' : (requested === 'CONDITIONAL' ? 'CONDITIONAL' : 'FAIL') };
}

// ---- Phase 4: after-sales, warranty, documents ----
ENUM.CASE_TYPE = ['COMPLAINT', 'SERVICE', 'RETURN', 'REPLACEMENT', 'WARRANTY_CLAIM'];
ENUM.CASE_STATUS = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_PART', 'WAITING_VENDOR', 'RESOLVED', 'CLOSED', 'REJECTED'];
ENUM.HANDLING_PARTY = ['INTERNAL', 'VENDOR', 'PRINCIPAL'];

var CASE_TRANSITIONS = {
  OPEN: ['ASSIGNED', 'IN_PROGRESS', 'REJECTED'],
  ASSIGNED: ['IN_PROGRESS', 'REJECTED'],
  IN_PROGRESS: ['WAITING_PART', 'WAITING_VENDOR', 'RESOLVED', 'REJECTED'],
  WAITING_PART: ['IN_PROGRESS', 'RESOLVED'],
  WAITING_VENDOR: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'], // IN_PROGRESS = reopen
  CLOSED: [], REJECTED: []
};
function canCaseTransition(from, to) { return (CASE_TRANSITIONS[from] || []).indexOf(to) >= 0; }
function caseIsOpen(status) { return status !== 'CLOSED' && status !== 'REJECTED'; }

function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

/** ISO date + n months, day clamped to the month length (31 Jan + 1 month = 28/29 Feb). */
function addMonths(iso, n) {
  var y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
  var t = (m - 1) + Number(n), ny = y + Math.floor(t / 12), nm = (t % 12 + 12) % 12 + 1;
  return ny + '-' + pad(nm, 2) + '-' + pad(Math.min(d, daysInMonth(ny, nm)), 2);
}

function addDays(iso, n) {
  var d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Last covered day: a 12-month warranty starting 2026-01-01 ends 2026-12-31. */
function warrantyEnd(start, months) { return addDays(addMonths(start, months), -1); }

function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }

/** Effective warranty status on a given day. Stored status is only used for VOID. */
function warrantyStatus(w, today, soonDays) {
  if (String(w.warranty_status) === 'VOID') return 'VOID';
  if (!w.warranty_start || !w.warranty_end || today < w.warranty_start) return 'NOT_STARTED';
  if (today > w.warranty_end) return 'EXPIRED';
  return daysBetween(today, w.warranty_end) <= soonDays ? 'EXPIRING_SOON' : 'ACTIVE';
}

/** Detects the real file type from the first bytes (0-255), so a renamed .exe cannot pass as a PDF. */
function sniffMime(b) {
  function at(i, arr) { for (var k = 0; k < arr.length; k++) if (b[i + k] !== arr[k]) return false; return true; }
  if (at(0, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf';
  if (at(0, [0xFF, 0xD8, 0xFF])) return 'image/jpeg';
  if (at(0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  return '';
}

function sanitizeFileName(name) {
  var base = String(name == null ? '' : name).split(/[\\/]/).pop().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').replace(/_+/g, '_');
  return (base.slice(-80)) || 'file';
}

// ---- Phase 7: fields from the PO tracking spreadsheet (values taken from its own wording) ----
ENUM.SEGMENT = ['B2B', 'B2G', 'B2C'];
ENUM.VENDOR_PAYMENT = ['UNPAID', 'DP_PAID', 'SETTLING', 'PAID'];
ENUM.VENDOR_STAGE = ['WAITING_CONFIRMATION', 'SPK_ISSUED', 'ON_GOING', 'READY_FOR_QC', 'COMPLETED'];
ENUM.QC_METHOD = ['ONSITE', 'ONLINE'];

/** Expands "SN-001" .. "SN-005" style ranges: prefix + start..end (zero padded to the start's width) + suffix. */
function expandSerialRange(prefix, start, end, suffix) {
  var a = String(start), b = String(end);
  if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) throw new AppError('VALIDATION_ERROR', 'Nomor awal dan akhir harus angka.');
  var from = parseInt(a, 10), to = parseInt(b, 10);
  if (to < from) throw new AppError('VALIDATION_ERROR', 'Nomor akhir tidak boleh lebih kecil dari nomor awal.');
  if (to - from + 1 > 1000) throw new AppError('VALIDATION_ERROR', 'Maksimal 1000 nomor per rentang.');
  var out = [];
  for (var n = from; n <= to; n++) { var d = String(n); while (d.length < a.length) d = '0' + d; out.push(String(prefix || '') + d + String(suffix || '')); }
  return out;
}
ENUM.STOCK_POOL = ['SALE', 'REPLACEMENT'];
ENUM.STOCK_OUT_REASON = ['SOLD', 'REPLACEMENT', 'ADJUSTMENT', 'OTHER'];
ENUM.DELIVERY_ROUTE = ['DIRECT', 'TO_MABEL', 'FROM_MABEL']; // vendor -> end user, vendor -> Mabel (transit), Mabel -> end user
