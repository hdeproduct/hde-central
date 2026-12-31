var Delivery = (function () {
  var ORDER_OK = ['CONFIRMED', 'IN_PROGRESS'];
  var EDITABLE = ['PREPARATION', 'READY'];

  function activeItems(tx, deliveryId) {
    return tx.list('T_Delivery_Item').filter(function (i) { return i.delivery_id === deliveryId && i.received_status === 'PENDING'; });
  }

  function setUnits(tx, items, patch) {
    items.forEach(function (i) { tx.update('T_Unit', i.unit_id, Object.assign({ updated_at: nowIso() }, patch)); });
  }

  /** Validates that every unit belongs to the order and passed the delivery gate. Returns the unit rows. */
  function gateUnits(tx, orderId, unitIds, route) {
    if (!Array.isArray(unitIds) || !unitIds.length) throw new AppError('VALIDATION_ERROR', 'Pilih minimal satu unit.');
    if (unitIds.length > 200) throw new AppError('VALIDATION_ERROR', 'Maksimal 200 unit per pengiriman.');
    var seen = {};
    return unitIds.map(function (id) {
      if (seen[id]) throw new AppError('VALIDATION_ERROR', 'Unit dipilih dua kali: ' + id);
      seen[id] = true;
      var u = tx.find('T_Unit', id);
      if (!u || u.order_id !== orderId || u.unit_status === 'CANCELLED' || u.unit_status === 'STOCKED') throw new AppError('VALIDATION_ERROR', 'Unit tidak valid untuk order ini: ' + id);
      var atMabel = u.location === 'MABEL';
      if (route === 'FROM_MABEL' && !atMabel) throw new AppError('INVALID_STATE', 'Unit ' + id + ' belum ada di Mabel.');
      if (route !== 'FROM_MABEL' && atMabel) throw new AppError('INVALID_STATE', 'Unit ' + id + ' sedang ada di Mabel. Kirim dengan rute Dari Mabel ke end user.');
      if (!deliveryGateOpen(u)) {
        throw new AppError('INVALID_STATE', 'Unit ' + id + ' belum boleh dikirim' + (u.delivery_status === 'READY' ? '.' : (u.qc_status === 'PASS' || u.qc_status === 'CONDITIONAL' ? ' (sudah masuk pengiriman).' : ' (belum lolos QC).')));
      }
      return u;
    });
  }

  function dateOrEmpty(v, label) { v = clip(v, 10); if (v && !isIsoDate(v)) throw new AppError('VALIDATION_ERROR', label + ' harus berformat YYYY-MM-DD.'); return v; }

  function create(ctx, p) {
    requireFields(p, ['order_id', 'scheduled_date']);
    if (!isIsoDate(p.scheduled_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal jadwal harus berformat YYYY-MM-DD.');
    return Db.tx(function (tx) {
      var order = tx.find('T_Order', p.order_id);
      if (!order) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
      if (ORDER_OK.indexOf(order.order_status) < 0) throw new AppError('INVALID_STATE', 'Order tidak dalam status yang dapat dikirim.');
      var route = p.route ? oneOf(p.route, ENUM.DELIVERY_ROUTE, 'Rute pengiriman') : 'DIRECT';
      var units = gateUnits(tx, order.order_id, p.unit_ids, route);
      var cust = tx.find('M_Customer', order.customer_id);
      var address = clip(p.delivery_address || (route === 'TO_MABEL' ? 'Kantor CV Mabel Solusi Mandiri' : cust && cust.address), 500);
      if (!address) throw new AppError('VALIDATION_ERROR', 'Alamat pengiriman wajib diisi.');
      var year = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
      var d = { delivery_id: newId('DLV'), order_id: order.order_id, delivery_number: 'HDE-DLV-' + year + '-' + pad(nextCounter(tx, 'DLV-' + year), 6),
        scheduled_date: p.scheduled_date, actual_ship_date: '', courier: clip(p.courier, 100), tracking_number: '', delivery_address: address, delivery_status: 'PREPARATION',
        received_date: '', receiver_name: clip(p.receiver_name, 150), bast_number: '', notes: clip(p.notes, 1000), created_at: nowIso(), updated_at: nowIso(),
        estimated_arrival: dateOrEmpty(p.estimated_arrival, 'Estimasi tiba'), sender_name: clip(p.sender_name, 100), route: route };
      tx.insert('T_Delivery', d);
      tx.insertMany('T_Delivery_Item', units.map(function (u) { return { delivery_item_id: newId('DLI'), delivery_id: d.delivery_id, unit_id: u.unit_id, quantity: 1, received_status: 'PENDING', notes: '' }; }));
      units.forEach(function (u) { tx.update('T_Unit', u.unit_id, { delivery_status: 'ASSIGNED', updated_at: nowIso() }); });
      tx.insert('T_Activity_Log', auditEntry('T_Delivery', d.delivery_id, 'CREATE', 'delivery_status', '', 'PREPARATION', d.delivery_number + ' dengan ' + units.length + ' unit', ctx.email));
      tx.insertMany('T_Activity_Log', units.map(function (u) { return auditEntry('T_Unit', u.unit_id, 'DELIVERY_ASSIGNED', 'delivery_status', 'READY', 'ASSIGNED', d.delivery_number, ctx.email); }));
      Orders.startIfConfirmedTx(tx, order.order_id, ctx.email);
      return d;
    });
  }

  function addUnits(ctx, p) {
    requireFields(p, ['delivery_id']);
    return Db.tx(function (tx) {
      var d = tx.find('T_Delivery', p.delivery_id);
      if (!d) throw new AppError('NOT_FOUND', 'Pengiriman tidak ditemukan.', 404);
      if (EDITABLE.indexOf(d.delivery_status) < 0) throw new AppError('INVALID_STATE', 'Unit hanya dapat diubah saat PREPARATION atau READY.');
      var units = gateUnits(tx, d.order_id, p.unit_ids, d.route || 'DIRECT');
      tx.insertMany('T_Delivery_Item', units.map(function (u) { return { delivery_item_id: newId('DLI'), delivery_id: d.delivery_id, unit_id: u.unit_id, quantity: 1, received_status: 'PENDING', notes: '' }; }));
      units.forEach(function (u) { tx.update('T_Unit', u.unit_id, { delivery_status: 'ASSIGNED', updated_at: nowIso() }); });
      tx.insertMany('T_Activity_Log', units.map(function (u) { return auditEntry('T_Unit', u.unit_id, 'DELIVERY_ASSIGNED', 'delivery_status', 'READY', 'ASSIGNED', d.delivery_number, ctx.email); }));
      return { added: units.length };
    });
  }

  function removeUnits(ctx, p) {
    requireFields(p, ['delivery_id']);
    if (!Array.isArray(p.unit_ids) || !p.unit_ids.length) throw new AppError('VALIDATION_ERROR', 'Pilih minimal satu unit.');
    return Db.tx(function (tx) {
      var d = tx.find('T_Delivery', p.delivery_id);
      if (!d) throw new AppError('NOT_FOUND', 'Pengiriman tidak ditemukan.', 404);
      if (EDITABLE.indexOf(d.delivery_status) < 0) throw new AppError('INVALID_STATE', 'Unit hanya dapat diubah saat PREPARATION atau READY.');
      var items = activeItems(tx, d.delivery_id), picked = items.filter(function (i) { return p.unit_ids.indexOf(i.unit_id) >= 0; });
      if (picked.length !== p.unit_ids.length) throw new AppError('VALIDATION_ERROR', 'Sebagian unit tidak ada di pengiriman ini.');
      picked.forEach(function (i) { tx.update('T_Delivery_Item', i.delivery_item_id, { received_status: 'REMOVED' }); });
      setUnits(tx, picked, { delivery_status: 'READY' });
      tx.insertMany('T_Activity_Log', picked.map(function (i) { return auditEntry('T_Unit', i.unit_id, 'DELIVERY_UNASSIGNED', 'delivery_status', 'ASSIGNED', 'READY', d.delivery_number, ctx.email); }));
      return { removed: picked.length };
    });
  }

  function updateStatus(ctx, p) {
    requireFields(p, ['delivery_id', 'status']);
    oneOf(p.status, ENUM.DELIVERY_STATUS, 'Status');
    return Db.tx(function (tx) {
      var d = tx.find('T_Delivery', p.delivery_id);
      if (!d) throw new AppError('NOT_FOUND', 'Pengiriman tidak ditemukan.', 404);
      var from = d.delivery_status, to = p.status, reason = clip(p.reason, 500);
      if (!canDeliveryTransition(from, to)) throw new AppError('INVALID_STATE', 'Perubahan status ' + from + ' ke ' + to + ' tidak diizinkan. Penerimaan dikonfirmasi lewat "Konfirmasi diterima".');
      var items = activeItems(tx, d.delivery_id), patch = { delivery_status: to, updated_at: nowIso() };
      if (p.courier !== undefined) patch.courier = clip(p.courier, 100);
      if (p.tracking_number !== undefined) patch.tracking_number = clip(p.tracking_number, 100);
      if (p.estimated_arrival !== undefined) patch.estimated_arrival = dateOrEmpty(p.estimated_arrival, 'Estimasi tiba');
      if (p.sender_name !== undefined) patch.sender_name = clip(p.sender_name, 100);
      if (to === 'READY' && !items.length) throw new AppError('VALIDATION_ERROR', 'Pengiriman belum memiliki unit.');
      if (to === 'SHIPPED') {
        if (!p.actual_ship_date || !isIsoDate(p.actual_ship_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal kirim aktual wajib diisi (YYYY-MM-DD).');
        patch.actual_ship_date = p.actual_ship_date;
        setUnits(tx, items, { delivery_status: 'SHIPPED' });
      }
      if (to === 'IN_TRANSIT') setUnits(tx, items, { delivery_status: 'IN_TRANSIT' });
      if (to === 'FAILED' || to === 'CANCELLED') {
        if (!reason) throw new AppError('VALIDATION_ERROR', 'Alasan wajib diisi.');
        // Units were never received, so they return to the gate and can join a new delivery.
        setUnits(tx, items, { delivery_status: 'READY' });
        items.forEach(function (i) { tx.update('T_Delivery_Item', i.delivery_item_id, { received_status: to === 'FAILED' ? 'FAILED' : 'REMOVED', notes: reason }); });
      }
      var after = tx.update('T_Delivery', d.delivery_id, patch).after;
      tx.insert('T_Activity_Log', auditEntry('T_Delivery', d.delivery_id, 'STATUS_CHANGE', 'delivery_status', from, to, reason, ctx.email));
      return after;
    });
  }

  function confirmReceived(ctx, p) {
    requireFields(p, ['delivery_id', 'received_date', 'receiver_name']);
    if (!isIsoDate(p.received_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal terima harus berformat YYYY-MM-DD.');
    return Db.tx(function (tx) {
      var d = tx.find('T_Delivery', p.delivery_id);
      if (!d) throw new AppError('NOT_FOUND', 'Pengiriman tidak ditemukan.', 404);
      if (d.delivery_status !== 'SHIPPED' && d.delivery_status !== 'IN_TRANSIT') throw new AppError('INVALID_STATE', 'Penerimaan hanya dapat dikonfirmasi setelah pengiriman SHIPPED atau IN_TRANSIT.');
      if (d.actual_ship_date && p.received_date < d.actual_ship_date) throw new AppError('VALIDATION_ERROR', 'Tanggal terima tidak boleh sebelum tanggal kirim.');
      var items = activeItems(tx, d.delivery_id), verdict = {};
      (p.items || []).forEach(function (x) { verdict[x.unit_id] = x; });
      (p.items || []).forEach(function (x) { if (!items.some(function (i) { return i.unit_id === x.unit_id; })) throw new AppError('VALIDATION_ERROR', 'Unit tidak ada di pengiriman ini: ' + x.unit_id); });
      var got = [], missed = [];
      items.forEach(function (i) {
        var v = verdict[i.unit_id], ok = !v || v.received !== false;
        if (!ok && !clip(v.notes, 500)) throw new AppError('VALIDATION_ERROR', 'Unit yang tidak diterima wajib diberi catatan: ' + i.unit_id);
        (ok ? got : missed).push({ item: i, notes: v ? clip(v.notes, 500) : '' });
      });
      if (!got.length) throw new AppError('VALIDATION_ERROR', 'Tidak ada unit yang diterima. Gunakan status FAILED untuk pengiriman gagal.');
      var transit = d.route === 'TO_MABEL'; // arrived at Mabel: units go back to the delivery gate, waiting to be shipped on or put into stock
      got.forEach(function (g) { tx.update('T_Delivery_Item', g.item.delivery_item_id, { received_status: 'RECEIVED', notes: g.notes }); tx.update('T_Unit', g.item.unit_id, transit ? { delivery_status: 'READY', location: 'MABEL', updated_at: nowIso() } : { delivery_status: 'DELIVERED', location: '', updated_at: nowIso() }); });
      missed.forEach(function (m) { tx.update('T_Delivery_Item', m.item.delivery_item_id, { received_status: 'NOT_RECEIVED', notes: m.notes }); tx.update('T_Unit', m.item.unit_id, { delivery_status: 'READY', updated_at: nowIso() }); });
      var to = missed.length ? 'PARTIAL_DELIVERED' : 'DELIVERED';
      var after = tx.update('T_Delivery', d.delivery_id, { delivery_status: to, received_date: p.received_date, receiver_name: clip(p.receiver_name, 150), bast_number: clip(p.bast_number, 100), updated_at: nowIso() }).after;
      tx.insert('T_Activity_Log', auditEntry('T_Delivery', d.delivery_id, 'RECEIVED', 'delivery_status', d.delivery_status, to, got.length + ' unit diterima, ' + missed.length + ' tidak diterima', ctx.email));
      tx.insertMany('T_Activity_Log', got.map(function (g) { return auditEntry('T_Unit', g.item.unit_id, 'DELIVERED', 'delivery_status', 'SHIPPED', 'DELIVERED', d.delivery_number + ' / ' + p.receiver_name, ctx.email); }));
      return after;
    });
  }

  function eligibleUnits(ctx, p) {
    requireFields(p, ['order_id']);
    var items = mapBy(Db.list('T_Order_Item'), 'item_id'), fromMabel = p.route === 'FROM_MABEL';
    return Db.list('T_Unit').filter(function (u) { return u.order_id === p.order_id && deliveryGateOpen(u) && u.unit_status !== 'CANCELLED' && u.unit_status !== 'STOCKED' && (u.location === 'MABEL') === fromMabel; })
      .map(function (u) { var it = items[u.item_id] || {}; return Object.assign({}, u, { product_name: it.product_name_snapshot || '', model: it.model || '' }); });
  }

  function list(ctx, p) {
    var orders = mapBy(Db.list('T_Order'), 'order_id'), custs = mapBy(Db.list('M_Customer'), 'customer_id'), counts = {};
    Db.list('T_Delivery_Item').forEach(function (i) { if (i.received_status !== 'REMOVED') counts[i.delivery_id] = (counts[i.delivery_id] || 0) + 1; });
    var rows = Db.list('T_Delivery').map(function (d) {
      var o = orders[d.order_id] || {};
      return Object.assign({}, d, { customer_name: (custs[o.customer_id] || {}).customer_name || '', unit_count: counts[d.delivery_id] || 0 });
    }).filter(function (d) {
      return (!p.status || d.delivery_status === p.status) && (!p.order_id || d.order_id === p.order_id) && matchesQuery(d, p.q, ['delivery_number', 'order_id', 'customer_name', 'courier', 'tracking_number']);
    });
    rows = sortRows(rows, p.sort || 'delivery_number', p.dir || 'desc', ['delivery_number', 'scheduled_date', 'delivery_status']);
    return paginate(rows, p.page, p.pageSize);
  }

  function getDetail(ctx, p) {
    requireFields(p, ['delivery_id']);
    var d = Db.find('T_Delivery', p.delivery_id);
    if (!d) throw new AppError('NOT_FOUND', 'Pengiriman tidak ditemukan.', 404);
    var units = mapBy(Db.list('T_Unit'), 'unit_id'), oitems = mapBy(Db.list('T_Order_Item'), 'item_id');
    var items = Db.list('T_Delivery_Item').filter(function (i) { return i.delivery_id === d.delivery_id; }).map(function (i) {
      var u = units[i.unit_id] || {}, it = oitems[u.item_id] || {};
      return Object.assign({}, i, { serial_number: u.serial_number || '', product_name: it.product_name_snapshot || '', model: it.model || '' });
    });
    var activity = Db.list('T_Activity_Log').filter(function (a) { return a.reference_type === 'T_Delivery' && a.reference_id === d.delivery_id; });
    return { delivery: d, order: Db.find('T_Order', d.order_id), items: items, activity: sortRows(activity.reverse(), 'timestamp', 'desc', ['timestamp']) };
  }

  return { create: create, addUnits: addUnits, removeUnits: removeUnits, updateStatus: updateStatus, confirmReceived: confirmReceived, eligibleUnits: eligibleUnits, list: list, getDetail: getDetail };
})();
