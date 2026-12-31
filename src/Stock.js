/** Office stock per serial number. Two pools (SALE, REPLACEMENT); counts are derived from rows, every change is logged in T_Stock_Move. */
var Stock = (function () {
  var MAX_IN = 300, MAX_ROWS = 100;

  function pickDate(p) {
    var d = p.date || todayIso();
    if (!isIsoDate(d)) throw new AppError('VALIDATION_ERROR', 'Tanggal harus berformat YYYY-MM-DD.');
    return d;
  }
  function pickIds(p) {
    if (!Array.isArray(p.stock_ids) || !p.stock_ids.length) throw new AppError('VALIDATION_ERROR', 'Pilih minimal satu unit stok.');
    if (p.stock_ids.length > MAX_ROWS) throw new AppError('VALIDATION_ERROR', 'Maksimal ' + MAX_ROWS + ' unit per proses.');
    return p.stock_ids;
  }
  function move(ctx, row, type, from, to, date, reason, p) {
    return { move_id: newId('MOV'), stock_id: row.stock_id, product_id: row.product_id, serial_number: row.serial_number, move_type: type, from_pool: from, to_pool: to,
      move_date: date, reason: reason || '', order_id: (p && p.order_id) || '', case_id: (p && p.case_id) || '', actor: ctx.email, created_at: nowIso() };
  }
  /** Loads the requested rows inside a transaction and checks they are all in stock. */
  function inStock(tx, ids) {
    var by = mapBy(tx.list('T_Stock_Unit'), 'stock_id');
    return ids.map(function (id) {
      var r = by[id];
      if (!r) throw new AppError('NOT_FOUND', 'Unit stok tidak ditemukan: ' + id, 404);
      if (r.stock_status !== 'IN_STOCK') throw new AppError('INVALID_STATE', 'Serial Number ' + r.serial_number + ' sudah tidak ada di stok.');
      return r;
    });
  }

  /** Core of "barang masuk": call inside Db.tx. sns must already be normalized and free of duplicates. */
  function receiveTx(tx, ctx, p, sns, date) {
    if (!tx.find('M_Product', p.product_id)) throw new AppError('NOT_FOUND', 'Produk tidak ditemukan.', 404);
    var known = {};
    tx.list('T_Stock_Unit').forEach(function (r) { known[String(r.serial_number).toUpperCase()] = r; });
    var fresh = [], moves = [], now = nowIso();
    sns.forEach(function (s) {
      var old = known[s];
      if (old && old.stock_status === 'IN_STOCK') throw new AppError('DUPLICATE', 'Serial Number ' + s + ' sudah ada di stok.');
      if (old && old.product_id !== p.product_id) throw new AppError('DUPLICATE', 'Serial Number ' + s + ' tercatat untuk produk lain.');
      if (old) { // came back to the office: reuse its row so the history stays on one record
        tx.update('T_Stock_Unit', old.stock_id, { pool: p.pool, stock_status: 'IN_STOCK', received_date: date, received_note: p.note || '', out_date: '', out_reason: '', out_note: '', out_order_id: '', out_case_id: '', updated_at: now });
        moves.push(move(ctx, old, 'IN', '', p.pool, date, p.note));
      } else {
        var row = { stock_id: newId('STK'), product_id: p.product_id, serial_number: s, pool: p.pool, stock_status: 'IN_STOCK', received_date: date, received_note: p.note || '', created_at: now, updated_at: now };
        fresh.push(row);
        moves.push(move(ctx, row, 'IN', '', p.pool, date, p.note));
      }
    });
    tx.insertMany('T_Stock_Unit', fresh);
    tx.insertMany('T_Stock_Move', moves);
  }

  function receive(ctx, p) {
    requireFields(p, ['product_id', 'pool']);
    oneOf(p.pool, ENUM.STOCK_POOL, 'Kelompok stok');
    if (!Array.isArray(p.serials) || !p.serials.length) throw new AppError('VALIDATION_ERROR', 'Daftar Serial Number kosong.');
    if (p.serials.length > MAX_IN) throw new AppError('VALIDATION_ERROR', 'Maksimal ' + MAX_IN + ' Serial Number per proses.');
    var date = pickDate(p), sns = p.serials.map(normalizeSerial), seen = {};
    sns.forEach(function (s) { if (seen[s]) throw new AppError('DUPLICATE', 'Serial Number ganda dalam daftar: ' + s + '.'); seen[s] = true; });
    return Db.tx(function (tx) { receiveTx(tx, ctx, p, sns, date); return { received: sns.length }; });
  }

  function issue(ctx, p) {
    var ids = pickIds(p);
    requireFields(p, ['out_reason']);
    oneOf(p.out_reason, ENUM.STOCK_OUT_REASON, 'Alasan keluar');
    if ((p.out_reason === 'ADJUSTMENT' || p.out_reason === 'OTHER') && !String(p.note || '').trim()) throw new AppError('VALIDATION_ERROR', 'Catatan wajib diisi untuk alasan ini.');
    var date = pickDate(p);
    return Db.tx(function (tx) {
      if (p.order_id && !tx.find('T_Order', p.order_id)) throw new AppError('NOT_FOUND', 'Order tidak ditemukan.', 404);
      if (p.case_id && !tx.find('T_AfterSales', p.case_id)) throw new AppError('NOT_FOUND', 'Kasus purna jual tidak ditemukan.', 404);
      var rows = inStock(tx, ids), now = nowIso(), reason = p.out_reason + (p.note ? ' - ' + p.note : '');
      rows.forEach(function (r) {
        tx.update('T_Stock_Unit', r.stock_id, { stock_status: 'OUT', out_date: date, out_reason: p.out_reason, out_note: p.note || '', out_order_id: p.order_id || '', out_case_id: p.case_id || '', updated_at: now });
      });
      tx.insertMany('T_Stock_Move', rows.map(function (r) { return move(ctx, r, 'OUT', r.pool, '', date, reason, p); }));
      return { issued: rows.length };
    });
  }

  function transfer(ctx, p) {
    var ids = pickIds(p);
    requireFields(p, ['to_pool']);
    oneOf(p.to_pool, ENUM.STOCK_POOL, 'Kelompok tujuan');
    var date = pickDate(p);
    return Db.tx(function (tx) {
      var rows = inStock(tx, ids), now = nowIso();
      rows.forEach(function (r) { if (r.pool === p.to_pool) throw new AppError('VALIDATION_ERROR', 'Serial Number ' + r.serial_number + ' sudah berada di kelompok tujuan.'); });
      rows.forEach(function (r) { tx.update('T_Stock_Unit', r.stock_id, { pool: p.to_pool, updated_at: now }); });
      tx.insertMany('T_Stock_Move', rows.map(function (r) { return move(ctx, r, 'TRANSFER', r.pool, p.to_pool, date, p.note); }));
      return { moved: rows.length };
    });
  }

  function setMin(ctx, p) {
    requireFields(p, ['product_id']);
    var out = {};
    ['min_stock_sale', 'min_stock_replacement'].forEach(function (k) {
      var v = p[k] == null || p[k] === '' ? 0 : Number(p[k]);
      if (!isFinite(v) || v < 0 || Math.floor(v) !== v) throw new AppError('VALIDATION_ERROR', 'Stok minimum harus bilangan bulat 0 atau lebih.');
      out[k] = v;
    });
    if (!Db.find('M_Product', p.product_id)) throw new AppError('NOT_FOUND', 'Produk tidak ditemukan.', 404);
    Db.update('M_Product', p.product_id, out);
    return out;
  }

  function productsById() { return mapBy(Db.list('M_Product'), 'product_id'); }

  /** One row per product that has stock rows or a minimum set. */
  function listSummary(ctx, p) {
    p = p || {};
    var prods = productsById(), by = {};
    Db.list('T_Stock_Unit').forEach(function (r) {
      var b = by[r.product_id] = by[r.product_id] || { sale: 0, replacement: 0, out: 0 };
      if (r.stock_status !== 'IN_STOCK') b.out++;
      else if (r.pool === 'SALE') b.sale++;
      else b.replacement++;
    });
    Object.keys(prods).forEach(function (id) { if ((Number(prods[id].min_stock_sale) > 0 || Number(prods[id].min_stock_replacement) > 0) && !by[id]) by[id] = { sale: 0, replacement: 0, out: 0 }; });
    var rows = Object.keys(by).filter(function (id) { return prods[id]; }).map(function (id) {
      var pr = prods[id], b = by[id], ms = Number(pr.min_stock_sale) || 0, mr = Number(pr.min_stock_replacement) || 0;
      return { product_id: id, product_code: pr.product_code, product_name: pr.product_name, sale: b.sale, replacement: b.replacement, total: b.sale + b.replacement, out: b.out,
        min_stock_sale: ms, min_stock_replacement: mr, low_sale: ms > 0 && b.sale < ms, low_replacement: mr > 0 && b.replacement < mr };
    }).filter(function (r) { return (!p.low || r.low_sale || r.low_replacement) && matchesQuery(r, p.q, ['product_code', 'product_name']); });
    rows = sortRows(rows, p.sort || 'product_name', p.dir || 'asc', ['product_name', 'total', 'sale', 'replacement']);
    var res = paginate(rows, p.page, p.pageSize);
    res.totals = rows.reduce(function (t, r) { t.sale += r.sale; t.replacement += r.replacement; t.total += r.total; return t; }, { sale: 0, replacement: 0, total: 0 });
    return res;
  }

  function listUnits(ctx, p) {
    p = p || {};
    var prods = productsById();
    var rows = Db.list('T_Stock_Unit').filter(function (r) { return prods[r.product_id]; }).map(function (r) {
      var pr = prods[r.product_id];
      return Object.assign({}, r, { product_code: pr.product_code, product_name: pr.product_name });
    }).filter(function (r) {
      return (!p.product_id || r.product_id === p.product_id) && (!p.pool || r.pool === p.pool) && (!p.stock_status || r.stock_status === p.stock_status) &&
        matchesQuery(r, p.q, ['serial_number', 'product_name', 'product_code']);
    });
    return paginate(sortRows(rows, p.sort || 'updated_at', p.dir || 'desc', ['serial_number', 'product_name', 'received_date', 'updated_at']), p.page, p.pageSize);
  }

  function listMoves(ctx, p) {
    p = p || {};
    var prods = productsById();
    var rows = Db.list('T_Stock_Move').map(function (m) {
      return Object.assign({}, m, { product_name: (prods[m.product_id] || {}).product_name || '' });
    }).filter(function (m) {
      return (!p.product_id || m.product_id === p.product_id) && (!p.stock_id || m.stock_id === p.stock_id) && (!p.move_type || m.move_type === p.move_type) &&
        matchesQuery(m, p.q, ['serial_number', 'product_name', 'reason', 'actor']);
    });
    return paginate(sortRows(rows, 'created_at', 'desc', ['created_at']), p.page, p.pageSize);
  }

  return { receiveTx: receiveTx, pickDate: pickDate, receive: receive, issue: issue, transfer: transfer, setMin: setMin, listSummary: listSummary, listUnits: listUnits, listMoves: listMoves };
})();
