/** Shared helpers: errors, ids, time, property access. */
function AppError(code, message, status) {
  this.name = 'AppError';
  this.code = code;
  this.message = message;
  this.status = status || 400;
}
AppError.prototype = Object.create(Error.prototype);

function newId(prefix) {
  return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
}

function nowIso() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function getProp(key, required) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  if (required && !v) throw new AppError('NOT_CONFIGURED', 'Konfigurasi sistem belum lengkap: ' + key, 500);
  return v;
}

function toBool(v) {
  return v === true || String(v).toUpperCase() === 'TRUE';
}

function sha256Hex(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function requireFields(obj, fields) {
  fields.forEach(function (f) {
    if (obj == null || obj[f] == null || String(obj[f]).trim() === '') {
      throw new AppError('VALIDATION_ERROR', 'Field wajib diisi: ' + f);
    }
  });
}

/** Sequential counter. Call inside Db.tx so the read-increment-write is atomic. */
function nextCounter(tx, key) {
  var c = tx.find('S_Counter', key), n = c ? Number(c.counter_value) + 1 : 1;
  if (c) tx.update('S_Counter', key, { counter_value: n, updated_at: nowIso() });
  else tx.insert('S_Counter', { counter_key: key, counter_value: n, updated_at: nowIso() });
  return n;
}

function todayIso() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function activeOnly(row) { return toBool(row.is_active); }

function mapBy(rows, key) {
  var m = {};
  rows.forEach(function (r) { m[r[key]] = r; });
  return m;
}
