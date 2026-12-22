/** Generic CRUD for simple master tables. Whitelisted fields only; all writes audited. */
var Master = (function () {
  function assemblyType(v, label) { return v === '' ? '' : oneOf(v, ENUM.ASSEMBLY_TYPE, label || 'Tipe assembly'); }

  var ENTITIES = {
    category: { table: 'M_Product_Category', prefix: 'CAT', required: ['category_code', 'category_name'], unique: ['category_code'], bools: ['is_active'], search: ['category_code', 'category_name'] },
    product: {
      table: 'M_Product', prefix: 'PRD', timestamps: true,
      required: ['category_id', 'product_code', 'product_name', 'model'], unique: ['product_code'], bools: ['requires_assembly', 'is_active'],
      search: ['product_code', 'product_name', 'brand', 'model'],
      normalize: function (r) {
        r.assembly_type_default = assemblyType(r.assembly_type_default, 'Tipe assembly default');
        if (r.warranty_months !== '') {
          var w = Number(r.warranty_months);
          if (!isFinite(w) || w < 0 || Math.floor(w) !== w) throw new AppError('VALIDATION_ERROR', 'Masa garansi (bulan) harus bilangan bulat >= 0.');
          r.warranty_months = w;
        }
        if (r.default_specification_json !== '') {
          try { var o = JSON.parse(r.default_specification_json); if (o === null || typeof o !== 'object' || Array.isArray(o)) throw 0; } catch (e) { throw new AppError('VALIDATION_ERROR', 'Spesifikasi harus berupa JSON object.'); }
        }
      }
    },
    customer: { table: 'M_Customer', prefix: 'CUS', required: ['customer_name'], unique: [], bools: ['is_active'], search: ['customer_name', 'city', 'contact_person'] },
    vendor: { table: 'M_Vendor', prefix: 'VND', required: ['vendor_name'], unique: [], bools: ['is_active'], search: ['vendor_name', 'contact_person'] },
    pic: { table: 'M_PIC', prefix: 'PIC', required: ['pic_name'], unique: [], bools: ['is_active'], search: ['pic_name', 'department', 'position'] }
  };

  function entity(name) {
    var e = ENTITIES[name];
    if (!e) throw new AppError('VALIDATION_ERROR', 'Entitas master tidak dikenal.');
    return e;
  }

  function clean(e, input, existing) {
    var t = Db.schemaOf(e.table), r = {};
    t.columns.forEach(function (c) {
      if (c === t.pk || c === 'created_at' || c === 'updated_at') return;
      var v = input[c] !== undefined ? input[c] : (existing ? existing[c] : '');
      if (e.bools.indexOf(c) >= 0) v = v === '' || v == null ? (existing ? toBool(existing[c]) : (c === 'is_active')) : (v === true || String(v).toUpperCase() === 'TRUE');
      else if (c === 'default_specification_json' && v && typeof v === 'object') v = JSON.stringify(v);
      else v = clip(v, c === 'address' || c === 'default_specification_json' ? 4000 : 300);
      r[c] = v;
    });
    requireFields(r, e.required);
    if (e.normalize) e.normalize(r);
    return r;
  }

  function checkUnique(tx, e, rec, selfId) {
    var t = Db.schemaOf(e.table);
    e.unique.forEach(function (c) {
      var dup = tx.list(e.table).some(function (x) { return String(x[t.pk]) !== String(selfId) && String(x[c]).toLowerCase() === String(rec[c]).toLowerCase(); });
      if (dup) throw new AppError('DUPLICATE', c + ' sudah digunakan.');
    });
  }

  function list(ctx, p) {
    var e = entity(p.entity), rows = Db.list(e.table);
    if (p.activeOnly) rows = rows.filter(function (r) { return toBool(r.is_active); });
    rows = rows.filter(function (r) { return matchesQuery(r, p.q, e.search); });
    return paginate(rows, p.page, p.pageSize || 25);
  }

  function get(ctx, p) {
    var e = entity(p.entity), r = Db.find(e.table, p.id);
    if (!r) throw new AppError('NOT_FOUND', 'Data tidak ditemukan.', 404);
    return r;
  }

  function create(ctx, p) {
    var e = entity(p.entity), t = Db.schemaOf(e.table);
    return Db.tx(function (tx) {
      var rec = clean(e, p.data || {}, null);
      checkUnique(tx, e, rec, '');
      rec[t.pk] = newId(e.prefix);
      if (e.timestamps) { rec.created_at = nowIso(); rec.updated_at = rec.created_at; }
      var saved = tx.insert(e.table, rec);
      tx.insert('T_Activity_Log', auditEntry(e.table, saved[t.pk], 'CREATE', '', '', '', 'Data dibuat', ctx.email));
      return saved;
    });
  }

  function update(ctx, p) {
    var e = entity(p.entity), t = Db.schemaOf(e.table);
    return Db.tx(function (tx) {
      var before = tx.find(e.table, p.id);
      if (!before) throw new AppError('NOT_FOUND', 'Data tidak ditemukan.', 404);
      var rec = clean(e, p.data || {}, before);
      checkUnique(tx, e, rec, p.id);
      if (e.timestamps) rec.updated_at = nowIso();
      var after = tx.update(e.table, p.id, rec).after;
      tx.insertMany('T_Activity_Log', auditDiff(e.table, p.id, before, after, Object.keys(rec).filter(function (k) { return k !== 'updated_at'; }), ctx.email, 'Data diubah'));
      return after;
    });
  }

  return { list: list, get: get, create: create, update: update };
})();
