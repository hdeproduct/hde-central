var Assembly = (function () {
  var OPEN = ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD'];
  var ORDER_OK = ['CONFIRMED', 'IN_PROGRESS'];

  function logEntry(a, p, prev, cur, status, actor) {
    return {
      log_id: newId('ALG'), assembly_id: a.assembly_id, activity_date: p.activity_date || todayIso(), activity_type: p.activity_type,
      previous_progress: prev, current_progress: cur, status: status, description: clip(p.description, 1000), blocker: clip(p.blocker, 500),
      pic_id: p.pic_id || a.pic_id, document_id: p.document_id || ''
    };
  }

  function assign(ctx, p) {
    if (!Array.isArray(p.unit_ids) || !p.unit_ids.length) throw new AppError('VALIDATION_ERROR', 'Pilih minimal satu unit.');
    if (p.unit_ids.length > 200) throw new AppError('VALIDATION_ERROR', 'Maksimal 200 unit per penugasan.');
    requireFields(p, ['pic_id', 'target_date']);
    if (!isIsoDate(p.target_date)) throw new AppError('VALIDATION_ERROR', 'Target date harus berformat YYYY-MM-DD.');
    if (p.start_date && !isIsoDate(p.start_date)) throw new AppError('VALIDATION_ERROR', 'Start date harus berformat YYYY-MM-DD.');
    return Db.tx(function (tx) {
      var pic = tx.find('M_PIC', p.pic_id);
      if (!pic || !activeOnly(pic)) throw new AppError('VALIDATION_ERROR', 'PIC tidak valid atau tidak aktif.');
      var created = [], audit = [], orders = {};
      p.unit_ids.forEach(function (uid) {
        var u = tx.find('T_Unit', uid);
        if (!u || u.unit_status === 'CANCELLED') throw new AppError('VALIDATION_ERROR', 'Unit tidak valid: ' + uid);
        var item = tx.find('T_Order_Item', u.item_id), order = tx.find('T_Order', u.order_id);
        if (ORDER_OK.indexOf(order.order_status) < 0) throw new AppError('INVALID_STATE', 'Order ' + order.order_id + ' tidak dalam status yang dapat dirakit.');
        if (item.assembly_type === 'NONE') throw new AppError('INVALID_STATE', 'Unit ' + uid + ' tidak memerlukan assembly.');
        if (u.assembly_status !== 'NOT_STARTED') throw new AppError('INVALID_STATE', 'Unit ' + uid + ' sudah memiliki assembly.');
        var vendorId = '';
        if (item.assembly_type === 'VENDOR') {
          var v = tx.find('M_Vendor', p.vendor_id);
          if (!p.vendor_id || !v || !activeOnly(v)) throw new AppError('VALIDATION_ERROR', 'Assembly VENDOR wajib memilih vendor yang aktif.');
          vendorId = v.vendor_id;
        }
        var a = {
          assembly_id: newId('ASM'), unit_id: uid, assembly_type: item.assembly_type, vendor_id: vendorId, pic_id: pic.pic_id, start_date: p.start_date || '',
          target_date: p.target_date, completion_date: '', status: 'SCHEDULED', progress_percent: 0, blocker: '', notes: clip(p.notes, 1000), created_at: nowIso(), updated_at: nowIso()
        };
        created.push(a);
        tx.update('T_Unit', uid, { assembly_status: 'SCHEDULED', updated_at: nowIso() });
        audit.push(auditEntry('T_Unit', uid, 'ASSEMBLY_ASSIGNED', 'assembly_status', 'NOT_STARTED', 'SCHEDULED', a.assembly_type + ' / ' + pic.pic_name, ctx.email));
        orders[u.order_id] = true;
      });
      tx.insertMany('T_Assembly', created);
      tx.insertMany('T_Activity_Log', audit);
      Object.keys(orders).forEach(function (oid) { Orders.startIfConfirmedTx(tx, oid, ctx.email); });
      return { created: created.length };
    });
  }

  function updateProgress(ctx, p) {
    requireFields(p, ['assembly_id', 'description']);
    return Db.tx(function (tx) {
      var a = tx.find('T_Assembly', p.assembly_id);
      if (!a) throw new AppError('NOT_FOUND', 'Assembly tidak ditemukan.', 404);
      if (OPEN.indexOf(a.status) < 0) throw new AppError('INVALID_STATE', 'Assembly sudah ' + a.status + '.');
      var prev = Number(a.progress_percent) || 0;
      var cur = p.progress_percent === undefined || p.progress_percent === '' ? prev : Number(p.progress_percent);
      if (!isFinite(cur) || Math.floor(cur) !== cur || cur < 0 || cur > 99) throw new AppError('VALIDATION_ERROR', 'Progres harus bilangan bulat 0-99. Gunakan "Selesaikan" untuk 100%.');
      var status = p.status || (a.status === 'SCHEDULED' && cur > 0 ? 'IN_PROGRESS' : a.status);
      oneOf(status, ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD'], 'Status');
      var blocker = p.blocker !== undefined ? clip(p.blocker, 500) : a.blocker;
      if (status === 'ON_HOLD' && !blocker) throw new AppError('VALIDATION_ERROR', 'Status ON_HOLD wajib mencantumkan kendala.');
      if (p.activity_date && !isIsoDate(p.activity_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal aktivitas tidak valid.');
      if (p.pic_id && !tx.find('M_PIC', p.pic_id)) throw new AppError('VALIDATION_ERROR', 'PIC tidak valid.');
      var patch = { progress_percent: cur, status: status, blocker: status === 'ON_HOLD' ? blocker : (p.blocker !== undefined ? blocker : ''), updated_at: nowIso() };
      if (p.pic_id) patch.pic_id = p.pic_id;
      if (status === 'IN_PROGRESS' && !a.start_date) patch.start_date = p.activity_date || todayIso();
      var after = tx.update('T_Assembly', a.assembly_id, patch).after;
      p.activity_type = 'PROGRESS';
      tx.insert('T_Assembly_Log', logEntry(a, p, prev, cur, status, ctx.email));
      tx.update('T_Unit', a.unit_id, { assembly_status: status, updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('T_Unit', a.unit_id, 'ASSEMBLY_PROGRESS', 'assembly_progress', prev, cur, clip(p.description, 300), ctx.email));
      return after;
    });
  }

  function complete(ctx, p) {
    requireFields(p, ['assembly_id', 'completion_date']);
    if (!isIsoDate(p.completion_date)) throw new AppError('VALIDATION_ERROR', 'Tanggal selesai harus berformat YYYY-MM-DD.');
    return Db.tx(function (tx) {
      var a = tx.find('T_Assembly', p.assembly_id);
      if (!a) throw new AppError('NOT_FOUND', 'Assembly tidak ditemukan.', 404);
      if (OPEN.indexOf(a.status) < 0) throw new AppError('INVALID_STATE', 'Assembly sudah ' + a.status + '.');
      if (a.start_date && p.completion_date < a.start_date) throw new AppError('VALIDATION_ERROR', 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
      var prev = Number(a.progress_percent) || 0;
      var after = tx.update('T_Assembly', a.assembly_id, { progress_percent: 100, status: 'COMPLETED', completion_date: p.completion_date, blocker: '', start_date: a.start_date || p.completion_date, updated_at: nowIso() }).after;
      p.activity_type = 'COMPLETED'; p.activity_date = p.completion_date; p.description = p.description || 'Assembly selesai';
      tx.insert('T_Assembly_Log', logEntry(a, p, prev, 100, 'COMPLETED', ctx.email));
      tx.update('T_Unit', a.unit_id, { assembly_status: 'COMPLETED', updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('T_Unit', a.unit_id, 'ASSEMBLY_COMPLETED', 'assembly_status', a.status, 'COMPLETED', '', ctx.email));
      return after;
    });
  }

  function cancel(ctx, p) {
    requireFields(p, ['assembly_id', 'reason']);
    return Db.tx(function (tx) {
      var a = tx.find('T_Assembly', p.assembly_id);
      if (!a) throw new AppError('NOT_FOUND', 'Assembly tidak ditemukan.', 404);
      if (OPEN.indexOf(a.status) < 0) throw new AppError('INVALID_STATE', 'Assembly sudah ' + a.status + '.');
      var after = tx.update('T_Assembly', a.assembly_id, { status: 'CANCELLED', updated_at: nowIso() }).after;
      p.activity_type = 'CANCELLED'; p.description = p.reason;
      tx.insert('T_Assembly_Log', logEntry(a, p, Number(a.progress_percent) || 0, Number(a.progress_percent) || 0, 'CANCELLED', ctx.email));
      // Back to NOT_STARTED so the unit can be assigned again; the cancelled record stays as history.
      tx.update('T_Unit', a.unit_id, { assembly_status: 'NOT_STARTED', updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('T_Unit', a.unit_id, 'ASSEMBLY_CANCELLED', 'assembly_status', a.status, 'NOT_STARTED', clip(p.reason, 300), ctx.email));
      return after;
    });
  }

  function list(ctx, p) {
    var units = mapBy(Db.list('T_Unit'), 'unit_id'), items = mapBy(Db.list('T_Order_Item'), 'item_id');
    var vendors = mapBy(Db.list('M_Vendor'), 'vendor_id'), pics = mapBy(Db.list('M_PIC'), 'pic_id');
    var lastUpdate = {};
    Db.list('T_Assembly_Log').forEach(function (l) { if (!lastUpdate[l.assembly_id] || l.activity_date > lastUpdate[l.assembly_id]) lastUpdate[l.assembly_id] = l.activity_date; });
    var today = todayIso();
    var rows = Db.list('T_Assembly').map(function (a) {
      var u = units[a.unit_id] || {}, it = items[u.item_id] || {};
      return Object.assign({}, a, {
        serial_number: u.serial_number || '', order_id: u.order_id || '', product_name: it.product_name_snapshot || '',
        vendor_name: (vendors[a.vendor_id] || {}).vendor_name || '', pic_name: (pics[a.pic_id] || {}).pic_name || '',
        last_update: lastUpdate[a.assembly_id] || '', overdue: OPEN.indexOf(a.status) >= 0 && !!a.target_date && a.target_date < today
      });
    }).filter(function (a) {
      return (!p.status || a.status === p.status) && (!p.assembly_type || a.assembly_type === p.assembly_type) && (!p.vendor_id || a.vendor_id === p.vendor_id) &&
        (!p.order_id || a.order_id === p.order_id) && (!p.overdue || a.overdue) && matchesQuery(a, p.q, ['assembly_id', 'unit_id', 'serial_number', 'order_id', 'product_name', 'pic_name', 'vendor_name']);
    });
    rows = sortRows(rows, p.sort || 'target_date', p.dir || 'asc', ['target_date', 'status', 'progress_percent', 'unit_id']);
    return paginate(rows, p.page, p.pageSize);
  }

  function getHistory(ctx, p) {
    requireFields(p, ['assembly_id']);
    var a = Db.find('T_Assembly', p.assembly_id);
    if (!a) throw new AppError('NOT_FOUND', 'Assembly tidak ditemukan.', 404);
    var logs = Db.list('T_Assembly_Log').filter(function (l) { return l.assembly_id === a.assembly_id; }).reverse(); // newest insert first so same-day entries stay in order
    var pics = mapBy(Db.list('M_PIC'), 'pic_id');
    logs = logs.map(function (l) { return Object.assign({}, l, { pic_name: (pics[l.pic_id] || {}).pic_name || '' }); });
    return { assembly: a, history: sortRows(logs, 'activity_date', 'desc', ['activity_date']) };
  }

  return { assign: assign, updateProgress: updateProgress, complete: complete, cancel: cancel, list: list, getHistory: getHistory };
})();
