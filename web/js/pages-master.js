(function (H) {
  var E = H.esc;
  var ASSEMBLY = ['INTERNAL', 'VENDOR', 'NONE', 'CONFIGURATION'];
  var TABS = [
    { id: 'product', label: 'Produk', cols: [['product_code', 'Kode'], ['product_name', 'Nama'], ['brand', 'Brand'], ['model', 'Model'], ['assembly_type_default', 'Assembly']],
      fields: function (ctx) { return [
        { name: 'category_id', label: 'Kategori', type: 'select', required: true, options: H.options(ctx.categories.map(function (c) { return { value: c.category_id, label: c.category_name }; }), 'Pilih kategori') },
        { name: 'product_code', label: 'Kode produk', required: true }, { name: 'product_name', label: 'Nama produk', required: true },
        { name: 'brand', label: 'Brand' }, { name: 'model', label: 'Model', required: true },
        { name: 'requires_assembly', label: 'Memerlukan assembly', type: 'checkbox' },
        { name: 'assembly_type_default', label: 'Tipe assembly default', type: 'select', options: H.options(ASSEMBLY, '(belum ditentukan)') },
        { name: 'warranty_months', label: 'Garansi (bulan)', type: 'number', hint: 'Kosongkan jika belum ditentukan.' },
        { name: 'default_specification_json', label: 'Spesifikasi default (JSON)', type: 'textarea', hint: 'Contoh: {"ukuran":"75 inch"}' },
        { name: 'is_active', label: 'Aktif', type: 'checkbox' }]; } },
    { id: 'customer', label: 'Customer', cols: [['customer_name', 'Nama'], ['customer_type', 'Tipe'], ['city', 'Kota'], ['contact_person', 'Kontak'], ['phone', 'Telepon']],
      fields: function () { return [{ name: 'customer_name', label: 'Nama customer', required: true }, { name: 'customer_type', label: 'Tipe' }, { name: 'address', label: 'Alamat', type: 'textarea' }, { name: 'city', label: 'Kota' }, { name: 'contact_person', label: 'Kontak' }, { name: 'phone', label: 'Telepon' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'is_active', label: 'Aktif', type: 'checkbox' }]; } },
    { id: 'vendor', label: 'Vendor', cols: [['vendor_name', 'Nama'], ['vendor_type', 'Tipe'], ['contact_person', 'Kontak'], ['phone', 'Telepon']],
      fields: function () { return [{ name: 'vendor_name', label: 'Nama vendor', required: true }, { name: 'vendor_type', label: 'Tipe' }, { name: 'contact_person', label: 'Kontak' }, { name: 'phone', label: 'Telepon' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'address', label: 'Alamat', type: 'textarea' }, { name: 'is_active', label: 'Aktif', type: 'checkbox' }]; } },
    { id: 'pic', label: 'PIC', cols: [['pic_name', 'Nama'], ['department', 'Departemen'], ['position', 'Jabatan'], ['phone', 'Telepon']],
      fields: function () { return [{ name: 'pic_name', label: 'Nama PIC', required: true }, { name: 'department', label: 'Departemen' }, { name: 'position', label: 'Jabatan' }, { name: 'phone', label: 'Telepon' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'is_active', label: 'Aktif', type: 'checkbox' }]; } },
    { id: 'category', label: 'Kategori', cols: [['category_code', 'Kode'], ['category_name', 'Nama'], ['description', 'Deskripsi']],
      fields: function () { return [{ name: 'category_code', label: 'Kode', required: true }, { name: 'category_name', label: 'Nama', required: true }, { name: 'description', label: 'Deskripsi' }, { name: 'is_active', label: 'Aktif', type: 'checkbox' }]; } }
  ];

  H.pages.master = function (el, id, nav, args) {
    var tab = TABS.filter(function (t) { return t.id === args[0]; })[0] || TABS[0];
    var state = { q: '', page: 1 }, ctx = { categories: [] }, canWrite = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>Master Data</h1><p class="muted">Data acuan untuk order, unit, dan QC</p></div>' +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) { return '<button role="tab" aria-selected="' + (t === tab) + '" data-tab="' + t.id + '">' + E(t.label) + '</button>'; }).join('') + '</div>' +
      '<div class="card"><div class="toolbar"><input class="grow" type="search" id="q" placeholder="Cari…" aria-label="Cari">' + (canWrite ? '<button class="btn primary" id="addBtn">Tambah</button>' : '') + '</div><div id="list">' + H.skeleton(5) + '</div></div>';
    el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { location.hash = '#/master/' + b.getAttribute('data-tab'); }; });

    function load() {
      H.api('master.list', { entity: tab.id, q: state.q, page: state.page, pageSize: 25 }).then(function (res) {
        var cols = tab.cols.map(function (c) { return { key: c[0], label: c[1] }; });
        cols.push({ key: 'is_active', label: 'Status', render: function (r) { return String(r.is_active).toUpperCase() === 'TRUE' ? H.badge('Aktif', 'ok') : H.badge('Nonaktif', 'idle'); } });
        if (canWrite) cols.push({ key: '_a', label: 'Aksi', render: function (r) { return '<button class="btn sm" data-edit="' + E(r[Object.keys(r)[0]]) + '">Ubah</button>'; } });
        var host = document.getElementById('list'); if (!host) return;
        host.innerHTML = H.table(cols, res.rows, H.empty('Belum ada data', canWrite ? 'Klik Tambah untuk membuat data pertama.' : 'Data belum tersedia.')) + H.pager(res);
        host.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { state.page = Number(b.getAttribute('data-page')); load(); }; });
        host.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { openForm(res.rows.filter(function (r) { return r[Object.keys(r)[0]] === b.getAttribute('data-edit'); })[0]); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    function openForm(row) {
      var pk = row && Object.keys(row)[0];
      var fields = tab.fields(ctx).map(function (f) { var c = JSON.parse(JSON.stringify(f)); c.value = row ? row[f.name] : (f.name === 'is_active' ? true : ''); return c; });
      H.formDialog(row ? 'Ubah ' + tab.label : 'Tambah ' + tab.label, fields, function (data) {
        var p = row ? H.api('master.update', { entity: tab.id, id: row[pk], data: data }) : H.api('master.create', { entity: tab.id, data: data });
        return p.then(function () { H.toast('Tersimpan.', 'ok'); load(); });
      });
    }
    H.api('master.list', { entity: 'category', pageSize: 100 }).then(function (r) { ctx.categories = r.rows; }).catch(function () {});
    document.getElementById('q').oninput = H.debounce(function (e) { state.q = e.target.value; state.page = 1; load(); }, 300);
    var add = document.getElementById('addBtn'); if (add) add.onclick = function () { openForm(null); };
    load();
  };
})(window.HDE);
