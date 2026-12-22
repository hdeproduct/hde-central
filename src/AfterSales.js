var AfterSales = (function () {
  var FIELDS = ['customer_complaint', 'diagnosis', 'assigned_pic_id', 'handling_party', 'vendor_id', 'priority', 'sla_due_date', 'resolution'];

  function checkParty(tx, party, vendorId) {
    oneOf(party, ENUM.HANDLING_PARTY, 'Pihak penanganan');
    if (party === 'VENDOR') {
      var v = vendorId && tx.find('M_Vendor', vendorId);
      if (!v || !activeOnly(v)) throw new AppError('VALIDATION_ERROR', 'Penanganan oleh VENDOR wajib memilih vendor yang aktif.');
    }
  }

  function checkPic(tx, picId) {
    if (picId) { var pic = tx.find('M_PIC', picId); if (!pic || !activeOnly(pic)) throw new AppError('VALIDATION_ERROR', 'PIC tidak valid atau tidak aktif.'); }
  }

  function logEntry(caseId, type, desc, before, after, picId, docId, actor) {
    return { log_id: newId('CLG'), case_id: caseId, activity_date: nowIso(), activity_type: type, description: clip(desc, 1000), pic_id: picId || '', status_before: before || '', status_after: after || '', document_id: docId || '' };
  }

  /** Shared by case.create and warranty.claim. Call inside Db.tx. */
  function createCaseTx(tx, ctx, p) {
    oneOf(p.case_type, ENUM.CASE_TYPE, 'Jenis case');
    var u = tx.find('T_Unit', p.unit_id);
    if (!u || u.unit_status === 'CANCELLED') throw new AppError('VALIDATION_ERROR', 'Unit tidak valid.');
    if (u.unit_status === 'REPLACED') throw new AppError('INVALID_STATE', 'Unit ini sudah diganti. Buat case pada unit penggantinya.');
    if (u.delivery_status !== 'DELIVERED') throw new AppError('INVALID_STATE', 'After-sales hanya untuk unit yang sudah diterima customer.');
    var complaint = clip(p.customer_complaint, 2000);
    if (!complaint) throw new AppError('VALIDATION_ERROR', 'Keluhan customer wajib diisi.');
    var reported = p.reported_date || todayIso();
    if (!isIsoDate(reported) || reported > todayIso()) throw new AppError('VALIDATION_ERROR', 'Tanggal laporan tidak valid atau di masa depan.');
    var sla = p.sla_due_date || '';
    if (sla && (!isIsoDate(sla) || sla < reported)) throw new AppError('VALIDATION_ERROR', 'Batas SLA tidak valid.');
    var party = p.handling_party || 'INTERNAL', priority = oneOf(p.priority || 'NORMAL', ENUM.PRIORITY, 'Prioritas');
    checkParty(tx, party, p.vendor_id); checkPic(tx, p.assigned_pic_id);
    var year = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
    var c = { case_id: newId('CAS'), unit_id: u.unit_id, case_number: 'HDE-CASE-' + year + '-' + pad(nextCounter(tx, 'CASE-' + year), 6), case_type: p.case_type, reported_date: reported,
      customer_complaint: complaint, diagnosis: '', assigned_pic_id: p.assigned_pic_id || '', handling_party: party, vendor_id: party === 'VENDOR' ? p.vendor_id : '', priority: priority, sla_due_date: sla,
      resolution: '', case_status: p.assigned_pic_id ? 'ASSIGNED' : 'OPEN', closed_date: '', replacement_unit_id: '', created_at: nowIso(), updated_at: nowIso() };
    tx.insert('T_AfterSales', c);
    tx.insert('T_AfterSales_Log', logEntry(c.case_id, 'CREATED', 'Case dibuat: ' + p.case_type, '', c.case_status, c.assigned_pic_id, '', ctx.email));
    tx.insert('T_Activity_Log', auditEntry('T_Unit', u.unit_id, 'CASE_CREATED', 'case_number', '', c.case_number, p.case_type, ctx.email));
    return c;
  }

  function create(ctx, p) {
    if (p.case_type === 'WARRANTY_CLAIM') throw new AppError('VALIDATION_ERROR', 'Klaim garansi harus dibuat lewat menu Garansi agar masa garansi diverifikasi.');
    requireFields(p, ['unit_id', 'case_type']);
    return Db.tx(function (tx) { return createCaseTx(tx, ctx, p); });
  }

  function update(ctx, p) {
    requireFields(p, ['case_id']);
    return Db.tx(function (tx) {
      var c = tx.find('T_AfterSales', p.case_id);
      if (!c) throw new AppError('NOT_FOUND', 'Case tidak ditemukan.', 404);
      if (!caseIsOpen(c.case_status)) throw new AppError('INVALID_STATE', 'Case sudah ' + c.case_status + ' dan tidak dapat diubah.');
      var patch = {};
      FIELDS.forEach(function (f) { if (p[f] !== undefined) patch[f] = f === 'priority' ? oneOf(p[f], ENUM.PRIORITY, 'Prioritas') : clip(p[f], f === 'customer_complaint' || f === 'diagnosis' || f === 'resolution' ? 2000 : 100); });
      var m = Object.assign({}, c, patch);
      if (patch.customer_complaint !== undefined && !m.customer_complaint) throw new AppError('VALIDATION_ERROR', 'Keluhan customer wajib diisi.');
      if (patch.sla_due_date && (!isIsoDate(patch.sla_due_date) || patch.sla_due_date < c.reported_date)) throw new AppError('VALIDATION_ERROR', 'Batas SLA tidak valid.');
      checkParty(tx, m.handling_party, m.vendor_id); checkPic(tx, m.assigned_pic_id);
      if (m.handling_party !== 'VENDOR') patch.vendor_id = '';
      patch.updated_at = nowIso();
      var after = tx.update('T_AfterSales', c.case_id, patch).after;
      var diff = auditDiff('T_AfterSales', c.case_id, c, after, Object.keys(patch).filter(function (k) { return k !== 'updated_at'; }), ctx.email, 'Case diubah');
      tx.insertMany('T_Activity_Log', diff);
      if (diff.length) tx.insert('T_AfterSales_Log', logEntry(c.case_id, 'UPDATED', 'Diubah: ' + diff.map(function (d) { return d.field_name; }).join(', '), c.case_status, c.case_status, after.assigned_pic_id, '', ctx.email));
      return after;
    });
  }

  function updateStatus(ctx, p) {
    requireFields(p, ['case_id', 'status']);
    oneOf(p.status, ENUM.CASE_STATUS, 'Status');
    return Db.tx(function (tx) {
      var c = tx.find('T_AfterSales', p.case_id);
      if (!c) throw new AppError('NOT_FOUND', 'Case tidak ditemukan.', 404);
      var from = c.case_status, to = p.status, note = clip(p.note, 1000);
      if (!canCaseTransition(from, to)) throw new AppError('INVALID_STATE', 'Perubahan status ' + from + ' ke ' + to + ' tidak diizinkan.');
      var patch = { case_status: to, updated_at: nowIso() };
      if (p.assigned_pic_id) { checkPic(tx, p.assigned_pic_id); patch.assigned_pic_id = p.assigned_pic_id; }
      var m = Object.assign({}, c, patch);
      if (p.resolution !== undefined) { m.resolution = patch.resolution = clip(p.resolution, 2000); }
      if (to === 'ASSIGNED' && !m.assigned_pic_id) throw new AppError('VALIDATION_ERROR', 'Pilih PIC sebelum status ASSIGNED.');
      if (to === 'WAITING_VENDOR' && !(m.handling_party === 'VENDOR' && m.vendor_id)) throw new AppError('VALIDATION_ERROR', 'WAITING_VENDOR hanya untuk case yang ditangani vendor.');
      if ((to === 'RESOLVED' || to === 'CLOSED') && !m.resolution) throw new AppError('VALIDATION_ERROR', 'Resolusi wajib diisi sebelum case diselesaikan atau ditutup.');
      if (to === 'CLOSED' && c.case_type === 'REPLACEMENT' && !c.replacement_unit_id) throw new AppError('VALIDATION_ERROR', 'Case REPLACEMENT wajib menghubungkan unit pengganti sebelum ditutup.');
      if (to === 'REJECTED') { if (!note) throw new AppError('VALIDATION_ERROR', 'Alasan penolakan wajib diisi.'); if (!m.resolution) patch.resolution = note; }
      if (to === 'CLOSED' || to === 'REJECTED') patch.closed_date = todayIso();
      if (from === 'RESOLVED' && to === 'IN_PROGRESS') patch.closed_date = '';
      var after = tx.update('T_AfterSales', c.case_id, patch).after;
      tx.insert('T_AfterSales_Log', logEntry(c.case_id, 'STATUS', note || (from + ' → ' + to), from, to, after.assigned_pic_id, p.document_id, ctx.email));
      tx.insert('T_Activity_Log', auditEntry('T_AfterSales', c.case_id, 'STATUS_CHANGE', 'case_status', from, to, note, ctx.email));
      return after;
    });
  }

  function addLog(ctx, p) {
    requireFields(p, ['case_id', 'description']);
    return Db.tx(function (tx) {
      var c = tx.find('T_AfterSales', p.case_id);
      if (!c) throw new AppError('NOT_FOUND', 'Case tidak ditemukan.', 404);
      if (!caseIsOpen(c.case_status)) throw new AppError('INVALID_STATE', 'Case sudah ditutup.');
      return tx.insert('T_AfterSales_Log', logEntry(c.case_id, 'NOTE', p.description, c.case_status, c.case_status, c.assigned_pic_id, p.document_id, ctx.email));
    });
  }

  function linkReplacement(ctx, p) {
    requireFields(p, ['case_id', 'replacement_unit_id']);
    return Db.tx(function (tx) {
      var c = tx.find('T_AfterSales', p.case_id);
      if (!c) throw new AppError('NOT_FOUND', 'Case tidak ditemukan.', 404);
      if (c.case_type !== 'REPLACEMENT') throw new AppError('INVALID_STATE', 'Hanya case REPLACEMENT yang dapat menghubungkan unit pengganti.');
      if (!caseIsOpen(c.case_status)) throw new AppError('INVALID_STATE', 'Case sudah ditutup.');
      if (c.replacement_unit_id) throw new AppError('INVALID_STATE', 'Unit pengganti sudah dihubungkan.');
      var nu = tx.find('T_Unit', p.replacement_unit_id), old = tx.find('T_Unit', c.unit_id);
      if (!nu || nu.unit_id === old.unit_id || ['CANCELLED', 'REPLACED'].indexOf(nu.unit_status) >= 0) throw new AppError('VALIDATION_ERROR', 'Unit pengganti tidak valid.');
      if (tx.list('T_AfterSales').some(function (x) { return x.replacement_unit_id === nu.unit_id; })) throw new AppError('DUPLICATE', 'Unit tersebut sudah menjadi pengganti pada case lain.');
      var after = tx.update('T_AfterSales', c.case_id, { replacement_unit_id: nu.unit_id, updated_at: nowIso() }).after;
      tx.update('T_Unit', old.unit_id, { unit_status: 'REPLACED', updated_at: nowIso() });
      tx.insert('T_AfterSales_Log', logEntry(c.case_id, 'REPLACEMENT_LINKED', 'Unit lama ' + old.unit_id + ' diganti ' + nu.unit_id, c.case_status, c.case_status, c.assigned_pic_id, '', ctx.email));
      tx.insertMany('T_Activity_Log', [auditEntry('T_Unit', old.unit_id, 'REPLACED_BY', 'unit_status', old.unit_status, 'REPLACED', 'Diganti oleh ' + nu.unit_id + ' (' + c.case_number + ')', ctx.email),
        auditEntry('T_Unit', nu.unit_id, 'REPLACEMENT_FOR', '', '', old.unit_id, c.case_number, ctx.email)]);
      return after;
    });
  }

  function list(ctx, p) {
    var units = mapBy(Db.list('T_Unit'), 'unit_id'), items = mapBy(Db.list('T_Order_Item'), 'item_id'), orders = mapBy(Db.list('T_Order'), 'order_id'), custs = mapBy(Db.list('M_Customer'), 'customer_id'), pics = mapBy(Db.list('M_PIC'), 'pic_id');
    var today = todayIso();
    var rows = Db.list('T_AfterSales').map(function (c) {
      var u = units[c.unit_id] || {}, it = items[u.item_id] || {}, o = orders[u.order_id] || {};
      return Object.assign({}, c, { serial_number: u.serial_number || '', order_id: u.order_id || '', product_name: it.product_name_snapshot || '', customer_name: (custs[o.customer_id] || {}).customer_name || '',
        pic_name: (pics[c.assigned_pic_id] || {}).pic_name || '', overdue: caseIsOpen(c.case_status) && !!c.sla_due_date && c.sla_due_date < today });
    }).filter(function (c) {
      return (!p.status || c.case_status === p.status) && (!p.case_type || c.case_type === p.case_type) && (!p.unit_id || c.unit_id === p.unit_id) && (!p.open || caseIsOpen(c.case_status)) && (!p.overdue || c.overdue) &&
        matchesQuery(c, p.q, ['case_number', 'unit_id', 'serial_number', 'customer_name', 'product_name', 'customer_complaint']);
    });
    rows = sortRows(rows, p.sort || 'case_number', p.dir || 'desc', ['case_number', 'reported_date', 'sla_due_date', 'case_status', 'priority']);
    return paginate(rows, p.page, p.pageSize);
  }

  function getDetail(ctx, p) {
    requireFields(p, ['case_id']);
    var c = Db.find('T_AfterSales', p.case_id);
    if (!c) throw new AppError('NOT_FOUND', 'Case tidak ditemukan.', 404);
    var u = Db.find('T_Unit', c.unit_id), o = Db.find('T_Order', u.order_id), pics = mapBy(Db.list('M_PIC'), 'pic_id');
    var logs = Db.list('T_AfterSales_Log').filter(function (l) { return l.case_id === c.case_id; }).reverse().map(function (l) { return Object.assign({}, l, { pic_name: (pics[l.pic_id] || {}).pic_name || '' }); });
    var replaces = Db.list('T_AfterSales').filter(function (x) { return x.replacement_unit_id === c.unit_id; });
    return { case: c, unit: u, order: o, customer: Db.find('M_Customer', o.customer_id), logs: logs, replacement_unit: c.replacement_unit_id ? Db.find('T_Unit', c.replacement_unit_id) : null,
      replaces_case: replaces.length ? replaces[0].case_number : '', overdue: caseIsOpen(c.case_status) && !!c.sla_due_date && c.sla_due_date < todayIso() };
  }

  return { createCaseTx: createCaseTx, create: create, update: update, updateStatus: updateStatus, addLog: addLog, linkReplacement: linkReplacement, list: list, getDetail: getDetail };
})();
