/** Pure business rules and helpers (no Apps Script globals except AppError from Util.js). Unit-tested in Node. */
var ENUM = {
  ORDER_STATUS: ['RECEIVED', 'VALIDATED', 'CONFIRMED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  // Priority and order_source lists are working defaults; the spec does not define them.
  PRIORITY: ['LOW', 'NORMAL', 'HIGH', 'URGENT'],
  ASSEMBLY_TYPE: ['INTERNAL', 'VENDOR', 'NONE', 'CONFIGURATION'],
  ITEM_STATUS: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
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
    if (x === y) return 0;
    return (x > y ? 1 : -1) * m;
  });
}

function matchesQuery(row, q, fields) {
  if (!q) return true;
  var needle = String(q).toLowerCase();
  return fields.some(function (f) { return String(row[f] == null ? '' : row[f]).toLowerCase().indexOf(needle) >= 0; });
}
