/**
 * Warranty is never derived from the delivery date: start, duration and basis are entered explicitly.
 * Status is computed from the dates on read; only VOID is stored.
 */
var Warranty = (function () {
  function soonDays() {
    var c = Db.find('M_Configuration', 'warranty.expiring_soon_days'), n = c ? Number(c.config_value) : NaN;
    return isFinite(n) && n >= 0 ? n : 30; // working default until the policy is set in M_Configuration
  }

  function decorate(w, today, soon, claimedUnits) {
    var st = warrantyStatus(w, today, soon);
    return Object.assign({}, w, { effective_status: st, claimed: !!claimedUnits[w.unit_id] && st !== 'VOID', days_left: w.warranty_end ? daysBetween(today, w.warranty_end) : '' });
  }

  function openClaims() {
    var m = {};
    Db.list('T_AfterSales').forEach(function (c) { if (c.case_type === 'WARRANTY_CLAIM' && caseIsOpen(c.case_status)) m[c.unit_id] = true; });
    return m;
  }

  function mirrorUnit(tx, unitId) {
    var best = null;
    tx.list('T_Warranty').filter(function (w) { return w.unit_id === unitId && w.warranty_status !== 'VOID'; }).forEach(function (w) { if (!best || w.warranty_end > best.warranty_end) best = w; });
    tx.update('T_Unit', unitId, { warranty_start: best ? best.warranty_start : '', warranty_end: best ? best.warranty_end : '', updated_at: nowIso() });
  }

  function cleanInput(tx, p, base) {
    var start = p.warranty_start !== undefined ? p.warranty_start : base.warranty_start;
    var months = p.warranty_duration !== undefined ? p.warranty_duration : base.warranty_duration;
    if (!isIsoDate(start)) throw new AppError('VALIDATION_ERROR', 'Tanggal mulai garansi wajib diisi (YYYY-MM-DD). Tanggal ini tidak diambil otomatis dari tanggal kirim.');
    months = toPositiveInt(months, 120, 'Durasi garansi (bulan)');
    var terms = p.warranty_terms !== undefined ? clip(p.warranty_terms, 1000) : base.warranty_terms;
    var docId = p.source_document_id !== undefined ? clip(p.source_document_id, 60) : base.source_document_id;
    if (!docId && !terms) throw new AppError('VALIDATION_ERROR', 'Dasar garansi wajib dicantumkan: unggah dokumen sumber atau tulis ketentuan garansi.');
    if (docId && !tx.find('T_Document', docId)) throw new AppError('VALIDATION_ERROR', 'Dokumen sumber tidak ditemukan.');
    return { warranty_start: start, warranty_duration: months, warranty_end: warrantyEnd(start, months), warranty_type: p.warranty_type !== undefined ? clip(p.warranty_type, 60) : base.warranty_type, warranty_terms: terms, source_document_id: docId };
  }

  function create(ctx, p) {
    requireFields(p, ['unit_id']);
    return Db.tx(function (tx) {
      var u = tx.find('T_Unit', p.unit_id);
      if (!u || u.unit_status === 'CANCELLED') throw new AppError('VALIDATION_ERROR', 'Unit tidak valid.');
      var w = Object.assign({ warranty_id: newId('WRN'), unit_id: u.unit_id, warranty_status: 'ACTIVE', created_at: nowIso(), updated_at: nowIso() }, cleanInput(tx, p, { warranty_type: '', warranty_terms: '', source_document_id: '' }));
      tx.insert('T_Warranty', w);
      mirrorUnit(tx, u.unit_id);
      tx.insert('T_Activity_Log', auditEntry('T_Warranty', w.warranty_id, 'CREATE', 'warranty_end', '', w.warranty_end, w.warranty_duration + ' bulan sejak ' + w.warranty_start, ctx.email));
      tx.insert('T_Activity_Log', auditEntry('T_Unit', u.unit_id, 'WARRANTY_SET', 'warranty_end', u.warranty_end, w.warranty_end, w.warranty_id, ctx.email));
      return w;
    });
  }

  function update(ctx, p) {
    requireFields(p, ['warranty_id', 'reason']);
    return Db.tx(function (tx) {
      var w = tx.find('T_Warranty', p.warranty_id);
      if (!w) throw new AppError('NOT_FOUND', 'Garansi tidak ditemukan.', 404);
      if (w.warranty_status === 'VOID') throw new AppError('INVALID_STATE', 'Garansi sudah di-VOID.');
      var patch = cleanInput(tx, p, w);
      patch.updated_at = nowIso();
      var after = tx.update('T_Warranty', w.warranty_id, patch).after;
      mirrorUnit(tx, w.unit_id);
      tx.insertMany('T_Activity_Log', auditDiff('T_Warranty', w.warranty_id, w, after, ['warranty_start', 'warranty_duration', 'warranty_end', 'warranty_type', 'warranty_terms', 'source_document_id'], ctx.email, clip(p.reason, 300)));
      return after;
    });
  }

  function voidWarranty(ctx, p) {
    requireFields(p, ['warranty_id', 'reason']);
    return Db.tx(function (tx) {
      var w = tx.find('T_Warranty', p.warranty_id);
      if (!w) throw new AppError('NOT_FOUND', 'Garansi tidak ditemukan.', 404);
      if (w.warranty_status === 'VOID') throw new AppError('INVALID_STATE', 'Garansi sudah di-VOID.');
      var after = tx.update('T_Warranty', w.warranty_id, { warranty_status: 'VOID', updated_at: nowIso() }).after;
      mirrorUnit(tx, w.unit_id);
      tx.insert('T_Activity_Log', auditEntry('T_Warranty', w.warranty_id, 'VOID', 'warranty_status', w.warranty_status, 'VOID', clip(p.reason, 300), ctx.email));
      return after;
    });
  }

  /** Picks the warranty covering `date`; otherwise the non-void one ending last. */
  function verifyOn(unitId, date) {
    var soon = soonDays(), all = Db.list('T_Warranty').filter(function (w) { return w.unit_id === unitId && w.warranty_status !== 'VOID'; });
    if (!all.length) return { valid: false, status: 'NONE', message: 'Unit belum memiliki data garansi.', warranty: null };
    var covering = all.filter(function (w) { var s = warrantyStatus(w, date, soon); return s === 'ACTIVE' || s === 'EXPIRING_SOON'; });
    var pick = covering.length ? covering.sort(function (a, b) { return a.warranty_end < b.warranty_end ? 1 : -1; })[0] : all.sort(function (a, b) { return a.warranty_end < b.warranty_end ? 1 : -1; })[0];
    var st = warrantyStatus(pick, date, soon);
    var valid = st === 'ACTIVE' || st === 'EXPIRING_SOON';
    var msg = valid ? 'Garansi berlaku sampai ' + pick.warranty_end + '.' : (st === 'EXPIRED' ? 'Garansi berakhir pada ' + pick.warranty_end + '.' : 'Garansi belum mulai (' + pick.warranty_start + ').');
    return { valid: valid, status: st, message: msg, warranty: pick };
  }

  function verify(ctx, p) {
    requireFields(p, ['unit_id']);
    var date = p.date || todayIso();
    if (!isIsoDate(date)) throw new AppError('VALIDATION_ERROR', 'Tanggal tidak valid.');
    if (!Db.find('T_Unit', p.unit_id)) throw new AppError('NOT_FOUND', 'Unit tidak ditemukan.', 404);
    return verifyOn(p.unit_id, date);
  }

  function claim(ctx, p) {
    requireFields(p, ['unit_id', 'customer_complaint']);
    return Db.tx(function (tx) {
      var v = verifyOn(p.unit_id, todayIso());
      if (!v.valid) throw new AppError('WARRANTY_INVALID', 'Klaim garansi ditolak: ' + v.message);
      var c = AfterSales.createCaseTx(tx, ctx, Object.assign({}, p, { case_type: 'WARRANTY_CLAIM' }));
      tx.insert('T_Activity_Log', auditEntry('T_Warranty', v.warranty.warranty_id, 'CLAIM', 'case_number', '', c.case_number, 'Diverifikasi: ' + v.message, ctx.email));
      return { case: c, warranty: v.warranty };
    });
  }

  function list(ctx, p) {
    var today = todayIso(), soon = soonDays(), claimed = openClaims();
    var units = mapBy(Db.list('T_Unit'), 'unit_id'), items = mapBy(Db.list('T_Order_Item'), 'item_id'), orders = mapBy(Db.list('T_Order'), 'order_id'), custs = mapBy(Db.list('M_Customer'), 'customer_id');
    var rows = Db.list('T_Warranty').map(function (w) {
      var d = decorate(w, today, soon, claimed), u = units[w.unit_id] || {}, it = items[u.item_id] || {}, o = orders[u.order_id] || {};
      return Object.assign(d, { serial_number: u.serial_number || '', product_name: it.product_name_snapshot || '', order_id: u.order_id || '', customer_name: (custs[o.customer_id] || {}).customer_name || '' });
    }).filter(function (w) {
      return (!p.status || w.effective_status === p.status || (p.status === 'CLAIMED' && w.claimed)) && (!p.expiring_within_days || (w.effective_status !== 'EXPIRED' && w.effective_status !== 'VOID' && w.days_left !== '' && w.days_left <= Number(p.expiring_within_days))) &&
        matchesQuery(w, p.q, ['warranty_id', 'unit_id', 'serial_number', 'product_name', 'customer_name', 'order_id']);
    });
    rows = sortRows(rows, p.sort || 'warranty_end', p.dir || 'asc', ['warranty_end', 'warranty_start', 'unit_id']);
    var res = paginate(rows, p.page, p.pageSize);
    res.expiring_soon_days = soon;
    return res;
  }

  function getHistory(ctx, p) {
    requireFields(p, ['unit_id']);
    var today = todayIso(), soon = soonDays(), claimed = openClaims();
    var ws = Db.list('T_Warranty').filter(function (w) { return w.unit_id === p.unit_id; });
    var ids = {};
    ws.forEach(function (w) { ids[w.warranty_id] = true; });
    var log = Db.list('T_Activity_Log').filter(function (a) { return a.reference_type === 'T_Warranty' && ids[a.reference_id]; }).reverse();
    return { warranties: ws.map(function (w) { return decorate(w, today, soon, claimed); }), history: sortRows(log, 'timestamp', 'desc', ['timestamp']),
      claims: Db.list('T_AfterSales').filter(function (c) { return c.unit_id === p.unit_id && c.case_type === 'WARRANTY_CLAIM'; }) };
  }

  return { create: create, update: update, void: voidWarranty, verify: verify, claim: claim, list: list, getHistory: getHistory };
})();
