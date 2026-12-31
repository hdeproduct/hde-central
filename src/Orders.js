var Orders = (function () {
  var HEADER_FIELDS = ['customer_id', 'order_date', 'sales_name', 'admin_sales_name', 'po_number', 'sph_number', 'order_source', 'target_delivery', 'priority', 'notes', 'project_name', 'segment', 'contract_date', 'pi_number', 'pi_date'];
  var SHIPPED = ['ASSIGNED', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED']; // units in an active or finished delivery

  function specString(spec, fallback) {
    if (spec == null || spec === '') return fallback || '{}';
    var o = spec;
    if (typeof spec === 'string') { try { o = JSON.parse(spec); } catch (e) { throw new AppError('VALIDATION_ERROR', 'Spesifikasi harus JSON yang valid.'); } }
    if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new AppError('VALIDATION_ERROR', 'Spesifikasi harus berupa object.');
    return JSON.stringify(o);
  }

  function cleanHeader(tx, p, existing) {
    var h = {};
    HEADER_FIELDS.forEach(function (f) { h[f] = clip(p[f] !== undefined ? p[f] : (existing ? existing[f] : ''), f === 'notes' ? 2000 : 200); });
    requireFields(h, ['customer_id', 'order_date']);
    var c = tx.find('M_Customer', h.customer_id);
    if (!c || !toBool(c.is_active)) throw new AppError('VALIDATION_ERROR', 'Customer tidak valid atau tidak aktif.');
    if (!isIsoDate(h.order_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal order harus berformat YYYY-MM-DD.');
    if (h.target_delivery) {
      if (!isIsoDate(h.target_delivery)) throw new AppError('VALIDATION_ERROR', 'Target delivery harus berformat YYYY-MM-DD.');
      if (h.target_delivery < h.order_date) throw new AppError('VALIDATION_ERROR', 'Target delivery tidak boleh sebelum tanggal order.');
    }
    h.priority = oneOf(h.priority || 'NORMAL', ENUM.PRIORITY, 'Prioritas');
    if (h.segment) oneOf(h.segment, ENUM.SEGMENT, 'Segmen');
    if (h.contract_date && !isIsoDate(h.contract_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal kontrak harus berformat YYYY-MM-DD.');
    if (h.pi_date && !isIsoDate(h.pi_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal PI harus berformat YYYY-MM-DD.');
    return h;
  }

  /** Another admin saved a newer version since this screen was loaded: refuse instead of overwriting.
   *  shortcut: updated_at has 1 s resolution, so two saves inside the same second are not told apart; add a version counter if that ever matters. */
  function assertFresh(row, expected) {
    if (expected != null && expected !== '' && String(row.updated_at) !== String(expected)) {
      throw new AppError('CONFLICT', 'Data ini baru saja diubah oleh pengguna lain. Muat ulang halaman untuk melihat perubahan terbaru, lalu ulangi perubahan Anda.', 409);
    }
  }

  /** Vendor-side tracking fields of a PO line. Empty means "not recorded yet"; nothing is defaulted. */
  function vendorFields(tx, raw) {
    var out = { vendor_id: clip(raw.vendor_id, 60), vendor_pic: clip(raw.vendor_pic, 100), vendor_payment_status: clip(raw.vendor_payment_status, 30), vendor_stage: clip(raw.vendor_stage, 30) };
    if (out.vendor_id) { var v = tx.find('M_Vendor', out.vendor_id); if (!v || !toBool(v.is_active)) throw new AppError('VALIDATION_ERROR', 'Vendor tidak valid atau tidak aktif.'); }
    if (out.vendor_payment_status) oneOf(out.vendor_payment_status, ENUM.VENDOR_PAYMENT, 'Status pembayaran vendor');
    if (out.vendor_stage) oneOf(out.vendor_stage, ENUM.VENDOR_STAGE, 'Tahap PO di vendor');
    return out;
  }

  function cleanItem(tx, raw, orderId, seq, createdAt) {
    requireFields(raw, ['product_id', 'quantity']);
    var prod = tx.find('M_Product', raw.product_id);
    if (!prod || !toBool(prod.is_active)) throw new AppError('VALIDATION_ERROR', 'Produk tidak valid atau tidak aktif.');
    var at = raw.assembly_type || prod.assembly_type_default || (toBool(prod.requires_assembly) ? '' : 'NONE');
    if (!at) throw new AppError('VALIDATION_ERROR', 'Tipe assembly untuk ' + prod.product_name + ' belum ditentukan.');
    oneOf(at, ENUM.ASSEMBLY_TYPE, 'Tipe assembly');
    var target = clip(raw.target_assembly, 10);
    if (target && !isIsoDate(target)) throw new AppError('VALIDATION_ERROR', 'Target assembly harus berformat YYYY-MM-DD.');
    var vend = vendorFields(tx, raw);
    var qty = toPositiveInt(raw.quantity, MAX_QTY_PER_ITEM, 'Quantity');
    var qtyCustomer = raw.qty_customer == null || raw.qty_customer === '' ? qty : toPositiveInt(raw.qty_customer, qty, 'Jumlah pesanan end user');
    return {
      item_id: orderId + '-I' + pad(seq, 2), order_id: orderId, product_id: prod.product_id, category_id: prod.category_id,
      product_name_snapshot: prod.product_name, model: prod.model, quantity: qty,
      specification_json: specString(raw.specification, prod.default_specification_json), assembly_type: at, target_assembly: target,
      item_status: 'PENDING', notes: clip(raw.notes, 1000), created_at: createdAt, updated_at: createdAt,
      vendor_id: vend.vendor_id, vendor_pic: vend.vendor_pic, vendor_payment_status: vend.vendor_payment_status, vendor_stage: vend.vendor_stage,
      vendor_po_number: clip(raw.vendor_po_number, 100), qty_customer: qtyCustomer
    };
  }

  function create(ctx, p) { return Db.tx(function (tx) { return createTx(tx, ctx, p); }); }

  function createTx(tx, ctx, p) {
    if (!Array.isArray(p.items) || p.items.length === 0) throw new AppError('VALIDATION_ERROR', 'Order harus memiliki minimal satu item.');
    if (p.items.length > 50) throw new AppError('VALIDATION_ERROR', 'Maksimal 50 item per order.');
    {
      var h = cleanHeader(tx, p, null);
      var year = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy');
      var ts = nowIso();
      // Validate every item before touching the counter, so a rejected order never burns an order number.
      var items = p.items.map(function (it, i) { return cleanItem(tx, it, '', i + 1, ts); });
      var orderId = 'HDE-ORD-' + year + '-' + pad(nextCounter(tx, 'ORD-' + year), 6);
      items.forEach(function (it, i) { it.order_id = orderId; it.item_id = orderId + '-I' + pad(i + 1, 2); });
      var order = Object.assign({ order_id: orderId, order_status: 'RECEIVED', created_by: ctx.email, created_at: ts, updated_at: ts }, h);
      tx.insert('T_Order', order);
      tx.insertMany('T_Order_Item', items);
      tx.insertMany('T_Activity_Log', [auditEntry('T_Order', orderId, 'CREATE', 'order_status', '', 'RECEIVED', 'Order dibuat dengan ' + items.length + ' item', ctx.email)]);
      return { order: order, items: items };
    }
  }

  function update(ctx, p) {
    requireFields(p, ['order_id']);
    return Db.tx(function (tx) {
      var before = tx.find('T_Order', p.order_id);
      if (!before) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
      if (before.order_status === 'COMPLETED' || before.order_status === 'CANCELLED') throw new AppError('INVALID_STATE', 'Order yang sudah selesai atau dibatalkan tidak dapat diubah.');
      assertFresh(before, p.expected_updated_at);
      var h = cleanHeader(tx, p, before);
      h.updated_at = nowIso();
      var after = tx.update('T_Order', p.order_id, h).after;
      tx.insertMany('T_Activity_Log', auditDiff('T_Order', p.order_id, before, after, HEADER_FIELDS, ctx.email, 'Data order diubah'));
      return after;
    });
  }

  function addItem(ctx, p) {
    requireFields(p, ['order_id']);
    return Db.tx(function (tx) {
      var order = tx.find('T_Order', p.order_id);
      if (!order) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
      if (['RECEIVED', 'VALIDATED'].indexOf(order.order_status) < 0) throw new AppError('INVALID_STATE', 'Item hanya dapat ditambah sebelum order CONFIRMED.');
      var seq = tx.list('T_Order_Item').filter(function (i) { return i.order_id === p.order_id; }).length + 1;
      var item = cleanItem(tx, p, p.order_id, seq, nowIso());
      tx.insert('T_Order_Item', item);
      tx.insert('T_Activity_Log', auditEntry('T_Order', p.order_id, 'ADD_ITEM', '', '', item.item_id, 'Item ditambah: ' + item.product_name_snapshot + ' x' + item.quantity, ctx.email));
      return item;
    });
  }

  function updateItem(ctx, p) {
    requireFields(p, ['item_id']);
    return Db.tx(function (tx) {
      var it = tx.find('T_Order_Item', p.item_id);
      if (!it) throw new AppError('NOT_FOUND', 'Item tidak ditemukan.', 404);
      var order = tx.find('T_Order', it.order_id);
      if (['COMPLETED', 'CANCELLED'].indexOf(order.order_status) >= 0) throw new AppError('INVALID_STATE', 'Order sudah ditutup.');
      assertFresh(it, p.expected_updated_at);
      var units = tx.list('T_Unit').filter(function (u) { return u.item_id === it.item_id; });
      var patch = {};
      if (p.quantity !== undefined && Number(p.quantity) !== Number(it.quantity)) {
        if (units.length) throw new AppError('INVALID_STATE', 'Quantity tidak dapat diubah setelah unit dibuat.');
        patch.quantity = toPositiveInt(p.quantity, MAX_QTY_PER_ITEM, 'Quantity');
      }
      if (p.assembly_type !== undefined) {
        if (units.some(function (u) { return u.assembly_status !== 'NOT_STARTED' && u.assembly_status !== 'NOT_REQUIRED'; })) throw new AppError('INVALID_STATE', 'Tipe assembly tidak dapat diubah setelah assembly berjalan.');
        patch.assembly_type = oneOf(p.assembly_type, ENUM.ASSEMBLY_TYPE, 'Tipe assembly');
      }
      if (p.specification !== undefined) patch.specification_json = specString(p.specification);
      if (p.target_assembly !== undefined) { patch.target_assembly = clip(p.target_assembly, 10); if (patch.target_assembly && !isIsoDate(patch.target_assembly)) throw new AppError('VALIDATION_ERROR', 'Target assembly harus berformat YYYY-MM-DD.'); }
      if (p.notes !== undefined) patch.notes = clip(p.notes, 1000);
      if (p.vendor_po_number !== undefined) patch.vendor_po_number = clip(p.vendor_po_number, 100);
      if (p.qty_customer !== undefined) patch.qty_customer = toPositiveInt(p.qty_customer, Number(patch.quantity || it.quantity), 'Jumlah pesanan end user');
      else if (patch.quantity !== undefined && Number(it.qty_customer) > patch.quantity) patch.qty_customer = patch.quantity;
      ['vendor_id', 'vendor_pic', 'vendor_payment_status', 'vendor_stage'].forEach(function (k) { if (p[k] !== undefined) patch[k] = p[k]; });
      if (Object.keys(patch).some(function (k) { return k.indexOf('vendor_') === 0; })) { var vf = vendorFields(tx, Object.assign({}, it, patch)); Object.keys(vf).forEach(function (k) { if (patch[k] !== undefined) patch[k] = vf[k]; }); }
      if (p.item_status !== undefined) {
        oneOf(p.item_status, ENUM.ITEM_STATUS, 'Status item');
        if (p.item_status === 'CANCELLED' && units.some(function (u) { return SHIPPED.indexOf(u.delivery_status) >= 0; })) throw new AppError('INVALID_STATE', 'Item tidak dapat dibatalkan: sebagian unit masuk pengiriman.');
        patch.item_status = p.item_status;
      }
      patch.updated_at = nowIso();
      var after = tx.update('T_Order_Item', it.item_id, patch).after;
      tx.insertMany('T_Activity_Log', auditDiff('T_Order', it.order_id, it, after, Object.keys(patch).filter(function (k) { return k !== 'updated_at'; }), ctx.email, 'Item ' + it.item_id + ' diubah'));
      if (patch.item_status === 'CANCELLED') {
        units.forEach(function (u) { tx.update('T_Unit', u.unit_id, { unit_status: 'CANCELLED', updated_at: nowIso() }); });
      }
      return after;
    });
  }

  function previousStatusBeforeHold(tx, orderId) {
    var log = tx.list('T_Activity_Log').filter(function (a) { return a.reference_type === 'T_Order' && a.reference_id === orderId && a.field_name === 'order_status' && a.new_value === 'ON_HOLD'; });
    log.sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : -1; });
    return log.length ? log[0].old_value : '';
  }

  function updateStatus(ctx, p) {
    requireFields(p, ['order_id', 'status']);
    oneOf(p.status, ENUM.ORDER_STATUS, 'Status');
    return Db.tx(function (tx) { return setStatusTx(tx, ctx, p); });
  }

  function setStatusTx(tx, ctx, p) {
    {
      var o = tx.find('T_Order', p.order_id);
      if (!o) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
      assertFresh(o, p.expected_updated_at);
      var from = o.order_status, to = p.status, reason = clip(p.reason, 500);
      var allowed = from === 'ON_HOLD' ? (previousStatusBeforeHold(tx, o.order_id) === to) : canTransition(from, to);
      if (!allowed) throw new AppError('INVALID_STATE', 'Perubahan status ' + from + ' ke ' + to + ' tidak diizinkan.');
      if ((to === 'CANCELLED' || to === 'ON_HOLD') && !reason) throw new AppError('VALIDATION_ERROR', 'Alasan wajib diisi.');
      var units = tx.list('T_Unit').filter(function (u) { return u.order_id === o.order_id; });
      var note = reason;
      if (to === 'CONFIRMED') note = 'Unit dibuat: ' + Units.generateTx(tx, o, ctx.email);
      if (to === 'CANCELLED') {
        if (units.some(function (u) { return SHIPPED.indexOf(u.delivery_status) >= 0; })) throw new AppError('INVALID_STATE', 'Order tidak dapat dibatalkan: sebagian unit masuk pengiriman atau sudah dikirim.');
        units.filter(function (u) { return u.unit_status !== 'STOCKED'; }).forEach(function (u) { tx.update('T_Unit', u.unit_id, { unit_status: 'CANCELLED', updated_at: nowIso() }); });
        tx.list('T_Order_Item').filter(function (i) { return i.order_id === o.order_id; }).forEach(function (i) { tx.update('T_Order_Item', i.item_id, { item_status: 'CANCELLED', updated_at: nowIso() }); });
      }
      if (to === 'COMPLETED') {
        var live = units.filter(function (u) { return u.unit_status !== 'CANCELLED' && u.unit_status !== 'STOCKED'; });
        if (!live.length || live.some(function (u) { return u.delivery_status !== 'DELIVERED'; })) throw new AppError('INVALID_STATE', 'Order selesai hanya jika semua unit sudah DELIVERED dan diterima customer.');
      }
      var after = tx.update('T_Order', o.order_id, { order_status: to, updated_at: nowIso() }).after;
      tx.insert('T_Activity_Log', auditEntry('T_Order', o.order_id, 'STATUS_CHANGE', 'order_status', from, to, note, ctx.email));
      return after;
    }
  }

  function list(ctx, p) {
    var customers = {}, unitCount = {};
    Db.list('M_Customer').forEach(function (c) { customers[c.customer_id] = c.customer_name; });
    Db.list('T_Unit').forEach(function (u) { if (u.unit_status !== 'CANCELLED') unitCount[u.order_id] = (unitCount[u.order_id] || 0) + 1; });
    var rows = Db.list('T_Order').filter(function (o) {
      return (!p.status || o.order_status === p.status) && (!p.customer_id || o.customer_id === p.customer_id) && (!p.priority || o.priority === p.priority) &&
        (!p.segment || o.segment === p.segment) && (!p.from || o.order_date >= p.from) && (!p.to || o.order_date <= p.to);
    }).map(function (o) { return Object.assign({}, o, { customer_name: customers[o.customer_id] || '', unit_count: unitCount[o.order_id] || 0 }); })
      .filter(function (o) { return matchesQuery(o, p.q, ['order_id', 'po_number', 'sph_number', 'customer_name', 'project_name', 'sales_name', 'admin_sales_name']); });
    rows = sortRows(rows, p.sort || 'order_id', p.dir || 'desc', ['order_id', 'order_date', 'customer_name', 'order_status', 'target_delivery', 'priority']);
    return paginate(rows, p.page, p.pageSize);
  }

  function getDetail(ctx, p) {
    requireFields(p, ['order_id']);
    var o = Db.find('T_Order', p.order_id);
    if (!o) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
    var items = Db.list('T_Order_Item').filter(function (i) { return i.order_id === o.order_id; });
    var units = Db.list('T_Unit').filter(function (u) { return u.order_id === o.order_id; });
    var itemName = {};
    items.forEach(function (i) { itemName[i.item_id] = i.product_name_snapshot; });
    units = units.map(function (u) { return Object.assign({}, u, { product_name: itemName[u.item_id] || '' }); });
    var activity = Db.list('T_Activity_Log').filter(function (a) { return a.reference_id === o.order_id || (a.reference_type === 'T_Unit' && units.some(function (u) { return u.unit_id === a.reference_id; })); });
    var vendors = Db.list('M_Vendor').filter(function (v) { return items.some(function (i) { return i.vendor_id === v.vendor_id; }); });
    return { order: o, customer: Db.find('M_Customer', o.customer_id), items: items, vendors: vendors, units: units, activity: sortRows(activity, 'timestamp', 'desc', ['timestamp']) };
  }

  /** First operational activity moves a CONFIRMED order to IN_PROGRESS. Call inside Db.tx. */
  function startIfConfirmedTx(tx, orderId, actor) {
    var o = tx.find('T_Order', orderId);
    if (o && o.order_status === 'CONFIRMED') {
      tx.update('T_Order', orderId, { order_status: 'IN_PROGRESS', updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('T_Order', orderId, 'STATUS_CHANGE', 'order_status', 'CONFIRMED', 'IN_PROGRESS', 'Otomatis: aktivitas operasional pertama', actor));
    }
  }

  return { startIfConfirmedTx: startIfConfirmedTx, cleanItem: cleanItem, createTx: createTx, setStatusTx: setStatusTx, create: create, update: update, addItem: addItem, updateItem: updateItem, updateStatus: updateStatus, list: list, getDetail: getDetail };
})();
