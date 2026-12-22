var Qc = (function () {
  var ORDER_OK = ['CONFIRMED', 'IN_PROGRESS'];

  // ---- templates (versions are immutable once created; fix mistakes with a new version) ----
  function listTemplates(ctx, p) {
    var cats = mapBy(Db.list('M_Product_Category'), 'category_id'), counts = {};
    Db.list('M_QC_TEMPLATE_ITEM').forEach(function (i) { counts[i.qc_template_id] = (counts[i.qc_template_id] || 0) + 1; });
    var rows = Db.list('M_QC_TEMPLATE').filter(function (t) { return (!p.category_id || t.category_id === p.category_id) && (!p.activeOnly || activeOnly(t)); })
      .map(function (t) { return Object.assign({}, t, { category_name: (cats[t.category_id] || {}).category_name || '', item_count: counts[t.qc_template_id] || 0 }); });
    return paginate(rows, p.page, p.pageSize || 50);
  }

  function getTemplate(ctx, p) {
    requireFields(p, ['qc_template_id']);
    var t = Db.find('M_QC_TEMPLATE', p.qc_template_id);
    if (!t) throw new AppError('NOT_FOUND', 'Template tidak ditemukan.', 404);
    var items = Db.list('M_QC_TEMPLATE_ITEM').filter(function (i) { return i.qc_template_id === t.qc_template_id; });
    return { template: t, items: sortRows(items, 'sort_order', 'asc', ['sort_order']) };
  }

  function createTemplate(ctx, p) {
    requireFields(p, ['category_id', 'template_name', 'version', 'effective_date']);
    if (!isIsoDate(p.effective_date)) throw new AppError('VALIDATION_ERROR', 'Effective date harus berformat YYYY-MM-DD.');
    if (!Array.isArray(p.items) || !p.items.length) throw new AppError('VALIDATION_ERROR', 'Template harus memiliki minimal satu item checklist.');
    if (p.items.length > 100) throw new AppError('VALIDATION_ERROR', 'Maksimal 100 item per template.');
    return Db.tx(function (tx) {
      if (!tx.find('M_Product_Category', p.category_id)) throw new AppError('VALIDATION_ERROR', 'Kategori tidak valid.');
      var name = clip(p.template_name, 150), ver = clip(p.version, 20);
      if (tx.list('M_QC_TEMPLATE').some(function (t) { return t.category_id === p.category_id && t.template_name.toLowerCase() === name.toLowerCase() && t.version === ver; })) {
        throw new AppError('DUPLICATE', 'Template dengan nama dan versi yang sama sudah ada.');
      }
      var tid = newId('QCT');
      var items = p.items.map(function (it, i) {
        requireFields(it, ['item_name']);
        return { template_item_id: tid + '-' + pad(i + 1, 3), qc_template_id: tid, item_code: 'QC-' + pad(i + 1, 3), item_name: clip(it.item_name, 200), inspection_method: clip(it.inspection_method, 300),
          is_mandatory: it.is_mandatory === undefined ? true : toBool(it.is_mandatory), sort_order: i + 1, is_active: true };
      });
      var t = tx.insert('M_QC_TEMPLATE', { qc_template_id: tid, category_id: p.category_id, template_name: name, version: ver, effective_date: p.effective_date, is_active: true });
      tx.insertMany('M_QC_TEMPLATE_ITEM', items);
      tx.insert('T_Activity_Log', auditEntry('M_QC_TEMPLATE', tid, 'CREATE', '', '', ver, name + ' dengan ' + items.length + ' item', ctx.email));
      return { template: t, items: items };
    });
  }

  function setTemplateActive(ctx, p) {
    requireFields(p, ['qc_template_id']);
    return Db.tx(function (tx) {
      var t = tx.find('M_QC_TEMPLATE', p.qc_template_id);
      if (!t) throw new AppError('NOT_FOUND', 'Template tidak ditemukan.', 404);
      var on = toBool(p.is_active), after = tx.update('M_QC_TEMPLATE', t.qc_template_id, { is_active: on }).after;
      tx.insertMany('T_Activity_Log', auditDiff('M_QC_TEMPLATE', t.qc_template_id, t, after, ['is_active'], ctx.email, 'Status template diubah'));
      return after;
    });
  }

  /** Product's own template if active, else the newest effective active template of its category. */
  function pickTemplate(tx, product) {
    if (product.qc_template_id) {
      var own = tx.find('M_QC_TEMPLATE', product.qc_template_id);
      if (own && activeOnly(own)) return own;
    }
    var today = todayIso();
    var c = tx.list('M_QC_TEMPLATE').filter(function (t) { return t.category_id === product.category_id && activeOnly(t) && t.effective_date <= today; });
    c.sort(function (a, b) { return a.effective_date === b.effective_date ? (a.version < b.version ? 1 : -1) : (a.effective_date < b.effective_date ? 1 : -1); });
    if (!c.length) throw new AppError('QC_TEMPLATE_MISSING', 'Belum ada template QC aktif untuk kategori produk ini. Buat template di menu Quality Control.');
    return c[0];
  }

  // ---- queue and inspections ----
  function readyForQc(u, order) {
    return u.unit_status === 'REGISTERED' && !!u.serial_number && assemblyDone(u) && ORDER_OK.indexOf(order.order_status) >= 0;
  }

  function getQueue(ctx, p) {
    var orders = mapBy(Db.list('T_Order'), 'order_id'), items = mapBy(Db.list('T_Order_Item'), 'item_id');
    var rows = Db.list('T_Unit').filter(function (u) { return orders[u.order_id] && readyForQc(u, orders[u.order_id]) && (u.qc_status === 'PENDING' || u.qc_status === 'FAIL'); })
      .map(function (u) { var it = items[u.item_id] || {}; return Object.assign({}, u, { product_name: it.product_name_snapshot || '', model: it.model || '', reinspection: u.qc_status === 'FAIL' }); })
      .filter(function (u) { return (!p.order_id || u.order_id === p.order_id) && matchesQuery(u, p.q, ['unit_id', 'serial_number', 'order_id', 'product_name']); });
    rows = sortRows(rows, 'unit_id', 'asc', ['unit_id']);
    return paginate(rows, p.page, p.pageSize);
  }

  function createInspection(ctx, p) {
    requireFields(p, ['unit_id', 'inspector_pic_id']);
    var date = p.inspection_date || todayIso();
    if (!isIsoDate(date)) throw new AppError('VALIDATION_ERROR', 'Tanggal inspeksi harus berformat YYYY-MM-DD.');
    var method = clip(p.qc_method, 20);
    if (method) oneOf(method, ENUM.QC_METHOD, 'Metode QC');
    return Db.tx(function (tx) {
      var u = tx.find('T_Unit', p.unit_id);
      if (!u) throw new AppError('NOT_FOUND', 'Unit tidak ditemukan.', 404);
      if (u.unit_status === 'CANCELLED') throw new AppError('INVALID_STATE', 'Unit sudah dibatalkan.');
      if (!u.serial_number) throw new AppError('INVALID_STATE', 'Unit belum memiliki Serial Number. QC tidak dapat dimulai.');
      if (!assemblyDone(u)) throw new AppError('INVALID_STATE', 'Assembly unit belum selesai.');
      var order = tx.find('T_Order', u.order_id);
      if (ORDER_OK.indexOf(order.order_status) < 0) throw new AppError('INVALID_STATE', 'Order tidak dalam status yang dapat diinspeksi.');
      var pic = tx.find('M_PIC', p.inspector_pic_id);
      if (!pic || !activeOnly(pic)) throw new AppError('VALIDATION_ERROR', 'Inspektur tidak valid atau tidak aktif.');
      var history = tx.list('T_QC').filter(function (q) { return q.unit_id === u.unit_id; });
      if (history.some(function (q) { return q.qc_result === ''; })) throw new AppError('INVALID_STATE', 'Unit masih memiliki inspeksi yang belum diselesaikan.');
      var done = history.filter(function (q) { return q.qc_result !== ''; });
      var last = done.length ? done[done.length - 1] : null; // sheet rows are append-only, so the last row is the latest
      if (last && last.qc_result !== 'FAIL') throw new AppError('INVALID_STATE', 'Unit sudah lolos QC.');
      var prod = tx.find('M_Product', u.product_id), tpl = pickTemplate(tx, prod);
      var tItems = tx.list('M_QC_TEMPLATE_ITEM').filter(function (i) { return i.qc_template_id === tpl.qc_template_id && activeOnly(i); });
      var qcId = newId('QC');
      var qc = { qc_id: qcId, unit_id: u.unit_id, qc_template_id: tpl.qc_template_id, template_version: tpl.version, inspection_date: date, inspector_pic_id: pic.pic_id,
        qc_result: '', defect_summary: '', rework_required: false, reinspection_of: last ? last.qc_id : '', notes: clip(p.notes, 1000), conditional_approved_by: '', conditional_approval_note: '', created_at: nowIso(), qc_method: method };
      tx.insert('T_QC', qc);
      tx.insertMany('T_QC_Detail', sortRows(tItems, 'sort_order', 'asc', ['sort_order']).map(function (i) {
        return { qc_detail_id: qcId + '-' + i.item_code, qc_id: qcId, template_item_id: i.template_item_id, item_name_snapshot: i.item_name, result: '', measurement_value: '', notes: '', evidence_file_id: '' };
      }));
      tx.update('T_Unit', u.unit_id, { qc_status: 'SCHEDULED', updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('T_Unit', u.unit_id, last ? 'REINSPECTION_CREATED' : 'QC_CREATED', 'qc_status', u.qc_status, 'SCHEDULED', qcId + ' / template ' + tpl.template_name + ' v' + tpl.version, ctx.email));
      Orders.startIfConfirmedTx(tx, u.order_id, ctx.email);
      return qc;
    });
  }

  function submitResult(ctx, p) {
    requireFields(p, ['qc_id']);
    if (!Array.isArray(p.details)) throw new AppError('VALIDATION_ERROR', 'Hasil checklist wajib dikirim.');
    return Db.tx(function (tx) {
      var qc = tx.find('T_QC', p.qc_id);
      if (!qc) throw new AppError('NOT_FOUND', 'Inspeksi tidak ditemukan.', 404);
      if (qc.qc_result !== '') throw new AppError('INVALID_STATE', 'Inspeksi sudah diselesaikan dan tidak dapat diubah. Gunakan reinspeksi.');
      var u = tx.find('T_Unit', qc.unit_id);
      if (u.unit_status === 'CANCELLED' || !u.serial_number) throw new AppError('INVALID_STATE', 'Unit tidak valid untuk QC.');
      var rows = tx.list('T_QC_Detail').filter(function (d) { return d.qc_id === qc.qc_id; });
      var tItems = mapBy(tx.list('M_QC_TEMPLATE_ITEM'), 'template_item_id');
      var known = {};
      rows.forEach(function (d) { known[d.template_item_id] = d; });
      p.details.forEach(function (d) { if (!known[d.template_item_id]) throw new AppError('VALIDATION_ERROR', 'Item checklist tidak dikenal: ' + d.template_item_id); });
      var ev = evaluateQc(rows.map(function (d) { return { template_item_id: d.template_item_id, is_mandatory: (tItems[d.template_item_id] || {}).is_mandatory }; }), p.details, p.result);
      var defect = clip(p.defect_summary, 1000), approver = clip(p.approved_by, 150), approvalNote = clip(p.approval_note, 500);
      if (ev.result !== 'PASS' && !defect) throw new AppError('VALIDATION_ERROR', 'Ringkasan defect atau tindakan perbaikan wajib diisi.');
      if (ev.result === 'CONDITIONAL' && (!approver || !approvalNote)) throw new AppError('VALIDATION_ERROR', 'CONDITIONAL wajib memiliki persetujuan teknis (nama penyetuju dan catatan).');
      p.details.forEach(function (d) {
        tx.update('T_QC_Detail', known[d.template_item_id].qc_detail_id, { result: d.result || '', measurement_value: clip(d.measurement_value, 100), notes: clip(d.notes, 500), evidence_file_id: clip(d.evidence_file_id, 100) });
      });
      var after = tx.update('T_QC', qc.qc_id, { qc_result: ev.result, defect_summary: defect, rework_required: ev.result === 'FAIL', notes: p.notes !== undefined ? clip(p.notes, 1000) : qc.notes,
        conditional_approved_by: ev.result === 'CONDITIONAL' ? approver : '', conditional_approval_note: ev.result === 'CONDITIONAL' ? approvalNote : '' }).after;
      var open = ev.result !== 'FAIL';
      tx.update('T_Unit', u.unit_id, { qc_status: ev.result, delivery_status: open ? 'READY' : 'NOT_READY', updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('T_Unit', u.unit_id, 'QC_RESULT', 'qc_status', u.qc_status, ev.result, qc.qc_id + (defect ? ' / ' + defect : ''), ctx.email));
      return after;
    });
  }

  function list(ctx, p) {
    var units = mapBy(Db.list('T_Unit'), 'unit_id'), items = mapBy(Db.list('T_Order_Item'), 'item_id'), pics = mapBy(Db.list('M_PIC'), 'pic_id');
    var rows = Db.list('T_QC').map(function (q) {
      var u = units[q.unit_id] || {}, it = items[u.item_id] || {};
      return Object.assign({}, q, { serial_number: u.serial_number || '', order_id: u.order_id || '', product_name: it.product_name_snapshot || '', inspector_name: (pics[q.inspector_pic_id] || {}).pic_name || '', open: q.qc_result === '' });
    }).filter(function (q) {
      return (!p.unit_id || q.unit_id === p.unit_id) && (!p.order_id || q.order_id === p.order_id) && (!p.result || q.qc_result === p.result) && (!p.open || q.open) &&
        (!p.date || q.inspection_date === p.date) && matchesQuery(q, p.q, ['qc_id', 'unit_id', 'serial_number', 'order_id', 'product_name']);
    });
    rows = sortRows(rows, p.sort || 'inspection_date', p.dir || 'desc', ['inspection_date', 'qc_result', 'unit_id']);
    return paginate(rows, p.page, p.pageSize);
  }

  function getDetail(ctx, p) {
    requireFields(p, ['qc_id']);
    var q = Db.find('T_QC', p.qc_id);
    if (!q) throw new AppError('NOT_FOUND', 'Inspeksi tidak ditemukan.', 404);
    var tItems = mapBy(Db.list('M_QC_TEMPLATE_ITEM'), 'template_item_id');
    var details = Db.list('T_QC_Detail').filter(function (d) { return d.qc_id === q.qc_id; }).map(function (d) {
      var ti = tItems[d.template_item_id] || {};
      return Object.assign({}, d, { inspection_method: ti.inspection_method || '', is_mandatory: toBool(ti.is_mandatory), sort_order: Number(ti.sort_order) || 0 });
    });
    return { qc: q, unit: Db.find('T_Unit', q.unit_id), details: sortRows(details, 'sort_order', 'asc', ['sort_order']) };
  }

  function getHistory(ctx, p) {
    requireFields(p, ['unit_id']);
    return { history: sortRows(Db.list('T_QC').filter(function (q) { return q.unit_id === p.unit_id; }), 'created_at', 'desc', ['created_at']) };
  }

  return { listTemplates: listTemplates, getTemplate: getTemplate, createTemplate: createTemplate, setTemplateActive: setTemplateActive, getQueue: getQueue,
    createInspection: createInspection, submitResult: submitResult, list: list, getDetail: getDetail, getHistory: getHistory };
})();
