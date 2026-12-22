(function (H) {
  var E = H.esc;
  var STATUSES = ['RECEIVED', 'VALIDATED', 'CONFIRMED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];
  var PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
  var PAY = ['UNPAID', 'DP_PAID', 'SETTLING', 'PAID'], STAGE = ['WAITING_CONFIRMATION', 'ON_GOING', 'READY_FOR_QC', 'COMPLETED'];
  function vendorOpts(vendors) { return H.options(vendors.map(function (v) { return { value: v.vendor_id, label: v.vendor_name }; }), 'Tidak dicatat'); }
  // Vendor tracking fields shared by the order form (per item) and the item edit dialog.
  function itemTrackFields(vendors, it) {
    it = it || {};
    return [{ name: 'vendor_id', label: 'Vendor', type: 'select', value: it.vendor_id, options: vendorOpts(vendors) }, { name: 'vendor_pic', label: 'PIC vendor', value: it.vendor_pic },
      { name: 'vendor_payment_status', label: 'Status PO ke vendor', type: 'select', value: it.vendor_payment_status, options: H.options(PAY, 'Tidak dicatat') },
      { name: 'vendor_stage', label: 'Tahap PO', type: 'select', value: it.vendor_stage, options: H.options(STAGE, 'Tidak dicatat') },
      { name: 'target_assembly', label: 'Deadline ready QC', type: 'date', value: String(it.target_assembly || '').slice(0, 10) }, { name: 'notes', label: 'Hasil follow up / catatan', type: 'textarea', value: it.notes }];
  }
  var ASSEMBLY = ['INTERNAL', 'VENDOR', 'NONE', 'CONFIGURATION'];
  // Display hint only. The server validates every transition.
  var NEXT = { RECEIVED: ['VALIDATED'], VALIDATED: ['CONFIRMED'], CONFIRMED: ['IN_PROGRESS'], IN_PROGRESS: ['COMPLETED'] };
  var NEXT_LABEL = { VALIDATED: 'Validasi order', CONFIRMED: 'Konfirmasi & buat unit', IN_PROGRESS: 'Mulai proses', COMPLETED: 'Tandai selesai' };

  function unitCols(hideOrder) {
    var cols = [
      { key: 'unit_id', label: 'Unit ID', render: function (u) { return '<a class="nowrap" href="#/units/' + E(u.unit_id) + '"><strong>' + E(u.unit_id) + '</strong></a>'; } },
      { key: 'order_id', label: 'Order', render: function (u) { return '<a class="nowrap" href="#/orders/' + E(u.order_id) + '">' + E(u.order_id) + '</a>'; } },
      { key: 'product_name', label: 'Produk', render: function (u) { return E(u.product_name) + (u.model ? ' <span class="muted">' + E(u.model) + '</span>' : ''); } },
      { key: 'serial_number', label: 'Serial Number', render: function (u) { return u.serial_number ? E(u.serial_number) : '<span class="muted">Belum diisi</span>'; } },
      { key: 'unit_status', label: 'Status', render: function (u) { return H.statusBadge(u.unit_status); } },
      { key: 'assembly_status', label: 'Assembly', render: function (u) { return H.statusBadge(u.assembly_status); } },
      { key: 'qc_status', label: 'QC', render: function (u) { return H.statusBadge(u.qc_status); } },
      { key: 'delivery_status', label: 'Delivery', render: function (u) { return H.statusBadge(u.delivery_status); } },
      { key: '_a', label: 'Aksi', render: function (u) {
        var b = '<button class="btn sm" data-hist="' + E(u.unit_id) + '">Riwayat</button>';
        if (H.canWrite() && u.unit_status !== 'CANCELLED') b = '<button class="btn sm" data-sn="' + E(u.unit_id) + '" data-has="' + (u.serial_number ? 1 : 0) + '">' + (u.serial_number ? 'Ubah SN' : 'Isi SN') + '</button> ' + b;
        return '<div class="row-actions">' + b + '</div>'; } }
    ];
    return hideOrder ? cols.filter(function (c) { return c.key !== 'order_id'; }) : cols;
  }

  function bindUnitActions(root, reload) {
    root.querySelectorAll('[data-sn]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-sn'), has = b.getAttribute('data-has') === '1';
        var fields = [{ name: 'serial_number', label: 'Serial Number', required: true, hint: '3-64 karakter: huruf, angka, - _ . /. Harus unik.' }];
        if (has) fields.push({ name: 'reason', label: 'Alasan perubahan', required: true, type: 'textarea' });
        H.formDialog(has ? 'Ubah Serial Number ' + id : 'Isi Serial Number ' + id, fields, function (d) {
          return H.api('unit.updateSerial', { unit_id: id, serial_number: d.serial_number, reason: d.reason }).then(function () { H.toast('Serial Number tersimpan.', 'ok'); reload(); });
        });
      };
    });
    root.querySelectorAll('[data-hist]').forEach(function (b) {
      b.onclick = function () {
        var m = H.modal('Riwayat ' + b.getAttribute('data-hist'), H.skeleton(4));
        H.api('unit.getHistory', { unit_id: b.getAttribute('data-hist') }).then(function (r) { m.el.innerHTML = H.timeline(r.history); }).catch(function (e) { m.el.innerHTML = H.errorState(e.message); });
      };
    });
  }

  // ---------- Unit list ----------
  H.pages.units = function (el, id, nav, args) {
    if (args && args[0]) return H.pages.unitDetail(el, args[0]);
    var st = { q: '', status: '', page: 1 };
    el.innerHTML = '<div class="page-head"><h1>Unit & Serial Number</h1><p class="muted">Setiap unit memiliki ID dan Serial Number unik</p></div><div class="card"><div class="toolbar">' +
      '<input class="grow" id="q" type="search" placeholder="Cari unit, SN, order, produk…" aria-label="Cari"><select id="st" aria-label="Status unit"><option value="">Semua status</option><option value="PENDING_SERIAL">Pending SN</option><option value="REGISTERED">Registered</option><option value="CANCELLED">Cancelled</option></select></div><div id="list">' + H.skeleton(5) + '</div></div>';
    function load() {
      H.api('unit.list', { q: st.q, unit_status: st.status, page: st.page, pageSize: 25 }).then(function (res) {
        var host = document.getElementById('list'); if (!host) return;
        host.innerHTML = H.table(unitCols(), res.rows, H.empty('Belum ada unit', 'Unit dibuat otomatis saat order dikonfirmasi.')) + H.pager(res);
        host.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
        bindUnitActions(host, load);
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('st').onchange = function (e) { st.status = e.target.value; st.page = 1; load(); };
    load();
  };

  // ---------- Orders ----------
  H.pages.orders = function (el, id, nav, args) {
    if (args[0] === 'new') return orderForm(el);
    if (args[0]) return orderDetail(el, args[0]);
    return orderList(el);
  };

  function orderList(el) {
    var st = { q: '', status: '', page: 1 };
    el.innerHTML = '<div class="page-head"><h1>Order</h1><p class="muted">Seluruh order HDe dan statusnya</p></div><div class="card"><div class="toolbar">' +
      '<input class="grow" id="q" type="search" placeholder="Cari order, PO, SPH, customer…" aria-label="Cari"><select id="st" aria-label="Status order"><option value="">Semua status</option>' + STATUSES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
      (H.canWrite() ? '<a class="btn primary" href="#/orders/new">Order baru</a>' : '') + '</div><div id="list">' + H.skeleton(5) + '</div></div>';
    var cols = [
      { key: 'order_id', label: 'Order', render: function (o) { return '<a href="#/orders/' + E(o.order_id) + '">' + E(o.order_id) + '</a>'; } },
      { key: 'order_date', label: 'Tanggal', render: function (o) { return E(H.fmtDate(o.order_date)); } },
      { key: 'customer_name', label: 'Customer' }, { key: 'po_number', label: 'PO' },
      { key: 'target_delivery', label: 'Target kirim', render: function (o) { return E(H.fmtDate(o.target_delivery)); } },
      { key: 'unit_count', label: 'Unit', render: function (o) { return '<span class="num">' + E(o.unit_count) + '</span>'; } },
      { key: 'priority', label: 'Prioritas', render: function (o) { return H.statusBadge(o.priority); } },
      { key: 'order_status', label: 'Status', render: function (o) { return H.statusBadge(o.order_status); } }
    ];
    function load() {
      H.api('order.list', { q: st.q, status: st.status, page: st.page, pageSize: 25 }).then(function (res) {
        var host = document.getElementById('list'); if (!host) return;
        host.innerHTML = H.table(cols, res.rows, H.empty('Belum ada order', H.canWrite() ? 'Klik Order baru untuk mencatat order pertama.' : 'Order belum tersedia.')) + H.pager(res);
        host.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('st').onchange = function (e) { st.status = e.target.value; st.page = 1; load(); };
    load();
  }

  function orderForm(el) {
    el.innerHTML = '<div class="page-head"><h1>Order baru</h1><p class="muted"><a href="#/orders">← Kembali ke daftar</a></p></div><div id="formHost" class="card">' + H.skeleton(5) + '</div>';
    Promise.all([H.api('master.list', { entity: 'customer', activeOnly: true, pageSize: 100 }), H.api('master.list', { entity: 'product', activeOnly: true, pageSize: 100 }), H.api('master.list', { entity: 'vendor', activeOnly: true, pageSize: 100 })]).then(function (r) {
      var customers = r[0].rows, products = r[1].rows, vendors = r[2].rows;
      if (!customers.length || !products.length) {
        document.getElementById('formHost').innerHTML = H.empty('Master data belum lengkap', 'Tambahkan ' + (!customers.length ? 'customer' : 'produk') + ' di menu Master Data terlebih dahulu.');
        return;
      }
      var head = [
        { name: 'customer_id', label: 'Customer', type: 'select', required: true, options: H.options(customers.map(function (c) { return { value: c.customer_id, label: c.customer_name }; }), 'Pilih customer') },
        { name: 'order_date', label: 'Tanggal order', type: 'date', required: true, value: H.today() }, { name: 'target_delivery', label: 'Target delivery', type: 'date' },
        { name: 'po_number', label: 'No. PO' }, { name: 'project_name', label: 'Nama project' }, { name: 'segment', label: 'Segmen', type: 'select', options: H.options(['B2B', 'B2G'], 'Tidak dicatat') }, { name: 'contract_date', label: 'Tanggal kontrak project', type: 'date' }, { name: 'sph_number', label: 'No. SPH' }, { name: 'order_source', label: 'Sumber order' },
        { name: 'sales_name', label: 'Sales' }, { name: 'admin_sales_name', label: 'Admin Sales' },
        { name: 'priority', label: 'Prioritas', type: 'select', value: 'NORMAL', options: H.options(PRIORITIES) },
        { name: 'notes', label: 'Catatan', type: 'textarea' }
      ];
      var prodOpts = H.options(products.map(function (p) { return { value: p.product_id, label: p.product_name + ' (' + p.model + ')' }; }), 'Pilih produk');
      var rowHtml = '<div class="item-row">' + H.fieldHtml({ name: 'product_id', label: 'Produk', type: 'select', options: prodOpts }, 'it') + H.fieldHtml({ name: 'quantity', label: 'Qty', type: 'number', value: 1 }, 'it') +
        H.fieldHtml({ name: 'assembly_type', label: 'Assembly', type: 'select', options: H.options(ASSEMBLY, 'Sesuai produk') }, 'it') + H.fieldHtml({ name: 'notes', label: 'Hasil follow up / catatan item' }, 'it') + H.fieldHtml({ name: 'vendor_id', label: 'Vendor', type: 'select', options: vendorOpts(vendors) }, 'it') + H.fieldHtml({ name: 'vendor_pic', label: 'PIC vendor' }, 'it') + H.fieldHtml({ name: 'vendor_payment_status', label: 'Status PO ke vendor', type: 'select', options: H.options(PAY, 'Tidak dicatat') }, 'it') + H.fieldHtml({ name: 'vendor_stage', label: 'Tahap PO', type: 'select', options: H.options(STAGE, 'Tidak dicatat') }, 'it') + H.fieldHtml({ name: 'target_assembly', label: 'Deadline ready QC', type: 'date' }, 'it') + '<button type="button" class="btn sm danger" data-rm>Hapus</button></div>';
      document.getElementById('formHost').innerHTML = '<form id="of" novalidate><h2>Informasi order</h2><div class="form-grid">' + head.map(function (f) { return H.fieldHtml(f, 'oh'); }).join('') + '</div>' +
        '<h2>Item order</h2><div id="items">' + rowHtml + '</div><p><button type="button" class="btn" id="addRow">Tambah item</button></p><div class="err" id="ofErr" role="alert"></div>' +
        '<p class="actions"><a class="btn" href="#/orders">Batal</a><button class="btn primary" type="submit">Simpan order</button></p></form>';
      var items = document.getElementById('items');
      function bindRm() { items.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { if (items.children.length > 1) b.closest('.item-row').remove(); }; }); }
      bindRm();
      document.getElementById('addRow').onclick = function () { items.insertAdjacentHTML('beforeend', rowHtml); bindRm(); };
      document.getElementById('of').onsubmit = function (ev) {
        ev.preventDefault();
        var err = document.getElementById('ofErr'), btn = ev.target.querySelector('.primary');
        var data = H.readFields(ev.target, head);
        data.items = [].map.call(items.querySelectorAll('.item-row'), function (row) {
          var o = {}; ['product_id', 'quantity', 'assembly_type', 'notes', 'vendor_id', 'vendor_pic', 'vendor_payment_status', 'vendor_stage', 'target_assembly'].forEach(function (n) { o[n] = row.querySelector('[name="' + n + '"]').value.trim(); }); return o;
        });
        if (!data.customer_id || !data.order_date) { err.textContent = 'Customer dan tanggal order wajib diisi.'; return; }
        if (data.items.some(function (i) { return !i.product_id || !(Number(i.quantity) > 0); })) { err.textContent = 'Setiap item harus memiliki produk dan quantity lebih dari 0.'; return; }
        err.textContent = ''; btn.disabled = true;
        H.api('order.create', data).then(function (r) { H.toast('Order ' + r.order.order_id + ' dibuat.', 'ok'); location.hash = '#/orders/' + r.order.order_id; })
          .catch(function (e) { err.textContent = e.message; btn.disabled = false; });
      };
    }).catch(function (e) { document.getElementById('formHost').innerHTML = H.errorState(e.message); });
  }

  function vendorName(d, i) { var v = (d.vendors || []).filter(function (x) { return x.vendor_id === i.vendor_id; })[0]; return v ? v.vendor_name : (i.vendor_id || '-'); }

  function bindItemActions(root, d, reload) {
    var byId = {}; d.items.forEach(function (i) { byId[i.item_id] = i; });
    root.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () {
      var it = byId[b.getAttribute('data-edit')];
      H.api('master.list', { entity: 'vendor', activeOnly: true, pageSize: 100 }).then(function (r) {
        H.formDialog('Ubah vendor & tracking item', itemTrackFields(r.rows, it), function (v) {
          v.item_id = it.item_id; return H.api('order.updateItem', v).then(function () { H.toast('Item diperbarui.', 'ok'); reload(); });
        }, 'Simpan');
      }).catch(function (e) { H.toast(e.message, 'bad'); });
    }; });
    root.querySelectorAll('[data-sns]').forEach(function (b) { b.onclick = function () {
      var it = byId[b.getAttribute('data-sns')], free = d.units.filter(function (u) { return u.item_id === it.item_id && !u.serial_number && u.unit_status !== 'CANCELLED'; }).length;
      if (!free) { H.toast(d.units.some(function (u) { return u.item_id === it.item_id; }) ? 'Semua unit item ini sudah punya Serial Number.' : 'Unit belum dibuat. Konfirmasi order dulu.', 'bad'); return; }
      H.formDialog('Isi Serial Number massal (' + free + ' unit belum ber-SN)', [
        { name: 'prefix', label: 'Awalan', hint: 'Mode rentang. Contoh: HDE-AIO-' }, { name: 'start', label: 'Nomor awal', hint: 'Contoh: 001 (nol di depan dipertahankan)' }, { name: 'end', label: 'Nomor akhir', hint: 'Contoh: 005' }, { name: 'suffix', label: 'Akhiran (opsional)' },
        { name: 'list', label: 'Atau tempel daftar SN', type: 'textarea', hint: 'Satu SN per baris atau dipisah koma. Jika diisi, mode rentang diabaikan.' }],
        function (v) {
          var sns;
          if (v.list && v.list.trim()) sns = v.list.split(/[\n,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
          else {
            if (!/^\d+$/.test(v.start || '') || !/^\d+$/.test(v.end || '')) return Promise.reject(new Error('Isi nomor awal dan akhir (angka) atau tempel daftar SN.'));
            var a = v.start.length, n0 = parseInt(v.start, 10), n1 = parseInt(v.end, 10);
            if (n1 < n0 || n1 - n0 > 999) return Promise.reject(new Error('Rentang tidak valid (maksimal 1000 nomor).'));
            sns = []; for (var n = n0; n <= n1; n++) { var t = String(n); while (t.length < a) t = '0' + t; sns.push((v.prefix || '') + t + (v.suffix || '')); }
          }
          return H.api('unit.assignSerials', { item_id: it.item_id, serials: sns }).then(function (r) { H.toast(r.assigned + ' Serial Number tersimpan.', 'ok'); reload(); });
        }, 'Simpan SN');
    }; });
    root.querySelectorAll('[data-rdy]').forEach(function (b) { b.onclick = function () {
      var it = byId[b.getAttribute('data-rdy')];
      H.api('master.list', { entity: 'pic', activeOnly: true, pageSize: 100 }).then(function (r) {
        if (!r.rows.length) { H.toast('Tambahkan PIC di Master Data terlebih dahulu.', 'bad'); return; }
        H.formDialog('Tandai semua unit siap QC', [{ name: 'pic_id', label: 'PIC assembly / vendor', type: 'select', required: true, options: H.options(r.rows.map(function (x) { return { value: x.pic_id, label: x.pic_name }; }), 'Pilih PIC') },
          { name: 'date', label: 'Tanggal selesai', type: 'date', required: true, value: H.today(), hint: 'Assembly semua unit item ini dianggap selesai pada tanggal ini dan Tahap PO menjadi Siap QC.' }],
          function (v) { v.item_id = it.item_id; return H.api('assembly.readyForQc', v).then(function (x) { H.toast(x.units + ' unit siap QC.', 'ok'); reload(); }); }, 'Tandai siap QC');
      }).catch(function (e) { H.toast(e.message, 'bad'); });
    }; });
  }

  function orderDetail(el, orderId) {
    var tab = 'overview';
    el.innerHTML = '<div class="page-head"><p class="muted"><a href="#/orders">← Daftar order</a></p><h1>' + E(orderId) + '</h1></div><div id="od" class="card">' + H.skeleton(6) + '</div>';
    function changeStatus(to, o, d) {
      var needReason = to === 'CANCELLED' || to === 'ON_HOLD';
      var run = function (reason) { return H.api('order.updateStatus', { order_id: o.order_id, status: to, reason: reason }).then(function () { H.toast('Status diperbarui.', 'ok'); load(); }); };
      if (needReason) H.formDialog('Alasan perubahan status', [{ name: 'reason', label: 'Alasan', type: 'textarea', required: true }], function (f) { return run(f.reason); });
      else H.confirmBox('Ubah status order ke ' + H.label(to) + '?').then(function (ok) { if (ok) run('').catch(function (e) { H.toast(e.message, 'bad'); }); });
    }
    function render(d) {
      var o = d.order, host = document.getElementById('od'); if (!host) return;
      var actions = '';
      if (H.canWrite()) {
        if (o.order_status === 'ON_HOLD') {
          var held = d.activity.filter(function (a) { return a.field_name === 'order_status' && a.new_value === 'ON_HOLD'; })[0];
          if (held && held.old_value) actions += '<button class="btn primary" data-to="' + E(held.old_value) + '">Lanjutkan ke ' + E(H.label(held.old_value)) + '</button>';
        }
        (NEXT[o.order_status] || []).forEach(function (n) { actions += '<button class="btn primary" data-to="' + n + '">' + E(NEXT_LABEL[n]) + '</button>'; });
        if (['RECEIVED', 'VALIDATED', 'CONFIRMED', 'IN_PROGRESS'].indexOf(o.order_status) >= 0) actions += '<button class="btn" data-to="ON_HOLD">Tahan</button>';
        if (['COMPLETED', 'CANCELLED'].indexOf(o.order_status) < 0) actions += '<button class="btn danger" data-to="CANCELLED">Batalkan</button>';
      }
      var tabs = [['overview', 'Ringkasan'], ['items', 'Item (' + d.items.length + ')'], ['units', 'Unit (' + d.units.length + ')'], ['assembly', 'Assembly'], ['qc', 'QC'], ['delivery', 'Delivery'], ['docs', 'Dokumen'], ['history', 'Riwayat']];
      host.innerHTML = '<div class="toolbar"><div class="grow">' + H.statusBadge(o.order_status) + ' ' + H.statusBadge(o.priority) + '</div>' + actions + '</div>' +
        '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === tab) + '" data-tab="' + t[0] + '">' + E(t[1]) + '</button>'; }).join('') + '</div><div id="tabBody"></div>';
      host.querySelectorAll('[data-to]').forEach(function (b) { b.onclick = function () { changeStatus(b.getAttribute('data-to'), o, d); }; });
      host.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { tab = b.getAttribute('data-tab'); render(d); }; });
      var body = document.getElementById('tabBody');
      if (tab === 'overview') {
        var kv = [['Customer', d.customer ? d.customer.customer_name : o.customer_id], ['Tanggal order', H.fmtDate(o.order_date)], ['Target delivery', H.fmtDate(o.target_delivery)], ['No. PO', o.po_number || '-'], ['Nama project', o.project_name || '-'], ['Segmen', o.segment || '-'], ['Tanggal kontrak', H.fmtDate(o.contract_date)], ['No. SPH', o.sph_number || '-'],
          ['Sumber order', o.order_source || '-'], ['Sales', o.sales_name || '-'], ['Admin Sales', o.admin_sales_name || '-'], ['Dibuat oleh', o.created_by], ['Catatan', o.notes || '-']];
        body.innerHTML = '<dl class="kv">' + kv.map(function (r) { return '<dt>' + E(r[0]) + '</dt><dd>' + E(r[1]) + '</dd>'; }).join('') + '</dl>';
      } else if (tab === 'items') {
        body.innerHTML = H.table([{ key: 'item_id', label: 'Item' }, { key: 'product_name_snapshot', label: 'Produk' }, { key: 'model', label: 'Model' },
          { key: 'quantity', label: 'Qty', render: function (i) { return '<span class="num">' + E(i.quantity) + '</span>'; } }, { key: 'assembly_type', label: 'Assembly' },
          { key: 'vendor_id', label: 'Vendor', render: function (i) { return E(vendorName(d, i)) + (i.vendor_pic ? '<br><small class="muted">PIC ' + E(i.vendor_pic) + '</small>' : ''); } },
          { key: 'vendor_payment_status', label: 'Status PO', render: function (i) { return i.vendor_payment_status ? H.statusBadge(i.vendor_payment_status) : '<span class="muted">-</span>'; } },
          { key: 'vendor_stage', label: 'Tahap PO', render: function (i) { return i.vendor_stage ? H.statusBadge(i.vendor_stage) : '<span class="muted">-</span>'; } },
          { key: 'target_assembly', label: 'Deadline ready QC', render: function (i) { return E(H.fmtDate(i.target_assembly)); } },
          { key: 'item_status', label: 'Status', render: function (i) { return H.statusBadge(i.item_status); } },
          { key: '_a', label: 'Aksi', render: function (i) { return H.canWrite() && i.item_status !== 'CANCELLED' ? '<div class="row-actions"><button class="btn sm" data-edit="' + E(i.item_id) + '">Ubah</button><button class="btn sm" data-sns="' + E(i.item_id) + '">Isi SN massal</button><button class="btn sm" data-rdy="' + E(i.item_id) + '">Siap QC</button></div>' : ''; } }], d.items);
        bindItemActions(body, d, load);
      } else if (tab === 'units') {
        body.innerHTML = H.table(unitCols(true), d.units, H.empty('Belum ada unit', 'Unit dibuat otomatis saat order dikonfirmasi.'));
        bindUnitActions(body, load);
      } else if (tab === 'docs') {
        H.docsPanel(body, 'ORDER', o.order_id, [{ value: 'PO', label: 'Purchase Order (PO)' }, { value: 'SPH', label: 'SPH' }, { value: 'OTHER', label: 'Dokumen lain' }]);
      } else if (tab === 'assembly' || tab === 'qc' || tab === 'delivery') {
        var call = { assembly: ['assembly.list', 'Belum ada assembly untuk order ini.'], qc: ['qc.list', 'Belum ada inspeksi QC untuk order ini.'], delivery: ['delivery.list', 'Belum ada pengiriman untuk order ini.'] }[tab];
        body.innerHTML = H.skeleton(3);
        H.api(call[0], { order_id: o.order_id, pageSize: 100 }).then(function (res) {
          var cols = {
            assembly: [{ key: 'unit_id', label: 'Unit' }, { key: 'assembly_type', label: 'Tipe' }, { key: 'pic_name', label: 'PIC' }, { key: 'target_date', label: 'Target', render: function (a) { return E(H.fmtDate(a.target_date)); } }, { key: 'progress_percent', label: 'Progres', render: function (a) { return E(a.progress_percent) + '%'; } }, { key: 'status', label: 'Status', render: function (a) { return H.statusBadge(a.status); } }],
            qc: [{ key: 'qc_id', label: 'QC' }, { key: 'unit_id', label: 'Unit' }, { key: 'inspection_date', label: 'Tanggal', render: function (q) { return E(H.fmtDate(q.inspection_date)); } }, { key: 'qc_result', label: 'Hasil', render: function (q) { return q.qc_result ? H.statusBadge(q.qc_result) : H.badge('Belum selesai', 'warn'); } }],
            delivery: [{ key: 'delivery_number', label: 'Pengiriman' }, { key: 'scheduled_date', label: 'Jadwal', render: function (x) { return E(H.fmtDate(x.scheduled_date)); } }, { key: 'unit_count', label: 'Unit' }, { key: 'delivery_status', label: 'Status', render: function (x) { return H.statusBadge(x.delivery_status); } }]
          }[tab];
          if (document.getElementById('tabBody') === body) body.innerHTML = H.table(cols, res.rows, H.empty('Belum ada data', call[1]));
        }).catch(function (e) { body.innerHTML = H.errorState(e.message); });
      } else {
        body.innerHTML = H.timeline(d.activity);
      }
    }
    function load() {
      H.api('order.getDetail', { order_id: orderId }).then(render).catch(function (e) { var h = document.getElementById('od'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    load();
  }
})(window.HDE);
