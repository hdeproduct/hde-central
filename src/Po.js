/**
 * The PO workspace: one call to create a ready-to-work PO, one to read everything about it, and the Mabel transit / stock hand-over.
 * Unit-level steps (SN, QC, delivery) still run through their own modules; this file only combines and counts.
 */
var Po = (function () {
  var IN_DELIVERY = ['ASSIGNED', 'SHIPPED', 'IN_TRANSIT'];
  var MAX_STOCK_UNITS = 100;

  function live(u) { return u.unit_status !== 'CANCELLED'; }
  function atMabel(u) { return u.location === 'MABEL' && u.delivery_status === 'READY' && u.unit_status !== 'CANCELLED' && u.unit_status !== 'STOCKED'; }

  /** A line that already has a vendor has been ordered from them: start at the first stage unless one was chosen. */
  function withFirstStage(it) { return it && it.vendor_id && !it.vendor_stage ? Object.assign({}, it, { vendor_stage: 'WAITING_CONFIRMATION' }) : it; }

  /** Validates and saves the PO, then validates and confirms it so its units exist, all in one transaction. */
  function create(ctx, p) {
    requireFields(p, ['po_number', 'customer_id']);
    var src = Object.assign({}, p, { order_date: p.order_date || todayIso() });
    src.items = (p.items || []).map(withFirstStage);
    return Db.tx(function (tx) {
      var r = Orders.createTx(tx, ctx, src);
      ['VALIDATED', 'CONFIRMED'].forEach(function (s) { Orders.setStatusTx(tx, ctx, { order_id: r.order.order_id, status: s }); });
      return { order_id: r.order.order_id };
    });
  }

  /** Adds a line to a PO that is already confirmed; its units are created right away. */
  function addItem(ctx, p) {
    requireFields(p, ['order_id']);
    return Db.tx(function (tx) {
      var o = tx.find('T_Order', p.order_id);
      if (!o) throw new AppError('NOT_FOUND', 'PO tidak ditemukan.', 404);
      if (['RECEIVED', 'VALIDATED', 'CONFIRMED', 'IN_PROGRESS'].indexOf(o.order_status) < 0) throw new AppError('INVALID_STATE', 'Barang tidak dapat ditambah pada PO berstatus ' + o.order_status + '.');
      var seq = tx.list('T_Order_Item').filter(function (i) { return i.order_id === o.order_id; }).length + 1;
      var item = Orders.cleanItem(tx, withFirstStage(p), o.order_id, seq, nowIso());
      tx.insert('T_Order_Item', item);
      tx.insert('T_Activity_Log', auditEntry('T_Order', o.order_id, 'ADD_ITEM', '', '', item.item_id, 'Barang ditambah: ' + item.product_name_snapshot + ' x' + item.quantity, ctx.email));
      if (o.order_status === 'CONFIRMED' || o.order_status === 'IN_PROGRESS') Units.generateTx(tx, o, ctx.email);
      return item;
    });
  }

  function counters(us) {
    var c = { units_total: 0, sn_filled: 0, assembled: 0, qc_pass: 0, ready_to_ship: 0, in_delivery: 0, delivered: 0, at_mabel: 0, stocked: 0 };
    us.forEach(function (u) {
      if (!live(u)) return;
      c.units_total++;
      if (u.serial_number) c.sn_filled++;
      if (assemblyDone(u)) c.assembled++;
      if (u.qc_status === 'PASS' || u.qc_status === 'CONDITIONAL') c.qc_pass++;
      if (deliveryGateOpen(u) && u.location !== 'MABEL' && u.unit_status !== 'STOCKED') c.ready_to_ship++;
      if (IN_DELIVERY.indexOf(u.delivery_status) >= 0) c.in_delivery++;
      if (u.delivery_status === 'DELIVERED') c.delivered++;
      if (atMabel(u)) c.at_mabel++;
      if (u.unit_status === 'STOCKED') c.stocked++;
    });
    return c;
  }

  function groupBy(rows, key) {
    var m = {};
    rows.forEach(function (r) { (m[r[key]] = m[r[key]] || []).push(r); });
    return m;
  }

  function list(ctx, p) {
    p = p || {};
    var cust = mapBy(Db.list('M_Customer'), 'customer_id'), items = groupBy(Db.list('T_Order_Item').filter(function (i) { return i.item_status !== 'CANCELLED'; }), 'order_id'), units = groupBy(Db.list('T_Unit'), 'order_id');
    var today = todayIso();
    var rows = Db.list('T_Order').filter(function (o) {
      return (!p.status || o.order_status === p.status) && (!p.segment || o.segment === p.segment) && (!p.open || ['COMPLETED', 'CANCELLED'].indexOf(o.order_status) < 0);
    }).map(function (o) {
      var its = items[o.order_id] || [], c = counters(units[o.order_id] || []);
      var done = ['COMPLETED', 'CANCELLED'].indexOf(o.order_status) >= 0;
      var qtyCust = its.reduce(function (s, i) { return s + (Number(i.qty_customer) || Number(i.quantity) || 0); }, 0);
      return Object.assign({ order_id: o.order_id, po_number: o.po_number, order_date: o.order_date, customer_name: (cust[o.customer_id] || {}).customer_name || '', segment: o.segment, project_name: o.project_name,
        order_status: o.order_status, target_delivery: o.target_delivery, pi_number: o.pi_number, items: its.length, qty_customer: qtyCust, updated_at: o.updated_at,
        late_ship: !!(o.target_delivery && o.target_delivery < today && !done) }, c);
    }).filter(function (r) { return matchesQuery(r, p.q, ['po_number', 'order_id', 'customer_name', 'project_name', 'pi_number']); });
    return paginate(sortRows(rows, p.sort || 'order_date', p.dir || 'desc', ['order_date', 'po_number', 'customer_name', 'target_delivery', 'order_status']), p.page, p.pageSize);
  }

  function get(ctx, p) {
    requireFields(p, ['order_id']);
    var o = Db.find('T_Order', p.order_id);
    if (!o) throw new AppError('NOT_FOUND', 'PO tidak ditemukan.', 404);
    var vend = mapBy(Db.list('M_Vendor'), 'vendor_id');
    var units = Db.list('T_Unit').filter(function (u) { return u.order_id === o.order_id; });
    var byItem = groupBy(units, 'item_id');
    var items = Db.list('T_Order_Item').filter(function (i) { return i.order_id === o.order_id; }).map(function (i) {
      var q = Number(i.quantity), qc = Number(i.qty_customer) || q;
      return Object.assign({}, i, counters(byItem[i.item_id] || []), { vendor_name: (vend[i.vendor_id] || {}).vendor_name || '', qty_vendor: q, qty_customer: qc, surplus: q - qc });
    });
    var unitById = mapBy(units, 'unit_id'), dli = groupBy(Db.list('T_Delivery_Item').filter(function (d) { return d.received_status !== 'REMOVED' && unitById[d.unit_id]; }), 'delivery_id');
    var deliveries = Db.list('T_Delivery').filter(function (d) { return d.order_id === o.order_id; }).map(function (d) {
      var rows = dli[d.delivery_id] || [];
      return Object.assign({}, d, { route: d.route || 'DIRECT', unit_count: rows.length, serials: rows.map(function (r) { return unitById[r.unit_id].serial_number; }).filter(Boolean).sort() });
    });
    var activity = Db.list('T_Activity_Log').filter(function (a) { return a.reference_id === o.order_id; });
    return { order: o, customer: Db.find('M_Customer', o.customer_id), items: items, deliveries: sortRows(deliveries, 'created_at', 'asc', ['created_at']),
      at_mabel: units.filter(atMabel).length, activity: sortRows(activity, 'timestamp', 'desc', ['timestamp']).slice(0, 50) };
  }

  /** Units that arrived at Mabel in transit and are waiting for the next step (ship on to the end user, or become stock). */
  function listAtMabel(ctx, p) {
    p = p || {};
    var orders = mapBy(Db.list('T_Order'), 'order_id'), cust = mapBy(Db.list('M_Customer'), 'customer_id'), items = mapBy(Db.list('T_Order_Item'), 'item_id'), since = {};
    var dl = mapBy(Db.list('T_Delivery'), 'delivery_id');
    Db.list('T_Delivery_Item').forEach(function (d) {
      var x = dl[d.delivery_id];
      if (x && x.route === 'TO_MABEL' && d.received_status === 'RECEIVED') since[d.unit_id] = x.received_date;
    });
    var rows = Db.list('T_Unit').filter(atMabel).filter(function (u) { return !p.order_id || u.order_id === p.order_id; }).map(function (u) {
      var o = orders[u.order_id] || {}, it = items[u.item_id] || {};
      return { unit_id: u.unit_id, serial_number: u.serial_number, order_id: u.order_id, po_number: o.po_number, customer_name: (cust[o.customer_id] || {}).customer_name || '',
        product_id: u.product_id, product_name: it.product_name_snapshot || '', received_date: since[u.unit_id] || '' };
    }).filter(function (r) { return matchesQuery(r, p.q, ['serial_number', 'po_number', 'customer_name', 'product_name']); });
    return paginate(sortRows(rows, p.sort || 'received_date', p.dir || 'asc', ['received_date', 'po_number', 'serial_number']), p.page, p.pageSize);
  }

  /** Surplus units waiting at Mabel become office stock (per serial number). The unit leaves the PO. */
  function toStock(ctx, p) {
    requireFields(p, ['pool']);
    oneOf(p.pool, ENUM.STOCK_POOL, 'Kelompok stok');
    if (!Array.isArray(p.unit_ids) || !p.unit_ids.length) throw new AppError('VALIDATION_ERROR', 'Pilih minimal satu unit.');
    if (p.unit_ids.length > MAX_STOCK_UNITS) throw new AppError('VALIDATION_ERROR', 'Maksimal ' + MAX_STOCK_UNITS + ' unit per proses.');
    var date = Stock.pickDate(p);
    return Db.tx(function (tx) {
      var seen = {}, rows = p.unit_ids.map(function (id) {
        if (seen[id]) throw new AppError('VALIDATION_ERROR', 'Unit dipilih dua kali: ' + id);
        seen[id] = true;
        var u = tx.find('T_Unit', id);
        if (!u) throw new AppError('NOT_FOUND', 'Unit tidak ditemukan: ' + id, 404);
        if (!atMabel(u)) throw new AppError('INVALID_STATE', 'Unit ' + (u.serial_number || id) + ' tidak sedang menunggu di Mabel.');
        if (!deliveryGateOpen(u)) throw new AppError('INVALID_STATE', 'Unit ' + (u.serial_number || id) + ' belum lolos QC.');
        if (!u.serial_number) throw new AppError('INVALID_STATE', 'Unit ' + id + ' belum memiliki Serial Number.');
        return u;
      });
      var groups = {};
      rows.forEach(function (u) { (groups[u.product_id + '|' + u.order_id] = groups[u.product_id + '|' + u.order_id] || []).push(u); });
      var now = nowIso();
      Object.keys(groups).forEach(function (k) {
        var g = groups[k], o = tx.find('T_Order', g[0].order_id) || {};
        Stock.receiveTx(tx, ctx, { product_id: g[0].product_id, pool: p.pool, note: p.note || ('Dari PO ' + (o.po_number || g[0].order_id)) }, g.map(function (u) { return normalizeSerial(u.serial_number); }), date);
      });
      rows.forEach(function (u) { tx.update('T_Unit', u.unit_id, { unit_status: 'STOCKED', delivery_status: 'STOCKED', location: '', updated_at: now }); });
      tx.insertMany('T_Activity_Log', rows.map(function (u) { return auditEntry('T_Unit', u.unit_id, 'MOVED_TO_STOCK', 'unit_status', u.unit_status, 'STOCKED', 'Masuk stok kantor (' + p.pool + ')', ctx.email); }));
      return { stocked: rows.length };
    });
  }

  return { create: create, addItem: addItem, list: list, get: get, listAtMabel: listAtMabel, toStock: toStock };
})();
