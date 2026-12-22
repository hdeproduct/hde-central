/** Bulk operations and the PO tracking view (replaces the manual PO/QC spreadsheet). Each unit-level step reuses the single-unit module. */
var Batch = (function () {
  var MAX_QC = 25;

  function assignSerials(ctx, p) {
    requireFields(p, ['item_id']);
    if (!Array.isArray(p.serials) || !p.serials.length) throw new AppError('VALIDATION_ERROR', 'Daftar Serial Number kosong.');
    var sns = p.serials.map(normalizeSerial);
    var seen = {};
    sns.forEach(function (s) { if (seen[s]) throw new AppError('DUPLICATE', 'Serial Number ganda dalam daftar: ' + s + '.'); seen[s] = true; });
    return Db.tx(function (tx) {
      var item = tx.find('T_Order_Item', p.item_id);
      if (!item) throw new AppError('NOT_FOUND', 'Item order tidak ditemukan.', 404);
      var units = tx.list('T_Unit').filter(function (u) { return u.item_id === item.item_id && u.unit_status !== 'CANCELLED'; });
      var free = units.filter(function (u) { return !u.serial_number; }).sort(function (a, b) { return Number(a.unit_sequence) - Number(b.unit_sequence); });
      if (sns.length > free.length) throw new AppError('VALIDATION_ERROR', 'Serial Number (' + sns.length + ') melebihi unit yang belum ber-SN (' + free.length + ').');
      var taken = {};
      tx.list('T_Unit').forEach(function (u) { if (u.serial_number) taken[String(u.serial_number).toUpperCase()] = u.unit_id; });
      sns.forEach(function (s) { if (taken[s]) throw new AppError('DUPLICATE', 'Serial Number ' + s + ' sudah dipakai unit ' + taken[s] + '.'); });
      sns.forEach(function (s, i) {
        var u = free[i];
        tx.update('T_Unit', u.unit_id, { serial_number: s, unit_status: u.unit_status === 'PENDING_SERIAL' ? 'REGISTERED' : u.unit_status, updated_at: nowIso() });
        tx.insert('T_Activity_Log', auditEntry('T_Unit', u.unit_id, 'SET_SERIAL', 'serial_number', '', s, 'Serial Number diisi massal', ctx.email));
      });
      return { assigned: sns.length, remaining: free.length - sns.length };
    });
  }

  /** Marks every unit of an item as assembled (assign + complete) so it is ready for QC; sets vendor stage when asked. */
  function readyForQc(ctx, p) {
    requireFields(p, ['item_id', 'pic_id']);
    var date = p.date || todayIso();
    if (!isIsoDate(date)) throw new AppError('VALIDATION_ERROR', 'Tanggal harus berformat YYYY-MM-DD.');
    var item = Db.find('T_Order_Item', p.item_id);
    if (!item) throw new AppError('NOT_FOUND', 'Item order tidak ditemukan.', 404);
    var units = Db.list('T_Unit').filter(function (u) { return u.item_id === item.item_id && u.unit_status !== 'CANCELLED'; });
    if (!units.length) throw new AppError('INVALID_STATE', 'Item belum memiliki unit. Buat unit dulu.');
    var todo = units.filter(function (u) { return u.assembly_status === 'NOT_STARTED'; }).map(function (u) { return u.unit_id; });
    if (todo.length) Assembly.assign(ctx, { unit_ids: todo, pic_id: p.pic_id, target_date: date, start_date: date, vendor_id: item.vendor_id }); // VENDOR assembly needs the item's vendor
    var asm = Db.list('T_Assembly').filter(function (a) { return todo.indexOf(a.unit_id) >= 0 && ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD'].indexOf(a.status) >= 0; });
    asm.forEach(function (a) { Assembly.complete(ctx, { assembly_id: a.assembly_id, completion_date: date, description: 'Siap QC (massal)' }); });
    Orders.updateItem(ctx, { item_id: item.item_id, vendor_stage: 'READY_FOR_QC' });
    return { completed: asm.length, units: units.length };
  }

  /** Marks several units as passing QC with every checklist item PASS. Reports per unit; one failure does not stop the rest. */
  function qcPass(ctx, p) {
    requireFields(p, ['inspector_pic_id']);
    if (!Array.isArray(p.unit_ids) || !p.unit_ids.length) throw new AppError('VALIDATION_ERROR', 'Pilih minimal satu unit.');
    if (p.unit_ids.length > MAX_QC) throw new AppError('VALIDATION_ERROR', 'Maksimal ' + MAX_QC + ' unit per proses.');
    var passed = [], failed = [];
    p.unit_ids.forEach(function (uid) {
      try {
        var q = Qc.createInspection(ctx, { unit_id: uid, inspector_pic_id: p.inspector_pic_id, inspection_date: p.inspection_date, qc_method: p.qc_method });
        var details = Db.list('T_QC_Detail').filter(function (d) { return d.qc_id === q.qc_id; }).map(function (d) { return { template_item_id: d.template_item_id, result: 'PASS' }; });
        Qc.submitResult(ctx, { qc_id: q.qc_id, details: details });
        passed.push(uid);
      } catch (e) { failed.push({ unit_id: uid, message: e && e.message ? e.message : String(e) }); }
    });
    return { passed: passed, failed: failed };
  }

  /** One row per order item: the PO / vendor / QC / delivery picture the team used to keep in a spreadsheet. */
  function listTracking(ctx, p) {
    p = p || {};
    var orders = mapBy(Db.list('T_Order'), 'order_id'), cust = mapBy(Db.list('M_Customer'), 'customer_id'),
      vend = mapBy(Db.list('M_Vendor'), 'vendor_id'), pics = mapBy(Db.list('M_PIC'), 'pic_id');
    var units = {}, qcs = {}, dli = {}, dlv = mapBy(Db.list('T_Delivery'), 'delivery_id'), war = {};
    Db.list('T_Unit').forEach(function (u) { (units[u.item_id] = units[u.item_id] || []).push(u); });
    var unitItem = {};
    Db.list('T_Unit').forEach(function (u) { unitItem[u.unit_id] = u.item_id; });
    Db.list('T_QC').forEach(function (q) { var i = unitItem[q.unit_id]; if (i && q.qc_result) (qcs[i] = qcs[i] || []).push(q); });
    Db.list('T_Delivery_Item').forEach(function (d) { var i = unitItem[d.unit_id]; if (i) (dli[i] = dli[i] || []).push(d); });
    Db.list('T_Warranty').forEach(function (w) { var i = unitItem[w.unit_id]; if (i && w.warranty_end) war[i] = !war[i] || w.warranty_end > war[i] ? w.warranty_end : war[i]; });
    var today = todayIso();
    var rows = Db.list('T_Order_Item').filter(function (it) { return it.item_status !== 'CANCELLED' && orders[it.order_id]; }).map(function (it) {
      var o = orders[it.order_id], us = units[it.item_id] || [], q = qcs[it.item_id] || [], d = dli[it.item_id] || [];
      q.sort(function (a, b) { return a.inspection_date < b.inspection_date ? 1 : -1; });
      var lastQc = q[0] || {}, pass = us.filter(function (u) { return u.qc_status === 'PASS' || u.qc_status === 'CONDITIONAL'; }).length;
      var sns = us.map(function (u) { return u.serial_number; }).filter(Boolean).sort();
      var dels = {}; d.forEach(function (x) { dels[x.delivery_id] = true; });
      var last = Object.keys(dels).map(function (id) { return dlv[id]; }).filter(Boolean).sort(function (a, b) { return String(a.created_at) < String(b.created_at) ? 1 : -1; })[0] || {};
      var shipped = d.length, received = d.filter(function (x) { return x.received_status === 'RECEIVED'; }).length;
      var ready = us.filter(function (u) { return u.delivery_status === 'READY'; }).length;
      var done = it.vendor_stage === 'COMPLETED' || (us.length > 0 && received === us.length);
      return { item_id: it.item_id, order_id: it.order_id, po_number: o.po_number, order_date: o.order_date, project_name: o.project_name, segment: o.segment,
        contract_date: o.contract_date, order_status: o.order_status, priority: o.priority, sales_name: o.sales_name, customer_name: (cust[o.customer_id] || {}).customer_name || '',
        target_delivery: o.target_delivery, product_name: it.product_name_snapshot, model: it.model, category_id: it.category_id, quantity: Number(it.quantity),
        vendor_name: (vend[it.vendor_id] || {}).vendor_name || '', vendor_pic: it.vendor_pic, vendor_payment_status: it.vendor_payment_status, vendor_stage: it.vendor_stage,
        notes: it.notes, target_ready_qc: it.target_assembly,
        units_total: us.length, sn_filled: sns.length, sn_first: sns[0] || '', sn_last: sns[sns.length - 1] || '',
        qc_done: q.length, qc_pass: pass, qc_date: lastQc.inspection_date || '', qc_method: lastQc.qc_method || '', qc_inspector: (pics[lastQc.inspector_pic_id] || {}).pic_name || '',
        ready_to_ship: ready, shipped: shipped, received: received, delivery_status: last.delivery_status || '', ship_date: last.actual_ship_date || '', estimated_arrival: last.estimated_arrival || '',
        received_date: last.received_date || '', courier: last.courier || '', tracking_number: last.tracking_number || '', sender_name: last.sender_name || '', receiver_name: last.receiver_name || '',
        warranty_end: war[it.item_id] || '', updated_at: it.updated_at,
        late_ready_qc: !!(it.target_assembly && it.target_assembly < today && ['READY_FOR_QC', 'COMPLETED'].indexOf(it.vendor_stage) < 0 && !pass && !qcs[it.item_id]),
        late_ship: !!(o.target_delivery && o.target_delivery < today && !done && ['COMPLETED', 'CANCELLED'].indexOf(o.order_status) < 0),
        can_ship: ready > 0 };
    }).filter(function (r) {
      return (!p.segment || r.segment === p.segment) && (!p.vendor_stage || r.vendor_stage === p.vendor_stage) && (!p.vendor_payment_status || r.vendor_payment_status === p.vendor_payment_status) &&
        (!p.order_status || r.order_status === p.order_status) && (!p.siap_kirim || r.ready_to_ship > 0) && (!p.terlambat || r.late_ready_qc || r.late_ship) &&
        matchesQuery(r, p.q, ['po_number', 'project_name', 'customer_name', 'product_name', 'model', 'vendor_name', 'vendor_pic', 'sales_name', 'sn_first', 'sn_last', 'tracking_number', 'order_id']);
    });
    rows = sortRows(rows, p.sort || 'order_date', p.dir || 'desc', ['order_date', 'po_number', 'target_delivery', 'updated_at', 'customer_name']);
    return paginate(rows, p.page, p.pageSize);
  }

  return { assignSerials: assignSerials, readyForQc: readyForQc, qcPass: qcPass, listTracking: listTracking };
})();
