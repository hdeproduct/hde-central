/**
 * Repository over Google Sheets. All values are stored as plain text/number
 * (columns are formatted "@") so serial numbers and ids are never auto-converted.
 */
var Db = (function () {
  var _ss = null;
  var _byName = {};

  function schemaOf(name) {
    var s = _byName[name];
    if (!s) {
      SCHEMA.forEach(function (t) { _byName[t.name] = t; });
      s = _byName[name];
    }
    if (!s) throw new AppError('INTERNAL_ERROR', 'Tabel tidak dikenal: ' + name, 500);
    return s;
  }

  function spreadsheet() {
    if (!_ss) _ss = SpreadsheetApp.openById(getProp('SPREADSHEET_ID', true));
    return _ss;
  }

  function sheet(name) {
    var sh = spreadsheet().getSheetByName(name);
    if (!sh) throw new AppError('NOT_INITIALIZED', 'Database belum diinisialisasi (sheet ' + name + ' tidak ada).', 500);
    return sh;
  }

  function cell(v) {
    if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Jakarta', "yyyy-MM-dd'T'HH:mm:ssXXX");
    return v;
  }

  function rowToObj(cols, row) {
    var o = {};
    for (var i = 0; i < cols.length; i++) o[cols[i]] = cell(row[i]);
    return o;
  }

  function list(name) {
    var t = schemaOf(name), sh = sheet(name);
    var last = sh.getLastRow();
    if (last < 2) return [];
    var vals = sh.getRange(2, 1, last - 1, t.columns.length).getValues();
    var out = [];
    for (var i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) !== '') out.push(rowToObj(t.columns, vals[i]));
    }
    return out;
  }

  function find(name, id) {
    var t = schemaOf(name), pkIdx = t.columns.indexOf(t.pk);
    var rows = list(name);
    for (var i = 0; i < rows.length; i++) if (String(rows[i][t.columns[pkIdx]]) === String(id)) return rows[i];
    return null;
  }

  function withLock(fn) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new AppError('BUSY', 'Sistem sedang sibuk, coba lagi.', 503);
    try { return fn(); } finally { lock.releaseLock(); }
  }

  function checkForeignKeys(t, obj) {
    t.fks.forEach(function (fk) {
      var v = obj[fk[0]];
      if (v != null && String(v) !== '' && !find(fk[1], v)) {
        throw new AppError('VALIDATION_ERROR', 'Referensi tidak valid: ' + fk[0] + ' = ' + v);
      }
    });
  }

  function insertRaw(name, obj) {
    var t = schemaOf(name);
    {
      var rec = {};
      t.columns.forEach(function (c) { rec[c] = obj[c] == null ? '' : obj[c]; });
      if (!rec[t.pk]) rec[t.pk] = newId(name.replace(/^[A-Z]_/, '').toUpperCase().slice(0, 6));
      if (find(name, rec[t.pk])) throw new AppError('DUPLICATE', 'ID sudah ada: ' + rec[t.pk]);
      checkForeignKeys(t, rec);
      sheet(name).appendRow(t.columns.map(function (c) { return rec[c]; }));
      return rec;
    }
  }

  function updateRaw(name, id, patch) {
    var t = schemaOf(name);
    {
      var sh = sheet(name), last = sh.getLastRow();
      if (last < 2) throw new AppError('NOT_FOUND', 'Data tidak ditemukan.', 404);
      var vals = sh.getRange(2, 1, last - 1, t.columns.length).getValues();
      var pkIdx = t.columns.indexOf(t.pk);
      for (var i = 0; i < vals.length; i++) {
        if (String(vals[i][pkIdx]) !== String(id)) continue;
        var before = rowToObj(t.columns, vals[i]);
        var after = {};
        t.columns.forEach(function (c) { after[c] = (c !== t.pk && patch[c] !== undefined) ? patch[c] : before[c]; });
        checkForeignKeys(t, after);
        sh.getRange(i + 2, 1, 1, t.columns.length).setValues([t.columns.map(function (c) { return after[c]; })]);
        return { before: before, after: after };
      }
      throw new AppError('NOT_FOUND', 'Data tidak ditemukan.', 404);
    }
  }

  /** Many rows in one write. Checks pk uniqueness and foreign keys against data read once. */
  function insertManyRaw(name, objs) {
    if (!objs.length) return [];
    var t = schemaOf(name), sh = sheet(name);
    var pkSeen = {};
    list(name).forEach(function (r) { pkSeen[String(r[t.pk])] = true; });
    var fkSets = {};
    t.fks.forEach(function (fk) {
      if (!fkSets[fk[1]]) { fkSets[fk[1]] = {}; var rt = schemaOf(fk[1]); list(fk[1]).forEach(function (r) { fkSets[fk[1]][String(r[rt.pk])] = true; }); }
    });
    var recs = objs.map(function (obj) {
      var rec = {};
      t.columns.forEach(function (c) { rec[c] = obj[c] == null ? '' : obj[c]; });
      if (!rec[t.pk]) rec[t.pk] = newId(name.replace(/^[A-Z]_/, '').toUpperCase().slice(0, 6));
      if (pkSeen[String(rec[t.pk])]) throw new AppError('DUPLICATE', 'ID sudah ada: ' + rec[t.pk]);
      pkSeen[String(rec[t.pk])] = true;
      t.fks.forEach(function (fk) {
        var v = rec[fk[0]];
        if (v !== '' && !fkSets[fk[1]][String(v)] && !(fk[1] === name && pkSeen[String(v)])) {
          throw new AppError('VALIDATION_ERROR', 'Referensi tidak valid: ' + fk[0] + ' = ' + v);
        }
      });
      return rec;
    });
    sh.getRange(sh.getLastRow() + 1, 1, recs.length, t.columns.length).setValues(recs.map(function (r) { return t.columns.map(function (c) { return r[c]; }); }));
    return recs;
  }

  /** Run fn under the script lock with raw (non-locking) operations, so check-then-write is atomic. */
  function tx(fn) {
    return withLock(function () {
      return fn({ list: list, find: find, insert: insertRaw, insertMany: insertManyRaw, update: updateRaw });
    });
  }

  // The script lock is not reentrant, so only the public wrappers take it.
  function insert(name, obj) { return withLock(function () { return insertRaw(name, obj); }); }
  function update(name, id, patch) { return withLock(function () { return updateRaw(name, id, patch); }); }

  /** Insert or replace by primary key. Used for seed data and configuration. */
  function upsert(name, obj) {
    var t = schemaOf(name);
    return withLock(function () {
      var existing = find(name, obj[t.pk]);
      if (existing) return { created: false, row: updateRaw(name, obj[t.pk], obj).after };
      return { created: true, row: insertRaw(name, obj) };
    });
  }

  return { list: list, find: find, insert: insert, insertMany: function (n, o) { return withLock(function () { return insertManyRaw(n, o); }); }, update: update, upsert: upsert, tx: tx, schemaOf: schemaOf, spreadsheet: spreadsheet, sheet: sheet };
})();

/** Append-only audit trail. Never throws into the caller's transaction. */
function auditEntry(refType, refId, action, field, oldV, newV, description, actor) {
  return {
    activity_id: newId('ACT'), reference_type: refType, reference_id: refId, activity_action: action,
    field_name: field || '', old_value: oldV == null ? '' : String(oldV), new_value: newV == null ? '' : String(newV),
    activity_description: description || '', actor: actor || 'system', timestamp: nowIso()
  };
}

/** One audit entry per changed field. Use inside Db.tx via tx.insertMany('T_Activity_Log', ...). */
function auditDiff(refType, refId, before, after, fields, actor, description) {
  return fields.filter(function (f) { return String(before[f]) !== String(after[f]); }).map(function (f) {
    return auditEntry(refType, refId, 'UPDATE', f, before[f], after[f], description, actor);
  });
}

function auditLog(refType, refId, action, field, oldV, newV, description, actor) {
  try {
    Db.insert('T_Activity_Log', auditEntry(refType, refId, action, field, oldV, newV, description, actor));
  } catch (e) {
    console.error('auditLog failed: ' + e.message);
  }
}
