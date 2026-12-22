var Units = (function () {
  function itemById() {
    var m = {};
    Db.list('T_Order_Item').forEach(function (i) { m[i.item_id] = i; });
    return m;
  }

  /** Creates the missing units for every active item of an order. Idempotent. Call inside Db.tx. */
  function generateTx(tx, order, actor) {
    var items = tx.list('T_Order_Item').filter(function (i) { return i.order_id === order.order_id && i.item_status !== 'CANCELLED'; });
    var units = tx.list('T_Unit').filter(function (u) { return u.order_id === order.order_id; });
    var year = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
    var created = [], audit = [];
    items.forEach(function (it) {
      var have = units.filter(function (u) { return u.item_id === it.item_id; }).length;
      var qty = Number(it.quantity);
      for (var seq = have + 1; seq <= qty; seq++) {
        var n = nextCounter(tx, 'UNIT-' + year);
        var unitId = 'HDE-UNIT-' + year + '-' + pad(n, 6);
        created.push({
          unit_id: unitId, item_id: it.item_id, order_id: order.order_id, serial_number: '', product_id: it.product_id, unit_sequence: seq,
          unit_status: 'PENDING_SERIAL', assembly_status: it.assembly_type === 'NONE' ? 'NOT_REQUIRED' : 'NOT_STARTED',
          qc_status: 'PENDING', delivery_status: 'NOT_READY', warranty_start: '', warranty_end: '', created_at: nowIso(), updated_at: nowIso()
        });
        audit.push(auditEntry('T_Unit', unitId, 'CREATE', '', '', '', 'Unit dibuat dari ' + it.item_id + ' #' + seq, actor));
      }
    });
    tx.insertMany('T_Unit', created);
    tx.insertMany('T_Activity_Log', audit);
    return created.length;
  }

  function generate(ctx, p) {
    requireFields(p, ['order_id']);
    return Db.tx(function (tx) {
      var order = tx.find('T_Order', p.order_id);
      if (!order) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
      if (['CONFIRMED', 'IN_PROGRESS'].indexOf(order.order_status) < 0) throw new AppError('INVALID_STATE', 'Unit hanya dibuat untuk order berstatus CONFIRMED atau IN_PROGRESS.');
      return { created: generateTx(tx, order, ctx.email) };
    });
  }

  function list(ctx, p) {
    var items = itemById(), orders = {};
    Db.list('T_Order').forEach(function (o) { orders[o.order_id] = o; });
    var rows = Db.list('T_Unit').filter(function (u) {
      return (!p.order_id || u.order_id === p.order_id) && (!p.item_id || u.item_id === p.item_id) &&
        (!p.unit_status || u.unit_status === p.unit_status) && (!p.assembly_status || u.assembly_status === p.assembly_status) && (!p.qc_status || u.qc_status === p.qc_status) && (!p.delivery_status || u.delivery_status === p.delivery_status);
    }).map(function (u) {
      var it = items[u.item_id] || {};
      return Object.assign({}, u, { product_name: it.product_name_snapshot || '', model: it.model || '' });
    }).filter(function (u) { return matchesQuery(u, p.q, ['unit_id', 'serial_number', 'order_id', 'product_name', 'model']); });
    rows = sortRows(rows, p.sort || 'unit_id', p.dir || 'desc', ['unit_id', 'order_id', 'serial_number', 'unit_status', 'created_at']);
    return paginate(rows, p.page, p.pageSize);
  }

  function updateSerial(ctx, p) {
    requireFields(p, ['unit_id', 'serial_number']);
    var sn = normalizeSerial(p.serial_number);
    return Db.tx(function (tx) {
      var u = tx.find('T_Unit', p.unit_id);
      if (!u) throw new AppError('NOT_FOUND', 'Unit tidak ditemukan.', 404);
      if (u.unit_status === 'CANCELLED') throw new AppError('INVALID_STATE', 'Unit sudah dibatalkan.');
      if (u.serial_number && String(u.serial_number) === sn) return u;
      var dup = tx.list('T_Unit').filter(function (x) { return x.unit_id !== u.unit_id && String(x.serial_number).toUpperCase() === sn; })[0];
      if (dup) throw new AppError('DUPLICATE', 'Serial Number sudah dipakai unit ' + dup.unit_id + '.');
      var reason = clip(p.reason, 300);
      if (u.serial_number && !reason) throw new AppError('VALIDATION_ERROR', 'Alasan perubahan Serial Number wajib diisi.');
      var after = tx.update('T_Unit', u.unit_id, { serial_number: sn, unit_status: u.unit_status === 'PENDING_SERIAL' ? 'REGISTERED' : u.unit_status, updated_at: nowIso() }).after;
      tx.insert('T_Activity_Log', auditEntry('T_Unit', u.unit_id, u.serial_number ? 'CHANGE_SERIAL' : 'SET_SERIAL', 'serial_number', u.serial_number, sn, reason || 'Serial Number diisi', ctx.email));
      return after;
    });
  }

  function getHistory(ctx, p) {
    requireFields(p, ['unit_id']);
    var u = Db.find('T_Unit', p.unit_id);
    if (!u) throw new AppError('NOT_FOUND', 'Unit tidak ditemukan.', 404);
    var log = Db.list('T_Activity_Log').filter(function (a) { return a.reference_type === 'T_Unit' && a.reference_id === p.unit_id; });
    return { unit: u, history: sortRows(log, 'timestamp', 'desc', ['timestamp']) };
  }

  /** Everything known about one unit, for the unit detail page and its timeline. */
  function getDetail(ctx, p) {
    requireFields(p, ['unit_id']);
    var u = Db.find('T_Unit', p.unit_id);
    if (!u) throw new AppError('NOT_FOUND', 'Unit tidak ditemukan.', 404);
    var id = u.unit_id, pics = mapBy(Db.list('M_PIC'), 'pic_id');
    var qcs = Db.list('T_QC').filter(function (q) { return q.unit_id === id; });
    var dlvIds = {}, dlvItems = Db.list('T_Delivery_Item').filter(function (i) { return i.unit_id === id; });
    dlvItems.forEach(function (i) { dlvIds[i.delivery_id] = i.received_status; });
    var deliveries = Db.list('T_Delivery').filter(function (d) { return dlvIds[d.delivery_id]; }).map(function (d) { return Object.assign({}, d, { unit_received_status: dlvIds[d.delivery_id] }); });
    var asm = Db.list('T_Assembly').filter(function (a) { return a.unit_id === id; });
    var cases = Db.list('T_AfterSales').filter(function (c) { return c.unit_id === id || c.replacement_unit_id === id; });
    var refs = {}; refs[id] = true;
    [asm, qcs, deliveries, cases].forEach(function (rows, i) { rows.forEach(function (r) { refs[r[['assembly_id', 'qc_id', 'delivery_id', 'case_id'][i]]] = true; }); });
    var warranties = Db.list('T_Warranty').filter(function (w) { return w.unit_id === id; });
    warranties.forEach(function (w) { refs[w.warranty_id] = true; });
    var activity = Db.list('T_Activity_Log').filter(function (a) { return refs[a.reference_id]; }).reverse();
    var item = Db.find('T_Order_Item', u.item_id), order = Db.find('T_Order', u.order_id);
    return { unit: u, item: item, order: order, customer: Db.find('M_Customer', order.customer_id),
      assembly: asm.map(function (a) { return Object.assign({}, a, { pic_name: (pics[a.pic_id] || {}).pic_name || '' }); }), qc: qcs, deliveries: deliveries, cases: cases, warranties: warranties,
      activity: sortRows(activity, 'timestamp', 'desc', ['timestamp']) };
  }

  return { getDetail: getDetail, generateTx: generateTx, generate: generate, list: list, updateSerial: updateSerial, getHistory: getHistory };
})();
