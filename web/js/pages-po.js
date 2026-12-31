// PO workspace: list, new PO, and one page per PO covering items, shipments and what waits at Mabel.
(function (H) {
  var E = H.esc, D = H.fmtDate;
  var STAGES = ['WAITING_CONFIRMATION', 'SPK_ISSUED', 'ON_GOING', 'READY_FOR_QC', 'COMPLETED'];
  var STAGE = { WAITING_CONFIRMATION: 'Order ke vendor', SPK_ISSUED: 'SPK turun', ON_GOING: 'Rakit', READY_FOR_QC: 'QC', COMPLETED: 'Siap kirim' };
  var ROUTE = { DIRECT: 'Langsung ke end user', TO_MABEL: 'Transit ke Mabel', FROM_MABEL: 'Dari Mabel ke end user' };
  var STATUS = { RECEIVED: 'Baru', VALIDATED: 'Divalidasi', CONFIRMED: 'Dikonfirmasi', IN_PROGRESS: 'Berjalan', ON_HOLD: 'Ditahan', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan' };
  var SEGMENTS = ['B2G', 'B2B', 'B2C'];
  var CHUNK_QC = 25;

  function listMaster(entity) { return H.api('master.list', { entity: entity, activeOnly: true, pageSize: 100 }).then(function (r) { return r.rows; }); }
  function opt(rows, id, name, blank) { return H.options(rows.map(function (x) { return { value: x[id], label: typeof name === 'function' ? name(x) : x[name] }; }), blank); }
  function statusBadge(s) { return H.badge(STATUS[s] || s, s === 'COMPLETED' ? 'ok' : s === 'CANCELLED' ? 'bad' : s === 'ON_HOLD' ? 'warn' : s === 'RECEIVED' || s === 'VALIDATED' ? 'idle' : 'info'); }
  function backLink() { return '<a href="#/po">← Daftar PO</a>'; }
  function specText(json) {
    try { var o = JSON.parse(json || '{}'); return Object.keys(o).map(function (k) { return k === 'spesifikasi' ? String(o[k]) : k + ': ' + o[k]; }).join(', '); } catch (e) { return ''; }
  }
  /** Same list as the shared timeline, but status codes are shown in the words used elsewhere on this page. */
  function timeline(entries) {
    return H.timeline(entries.map(function (a) {
      if (a.field_name !== 'order_status') return a;
      return Object.assign({}, a, { field_name: 'Status PO', old_value: STATUS[a.old_value] || a.old_value, new_value: STATUS[a.new_value] || a.new_value });
    }));
  }
  function stack(h) { return '<div class="stack">' + h + '</div>'; } // one block per cell so the phone card layout keeps it together
  function nextStage(cur) { var i = STAGES.indexOf(cur); return i + 1 < STAGES.length ? STAGES[i + 1] : ''; }
  function segOpts(blank) { return H.options(SEGMENTS, blank); }

  /* ---------- list ---------- */
  var LIST = { q: '', segment: '', scope: 'open', page: 1 };
  var MABEL = { q: '', page: 1 };

  H.pages.po = function (el, id, nav, args) {
    var a = args[0];
    if (a === 'new') return newPo(el);
    if (a && a !== 'mabel') return detail(el, a);
    var tab = a === 'mabel' ? 'mabel' : 'list', canWrite = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>PO</h1><p class="muted">Satu PO, satu halaman kerja: barang, vendor, pengiriman, bukti terima, dan stok.</p></div>' +
      '<div class="tabs" role="tablist"><button role="tab" aria-selected="' + (tab === 'list') + '" data-tab="">Daftar PO</button><button role="tab" aria-selected="' + (tab === 'mabel') + '" data-tab="mabel">Barang di Mabel</button></div><div id="poBody"></div>';
    el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { location.hash = '#/po' + (b.getAttribute('data-tab') ? '/' + b.getAttribute('data-tab') : ''); }; });
    if (tab === 'list') listTab(document.getElementById('poBody'), canWrite); else mabelTab(document.getElementById('poBody'), canWrite);
  };

  function listTab(host, canWrite) {
    var st = LIST;
    host.innerHTML = '<div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari no. PO, pemesan, proyek, no. PI…" aria-label="Cari PO">' +
      '<select id="fs" aria-label="Segmen"><option value="">Semua segmen</option>' + SEGMENTS.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
      '<select id="fc" aria-label="Status PO"><option value="open">Belum selesai</option><option value="all">Semua</option><option value="COMPLETED">Selesai</option><option value="CANCELLED">Dibatalkan</option></select>' +
      (canWrite ? '<a class="btn primary" href="#/po/new">PO baru</a>' : '') + '</div><div id="list">' + H.skeleton(5) + '</div></div>';
    function load() {
      var p = { q: st.q, segment: st.segment, page: st.page, pageSize: 25 };
      if (st.scope === 'open') p.open = true; else if (st.scope !== 'all') p.status = st.scope;
      H.api('po.list', p).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        var cols = [
          { key: 'po_number', label: 'No. PO', render: function (r) { return stack('<a class="nowrap" href="#/po/' + E(r.order_id) + '"><strong>' + E(r.po_number || r.order_id) + '</strong></a><div class="muted">' + E(D(r.order_date)) + '</div>'); } },
          { key: 'customer_name', label: 'Pemesan', render: function (r) { return stack('<div><span class="clip" title="' + E(r.customer_name) + '">' + E(r.customer_name || '-') + '</span></div>' + (r.project_name ? '<div class="muted"><span class="clip" title="' + E(r.project_name) + '">' + E(r.project_name) + '</span></div>' : '')); } },
          { key: 'segment', label: 'Segmen', render: function (r) { return r.segment ? H.badge(r.segment, 'idle') : '<span class="muted">-</span>'; } },
          { key: 'progress', label: 'Progres', render: function (r) { return stack('<span class="num">Lolos QC ' + r.qc_pass + '/' + r.units_total + '</span> · Diterima <span class="num">' + r.delivered + '</span>' + (r.in_delivery ? ' · Dikirim <span class="num">' + r.in_delivery + '</span>' : '') + (r.at_mabel ? ' · ' + H.badge(r.at_mabel + ' di Mabel', 'warn') : '') + (r.stocked ? ' · Stok <span class="num">' + r.stocked + '</span>' : '')); } },
          { key: 'target_delivery', label: 'Deadline kirim', render: function (r) { return r.target_delivery ? E(D(r.target_delivery)) + (r.late_ship ? ' ' + H.badge('Telat', 'bad') : '') : '<span class="muted">-</span>'; } },
          { key: 'order_status', label: 'Status', render: function (r) { return statusBadge(r.order_status); } }];
        h.innerHTML = H.table(cols, res.rows, H.empty(st.q || st.segment || st.scope !== 'open' ? 'Tidak ada PO yang sesuai' : 'Belum ada PO', canWrite ? 'Klik PO baru untuk mencatat PO pertama: pemesan, nomor PO, lalu barangnya.' : 'PO belum tersedia.')) + H.pager(res);
        h.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').value = st.q; document.getElementById('fs').value = st.segment; document.getElementById('fc').value = st.scope;
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('fs').onchange = function (e) { st.segment = e.target.value; st.page = 1; load(); };
    document.getElementById('fc').onchange = function (e) { st.scope = e.target.value; st.page = 1; load(); };
    load();
  }

  /* ---------- units waiting at Mabel (all POs) ---------- */
  function stockDialog(unitIds, done) {
    H.formDialog('Masukkan ' + unitIds.length + ' unit ke Stok', [
      { name: 'pool', label: 'Kelompok stok', type: 'select', required: true, options: H.options([{ value: 'SALE', label: 'Untuk dijual' }, { value: 'REPLACEMENT', label: 'Pengganti retur' }], 'Pilih kelompok') },
      { name: 'date', label: 'Tanggal masuk', type: 'date', value: H.today() }, { name: 'note', label: 'Catatan (opsional)', hint: 'Kosong: otomatis tertulis asal PO-nya.' }],
      function (v) { return H.api('po.toStock', { unit_ids: unitIds, pool: v.pool, date: v.date, note: v.note }).then(function (r) { H.toast(r.stocked + ' unit masuk stok.', 'ok'); done(); }); }, 'Masukkan ke Stok');
  }

  function mabelTab(host, canWrite) {
    var st = MABEL, picked = {};
    host.innerHTML = '<div class="card"><p class="muted" style="margin-bottom:12px">Unit yang sudah tiba di Mabel lewat pengiriman transit dan menunggu dikirim ke end user. Unit sisa pesanan bisa langsung dimasukkan ke Stok.</p>' +
      '<div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari SN, no. PO, pemesan, barang…" aria-label="Cari">' + (canWrite ? '<button class="btn" id="stk" disabled>Masukkan ke Stok</button>' : '') + '</div><div id="list">' + H.skeleton(4) + '</div></div>';
    function sync() { var b = document.getElementById('stk'); if (b) { var n = Object.keys(picked).length; b.disabled = !n; b.textContent = n ? 'Masukkan ' + n + ' unit ke Stok' : 'Masukkan ke Stok'; } }
    function load() {
      picked = {}; sync();
      H.api('po.listAtMabel', { q: st.q, page: st.page, pageSize: 25 }).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        var cols = [];
        if (canWrite) cols.push({ key: '_c', label: 'Pilih', render: function (r) { return '<input type="checkbox" data-pick="' + E(r.unit_id) + '" aria-label="Pilih ' + E(r.serial_number) + '">'; } });
        cols = cols.concat([{ key: 'serial_number', label: 'Serial Number', render: function (r) { return '<strong class="nowrap">' + E(r.serial_number || '-') + '</strong>'; } },
          { key: 'product_name', label: 'Barang' }, { key: 'po_number', label: 'PO', render: function (r) { return '<a href="#/po/' + E(r.order_id) + '">' + E(r.po_number || r.order_id) + '</a>'; } },
          { key: 'customer_name', label: 'Pemesan' }, { key: 'received_date', label: 'Tiba di Mabel', render: function (r) { return E(D(r.received_date)); } },
          { key: '_a', label: 'Aksi', render: function (r) { return '<a class="btn sm" href="#/po/' + E(r.order_id) + '">Buka PO untuk kirim</a>'; } }]);
        h.innerHTML = H.table(cols, res.rows, H.empty('Tidak ada barang di Mabel', 'Barang muncul di sini setelah pengiriman transit ke Mabel dikonfirmasi tiba.')) + H.pager(res);
        h.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
        h.querySelectorAll('[data-pick]').forEach(function (c) { c.onchange = function () { if (c.checked) picked[c.getAttribute('data-pick')] = true; else delete picked[c.getAttribute('data-pick')]; sync(); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').value = st.q;
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    var b = document.getElementById('stk'); if (b) b.onclick = function () { stockDialog(Object.keys(picked), load); };
    load();
  }

  /* ---------- new PO ---------- */
  function newPo(el) {
    el.innerHTML = '<div class="page-head"><h1>PO baru</h1><p class="muted">' + backLink() + '</p></div><div id="formHost" class="card">' + H.skeleton(5) + '</div>';
    Promise.all([listMaster('customer'), listMaster('product'), listMaster('vendor')]).then(function (r) {
      var customers = r[0], products = r[1], vendors = r[2];
      if (!products.length) { document.getElementById('formHost').innerHTML = H.empty('Produk belum ada', 'Tambahkan produk di Master Data terlebih dahulu.'); return; }
      var head = [
        { name: 'customer_id', label: 'Pemesan (end user)', type: 'select', required: true, options: opt(customers, 'customer_id', 'customer_name', 'Pilih pemesan') },
        { name: 'segment', label: 'Segmen', type: 'select', options: segOpts('Tidak dicatat') }, { name: 'po_number', label: 'No. PO dari pemesan', required: true },
        { name: 'order_date', label: 'Tanggal PO', type: 'date', required: true, value: H.today() }, { name: 'project_name', label: 'Nama proyek' },
        { name: 'pi_number', label: 'No. PI (dari Mabel)' }, { name: 'pi_date', label: 'Tanggal PI', type: 'date' },
        { name: 'target_delivery', label: 'Deadline kirim', type: 'date' }, { name: 'sales_name', label: 'PIC sales' }, { name: 'notes', label: 'Catatan', type: 'textarea' }];
      var prodOpts = opt(products, 'product_id', function (p) { return p.product_name + (p.model ? ' (' + p.model + ')' : ''); }, 'Pilih produk');
      var row = '<div class="po-row">' + H.fieldHtml({ name: 'product_id', label: 'Barang', type: 'select', options: prodOpts }, 'it') + H.fieldHtml({ name: 'spec', label: 'Spek', hint: 'Misalnya ukuran, RAM, atau konfigurasi.' }, 'it') +
        H.fieldHtml({ name: 'qty_customer', label: 'Jumlah dipesan end user', type: 'number', value: 1 }, 'it') + H.fieldHtml({ name: 'quantity', label: 'Jumlah order ke vendor', type: 'number', value: 1, hint: 'Lebihnya dari pesanan jadi stok.' }, 'it') +
        H.fieldHtml({ name: 'vendor_id', label: 'Diambil dari (vendor)', type: 'select', options: opt(vendors, 'vendor_id', 'vendor_name', 'Belum dipilih') }, 'it') + H.fieldHtml({ name: 'vendor_po_number', label: 'No. PO ke vendor' }, 'it') +
        '<p class="muted surplus" aria-live="polite"></p><button type="button" class="btn sm" data-rm>Hapus baris</button></div>';
      document.getElementById('formHost').innerHTML = '<form id="pf" novalidate><h2>Data PO</h2><div class="form-grid po-grid">' + head.map(function (f) { return H.fieldHtml(f, 'oh'); }).join('') + '</div>' +
        '<p class="muted">Dokumen PO, PI, dan PO vendor (opsional) diunggah di halaman PO setelah disimpan.</p>' +
        '<h2>Barang</h2><div id="items">' + row + '</div><p><button type="button" class="btn" id="addRow">Tambah barang</button></p><div class="err" id="pfErr" role="alert"></div>' +
        '<p class="actions"><a class="btn" href="#/po">Batal</a><button class="btn primary" type="submit">Simpan PO</button></p></form>';
      var items = document.getElementById('items');
      function wire(r) {
        var qc = r.querySelector('[name="qty_customer"]'), qv = r.querySelector('[name="quantity"]'), note = r.querySelector('.surplus'), touched = false;
        function upd() { var d = Number(qv.value) - Number(qc.value); note.textContent = d > 0 ? 'Sisa untuk stok: ' + d + ' unit.' : d < 0 ? 'Jumlah order ke vendor tidak boleh kurang dari pesanan end user.' : ''; }
        qc.oninput = function () { if (!touched) qv.value = qc.value; upd(); };
        qv.oninput = function () { touched = true; upd(); };
        r.querySelector('[data-rm]').onclick = function () { if (items.children.length > 1) r.remove(); };
      }
      [].forEach.call(items.children, wire);
      document.getElementById('addRow').onclick = function () { items.insertAdjacentHTML('beforeend', row); wire(items.lastElementChild); };
      document.getElementById('pf').onsubmit = function (ev) {
        ev.preventDefault();
        var err = document.getElementById('pfErr'), btn = ev.target.querySelector('.primary'), data = H.readFields(ev.target, head);
        data.items = [].map.call(items.querySelectorAll('.po-row'), function (rw) {
          var o = {}; ['product_id', 'qty_customer', 'quantity', 'vendor_id', 'vendor_po_number'].forEach(function (n) { o[n] = rw.querySelector('[name="' + n + '"]').value.trim(); });
          var sp = rw.querySelector('[name="spec"]').value.trim(); if (sp) o.specification = { spesifikasi: sp };
          return o;
        });
        if (!data.customer_id || !data.po_number) { err.textContent = 'Pemesan dan No. PO wajib diisi.'; return; }
        if (data.items.some(function (i) { return !i.product_id || !(Number(i.qty_customer) > 0) || !(Number(i.quantity) >= Number(i.qty_customer)); })) { err.textContent = 'Setiap barang harus punya produk, dan jumlah order ke vendor tidak boleh kurang dari pesanan end user.'; return; }
        err.textContent = ''; btn.disabled = true;
        H.api('po.create', data).then(function (r) { H.toast('PO dibuat.', 'ok'); location.hash = '#/po/' + r.order_id; }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
      };
    }).catch(function (e) { document.getElementById('formHost').innerHTML = H.errorState(e.message); });
  }

  /* ---------- one PO ---------- */
  function detail(el, orderId) {
    var canWrite = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>PO</h1><p class="muted">' + backLink() + '</p></div><div id="poHost">' + H.skeleton(6) + '</div>';
    function reload() { return H.api('po.get', { order_id: orderId }).then(render).catch(function (e) { var h = document.getElementById('poHost'); if (h) h.innerHTML = H.errorState(e.message) + '<p><button class="btn" id="retry">Coba lagi</button></p>'; var r = document.getElementById('retry'); if (r) r.onclick = reload; }); }
    // Someone else saved first: refresh the page behind the dialog so the newest data is already there when it closes.
    function act(p) { return p.then(function (r) { return reload().then(function () { return r; }); }, function (e) { if (e && e.code === 'CONFLICT') reload(); throw e; }); }

    function render(d) {
      var host = document.getElementById('poHost'); if (!host) return;
      var o = d.order, c = d.customer || {}, open = ['CONFIRMED', 'IN_PROGRESS', 'RECEIVED', 'VALIDATED'].indexOf(o.order_status) >= 0, can = canWrite && open;
      var totals = d.items.reduce(function (t, i) { ['units_total', 'delivered', 'stocked', 'at_mabel'].forEach(function (k) { t[k] += i[k]; }); return t; }, { units_total: 0, delivered: 0, stocked: 0, at_mabel: 0 });
      var canFinish = can && totals.units_total > 0 && totals.delivered + totals.stocked === totals.units_total;
      host.innerHTML =
        '<div class="card"><div class="po-head"><div><h2 style="margin-bottom:4px">PO ' + E(o.po_number || o.order_id) + ' ' + statusBadge(o.order_status) + '</h2><p class="muted">' + E(c.customer_name || '-') + (o.segment ? ' · ' + E(o.segment) : '') + (o.project_name ? ' · ' + E(o.project_name) : '') + '</p></div>' +
        '<div class="row-actions">' + (can ? '<button class="btn" id="editPo">Ubah data PO</button><button class="btn danger" id="cancelPo">Batalkan PO</button>' : '') + (canFinish ? '<button class="btn primary" id="finishPo">Tandai PO selesai</button>' : '') + '</div></div>' +
        '<dl class="kv"><dt>Tanggal PO</dt><dd>' + E(D(o.order_date)) + '</dd><dt>No. PI</dt><dd>' + (o.pi_number ? E(o.pi_number) + (o.pi_date ? ' (' + E(D(o.pi_date)) + ')' : '') : '<span class="muted">belum diisi</span>') + '</dd>' +
        '<dt>Deadline kirim</dt><dd>' + (o.target_delivery ? E(D(o.target_delivery)) : '<span class="muted">belum diisi</span>') + '</dd><dt>PIC sales</dt><dd>' + (o.sales_name ? E(o.sales_name) : '<span class="muted">belum diisi</span>') + '</dd>' +
        (o.notes ? '<dt>Catatan</dt><dd>' + E(o.notes) + '</dd>' : '') + '</dl>' +
        (o.order_status === 'CANCELLED' ? '<div class="banner warn" role="status">PO ini dibatalkan. Alasannya ada di riwayat.</div>' : '') +
        (canWrite ? '' : '<p class="muted">Anda hanya dapat melihat PO ini.</p>') + '</div>' +
        '<details class="card fold"><summary><h2>Dokumen PO <span class="muted">(PO, PI, PO vendor: opsional)</span></h2></summary><div id="docsHost"></div></details>' +
        '<div class="card"><div class="po-head"><h2>Barang</h2>' + (can ? '<button class="btn" id="addItem">Tambah barang</button>' : '') + '</div>' + (d.items.length ? d.items.map(function (i) { return itemCard(i, can); }).join('') : H.empty('Belum ada barang', 'Klik Tambah barang.')) + '</div>' +
        '<div class="card"><div class="po-head"><h2>Pengiriman</h2>' + (can ? '<button class="btn primary" id="newShip">Pengiriman baru</button>' : '') + '</div><div id="shipHost"></div></div>' +
        (d.at_mabel ? '<div class="card"><h2>Menunggu di Mabel (' + d.at_mabel + ' unit)</h2><div id="mabelHost">' + H.skeleton(3) + '</div></div>' : '') +
        '<div class="card"><h2>Riwayat</h2>' + timeline(d.activity) + '</div>';
      H.docsPanel(document.getElementById('docsHost'), 'ORDER', o.order_id, [{ value: 'PO', label: 'PO dari pemesan' }, { value: 'PI', label: 'PI (Proforma Invoice)' }, { value: 'VENDOR_PO', label: 'PO ke vendor' }, { value: 'SPH', label: 'SPH' }, { value: 'OTHER', label: 'Lainnya' }]);
      shipTable(d, can);
      if (d.at_mabel) mabelBlock(d, can);
      bindHeader(d, can); bindItems(d);
    }

    function itemCard(i, can) {
      var cancelled = i.item_status === 'CANCELLED', stage = STAGES.indexOf(i.vendor_stage), nxt = nextStage(i.vendor_stage || '');
      var live = can && !cancelled;
      var snLeft = i.units_total - i.sn_filled, toAssemble = i.units_total - i.assembled;
      var pendingQc = i.units_total - i.qc_pass - i.stocked;
      return '<div class="po-item" data-item="' + E(i.item_id) + '"><div class="po-head"><div><strong>' + E(i.product_name_snapshot) + '</strong> <span class="muted">' + E(i.model || '') + '</span>' + (specText(i.specification_json) ? '<div class="muted">Spek: ' + E(specText(i.specification_json)) + '</div>' : '') + '</div>' + (cancelled ? H.badge('Dibatalkan', 'bad') : '') + '</div>' +
        '<p class="counts"><span>Pesanan end user <strong class="num">' + i.qty_customer + '</strong></span><span>Order ke vendor <strong class="num">' + i.qty_vendor + '</strong></span>' + (i.surplus > 0 ? '<span>Sisa untuk stok <strong class="num">' + i.surplus + '</strong></span>' : '') + '</p>' +
        '<p class="muted">Diambil dari: ' + (i.vendor_name ? E(i.vendor_name) : 'belum dipilih') + ' · No. PO vendor: ' + (i.vendor_po_number ? E(i.vendor_po_number) : 'belum diisi') + '</p>' +
        '<ol class="stage" aria-label="Tahap di vendor">' + STAGES.map(function (s, n) { return '<li class="' + (n < stage ? 'done' : n === stage ? 'now' : '') + '"' + (n === stage ? ' aria-current="step"' : '') + '>' + E(STAGE[s]) + '</li>'; }).join('') + '</ol>' +
        '<p class="counts"><span>SN terisi <strong class="num">' + i.sn_filled + '/' + i.units_total + '</strong></span><span>Lolos QC <strong class="num">' + i.qc_pass + '/' + i.units_total + '</strong></span><span>Dalam pengiriman <strong class="num">' + i.in_delivery + '</strong></span><span>Diterima <strong class="num">' + i.delivered + '</strong></span>' + (i.at_mabel ? '<span>Di Mabel <strong class="num">' + i.at_mabel + '</strong></span>' : '') + (i.stocked ? '<span>Masuk stok <strong class="num">' + i.stocked + '</strong></span>' : '') + '</p>' +
        '<p>' + (i.notes ? '<strong>Catatan / kendala:</strong> ' + E(i.notes) : '<span class="muted">Belum ada catatan atau kendala.</span>') + '</p>' +
        (live ? '<div class="row-actions">' + (nxt ? '<button class="btn" data-next="' + E(nxt) + '">' + (stage < 0 ? 'Mulai tahap: ' : 'Tahap berikutnya: ') + E(STAGE[nxt]) + '</button>' : '') + (snLeft > 0 ? '<button class="btn" data-sn>Isi SN (' + snLeft + ')</button>' : '') + (toAssemble > 0 ? '<button class="btn" data-ready>Siap QC</button>' : '') + (pendingQc > 0 ? '<button class="btn" data-qc>QC lulus</button>' : '') + '<button class="btn" data-edit>Ubah</button></div>' : '') + '</div>';
    }

    function shipTable(d, can) {
      var h = document.getElementById('shipHost');
      var cols = [{ key: 'delivery_number', label: 'Pengiriman', render: function (r) { return stack('<strong class="nowrap">' + E(r.delivery_number) + '</strong><div class="muted">' + E(ROUTE[r.route] || r.route) + '</div>'); } },
        { key: 'unit_count', label: 'Unit', render: function (r) { return stack('<strong class="num">' + r.unit_count + ' unit</strong>' + (r.serials.length ? '<div class="muted"><span class="clip" title="' + E(r.serials.join(', ')) + '">' + E(r.serials.slice(0, 3).join(', ')) + (r.serials.length > 3 ? '…' : '') + '</span></div>' : '')); } },
        { key: 'receiver_name', label: 'Penerima', render: function (r) { return E(r.receiver_name || '-'); } },
        { key: 'courier', label: 'Ekspedisi / resi', render: function (r) { return stack(r.courier || r.tracking_number ? E(r.courier || '-') + '<div class="muted">' + E(r.tracking_number || 'belum ada resi') + '</div>' : '<span class="muted">-</span>'); } },
        { key: 'dates', label: 'Tanggal', render: function (r) { return stack(r.received_date ? 'Diterima ' + E(D(r.received_date)) : r.actual_ship_date ? 'Dikirim ' + E(D(r.actual_ship_date)) + (r.estimated_arrival ? '<div class="muted">Estimasi tiba ' + E(D(r.estimated_arrival)) + '</div>' : '') : 'Jadwal ' + E(D(r.scheduled_date))); } },
        { key: 'delivery_status', label: 'Status', render: function (r) { return H.statusBadge(r.delivery_status); } },
        { key: '_a', label: 'Aksi', render: function (r) { return '<div class="row-actions" data-ship="' + E(r.delivery_id) + '">' + shipActions(r, can) + '</div>'; } }];
      h.innerHTML = H.table(cols, d.deliveries, H.empty('Belum ada pengiriman', can ? 'Klik Pengiriman baru setelah ada unit yang lolos QC.' : 'Belum ada pengiriman.'));
      var byId = {}; d.deliveries.forEach(function (x) { byId[x.delivery_id] = x; });
      h.querySelectorAll('[data-ship]').forEach(function (box) {
        var dl = byId[box.getAttribute('data-ship')];
        box.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { shipAction(b.getAttribute('data-a'), dl, d); }; });
      });
      var ns = document.getElementById('newShip'); if (ns) ns.onclick = function () { shipmentDialog(d, 'DIRECT', []); };
    }
    function shipActions(r, can) {
      var s = r.delivery_status, out = '<button class="btn sm" data-a="docs">Bukti & dokumen</button>';
      if (!can) return out;
      if (s === 'PREPARATION') out = '<button class="btn sm" data-a="ready">Siap kirim</button>' + out;
      if (s === 'READY') out = '<button class="btn sm primary" data-a="ship">Tandai dikirim</button><button class="btn sm" data-a="cancel">Batalkan</button>' + out;
      if (s === 'SHIPPED' || s === 'IN_TRANSIT') out = '<button class="btn sm primary" data-a="receive">' + (r.route === 'TO_MABEL' ? 'Konfirmasi tiba di Mabel' : 'Konfirmasi diterima') + '</button><button class="btn sm" data-a="fail">Gagal kirim</button>' + out;
      return out;
    }
    function shipAction(a, dl, d) {
      var id = dl.delivery_id;
      if (a === 'docs') { var m = H.modal('Bukti & dokumen ' + dl.delivery_number, '<div id="dlDocs"></div>'); H.docsPanel(m.el.querySelector('#dlDocs'), 'DELIVERY', id, [{ value: 'EVIDENCE', label: 'Bukti terima / foto' }, { value: 'BAST', label: 'BAST' }, { value: 'SURAT_JALAN', label: 'Surat jalan' }, { value: 'OTHER', label: 'Lainnya' }]); return; }
      if (a === 'ready') { act(H.api('delivery.updateStatus', { delivery_id: id, status: 'READY' })).then(function () { H.toast('Pengiriman siap dikirim.', 'ok'); }).catch(function (e) { H.toast(e.message, 'bad'); }); return; }
      if (a === 'ship') {
        H.formDialog('Tandai ' + dl.delivery_number + ' dikirim', [{ name: 'actual_ship_date', label: 'Tanggal kirim', type: 'date', required: true, value: H.today() }, { name: 'courier', label: 'Ekspedisi', value: dl.courier }, { name: 'tracking_number', label: 'No. resi', value: dl.tracking_number },
          { name: 'estimated_arrival', label: 'Estimasi tiba', type: 'date', value: String(dl.estimated_arrival || '').slice(0, 10) }, { name: 'sender_name', label: 'PIC pengirim', value: dl.sender_name }],
          function (v) { return act(H.api('delivery.updateStatus', Object.assign({ delivery_id: id, status: 'SHIPPED' }, v))).then(function () { H.toast('Pengiriman ditandai dikirim.', 'ok'); }); }, 'Simpan');
        return;
      }
      if (a === 'receive') {
        var toMabel = dl.route === 'TO_MABEL';
        H.formDialog(toMabel ? 'Konfirmasi tiba di Mabel' : 'Konfirmasi diterima end user', [{ name: 'received_date', label: 'Tanggal terima', type: 'date', required: true, value: H.today() },
          { name: 'receiver_name', label: toMabel ? 'Diterima oleh (Mabel)' : 'Nama penerima', required: true, value: dl.receiver_name }, { name: 'bast_number', label: 'No. BAST (opsional)' }],
          function (v) { return act(H.api('delivery.confirmReceived', Object.assign({ delivery_id: id }, v))).then(function () { H.toast(toMabel ? 'Unit tercatat di Mabel.' : 'Penerimaan dicatat. Unggah bukti lewat tombol Bukti & dokumen.', 'ok'); }); }, 'Konfirmasi');
        return;
      }
      if (a === 'cancel' || a === 'fail') {
        H.formDialog(a === 'cancel' ? 'Batalkan ' + dl.delivery_number : 'Tandai ' + dl.delivery_number + ' gagal kirim', [{ name: 'reason', label: 'Alasan', type: 'textarea', required: true, hint: 'Unitnya kembali bisa dikirim ulang.' }],
          function (v) { return act(H.api('delivery.updateStatus', { delivery_id: id, status: a === 'cancel' ? 'CANCELLED' : 'FAILED', reason: v.reason })).then(function () { H.toast('Pengiriman diperbarui.', 'ok'); }); }, 'Simpan');
      }
    }

    function shipmentDialog(d, route0, preselected) {
      var o = d.order;
      var m = H.modal('Pengiriman baru', '<form novalidate>' +
        H.fieldHtml({ name: 'route', label: 'Rute', type: 'select', value: route0, options: H.options(Object.keys(ROUTE).map(function (k) { return { value: k, label: ROUTE[k] }; })) }, 'sh') +
        '<div class="field"><label>Unit yang dikirim *</label><div id="shUnits" class="pick-list">' + H.skeleton(2) + '</div></div>' +
        H.fieldHtml({ name: 'receiver_name', label: 'Nama penerima', hint: 'Orang yang menerima barang di tujuan.' }, 'sh') +
        H.fieldHtml({ name: 'delivery_address', label: 'Alamat tujuan *', type: 'textarea', value: (d.customer || {}).address || '', hint: (d.customer || {}).address ? 'Diisi dari alamat pemesan di Master Data. Ubah bila dikirim ke lokasi lain.' : 'Alamat pemesan di Master Data kosong, isi alamat tujuan di sini.' }, 'sh') +
        H.fieldHtml({ name: 'scheduled_date', label: 'Tanggal jadwal kirim', type: 'date', value: H.today() }, 'sh') + H.fieldHtml({ name: 'courier', label: 'Ekspedisi' }, 'sh') + H.fieldHtml({ name: 'sender_name', label: 'PIC pengirim' }, 'sh') +
        '<div class="err" role="alert" id="shErr"></div><p class="actions"><button type="button" class="btn" data-close>Batal</button><button class="btn primary" type="submit">Buat pengiriman</button></p></form>');
      var form = m.el.querySelector('form'), box = m.el.querySelector('#shUnits'), err = m.el.querySelector('#shErr');
      function loadUnits() {
        var route = form.querySelector('[name="route"]').value;
        box.innerHTML = H.skeleton(2);
        form.querySelector('[name="delivery_address"]').closest('.field').hidden = route === 'TO_MABEL';
        H.api('delivery.getEligibleUnits', { order_id: o.order_id, route: route }).then(function (us) {
          if (!us.length) { box.innerHTML = '<p class="muted">' + (route === 'FROM_MABEL' ? 'Belum ada unit di Mabel untuk PO ini.' : 'Belum ada unit yang lolos QC dan siap dikirim.') + '</p>'; return; }
          box.innerHTML = '<label class="check"><input type="checkbox" id="shAll"> Pilih semua (' + us.length + ')</label>' + us.map(function (u) { return '<label class="check"><input type="checkbox" data-u="' + E(u.unit_id) + '"' + (preselected.indexOf(u.unit_id) >= 0 ? ' checked' : '') + '> ' + E(u.serial_number || u.unit_id) + ' <span class="muted">' + E(u.product_name) + '</span></label>'; }).join('');
          box.querySelector('#shAll').onchange = function (e) { box.querySelectorAll('[data-u]').forEach(function (c) { c.checked = e.target.checked; }); };
        }).catch(function (e) { box.innerHTML = H.errorState(e.message); });
      }
      form.querySelector('[name="route"]').onchange = function () { preselected = []; loadUnits(); };
      loadUnits();
      form.onsubmit = function (ev) {
        ev.preventDefault();
        var ids = [].map.call(box.querySelectorAll('[data-u]:checked'), function (c) { return c.getAttribute('data-u'); });
        if (!ids.length) { err.textContent = 'Pilih minimal satu unit.'; return; }
        var p = { order_id: o.order_id, unit_ids: ids }; ['route', 'receiver_name', 'delivery_address', 'scheduled_date', 'courier', 'sender_name'].forEach(function (n) { p[n] = form.querySelector('[name="' + n + '"]').value.trim(); });
        var btn = form.querySelector('.primary'); btn.disabled = true; err.textContent = '';
        H.api('delivery.create', p).then(function (dl) {
          return H.api('delivery.updateStatus', { delivery_id: dl.delivery_id, status: 'READY' }).catch(function () { H.toast('Pengiriman dibuat, tetapi belum ditandai siap kirim. Klik Siap kirim di daftar.', 'bad'); });
        }).then(function () { m.close(); H.toast('Pengiriman dibuat.', 'ok'); return reload(); }).catch(function (e) { err.textContent = e.message; btn.disabled = false; loadUnits(); });
      };
    }

    function mabelBlock(d, can) {
      var host = document.getElementById('mabelHost'), picked = {};
      H.api('po.listAtMabel', { order_id: d.order.order_id, pageSize: 100 }).then(function (res) {
        host.innerHTML = H.table([].concat(can ? [{ key: '_c', label: 'Pilih', render: function (r) { return '<input type="checkbox" data-pick="' + E(r.unit_id) + '" aria-label="Pilih ' + E(r.serial_number) + '">'; } }] : [],
          [{ key: 'serial_number', label: 'Serial Number', render: function (r) { return '<strong>' + E(r.serial_number) + '</strong>'; } }, { key: 'product_name', label: 'Barang' }, { key: 'received_date', label: 'Tiba di Mabel', render: function (r) { return E(D(r.received_date)); } }]), res.rows) +
          (can ? '<p class="actions"><button class="btn" id="mStock" disabled>Masukkan ke Stok</button><button class="btn primary" id="mShip" disabled>Kirim ke end user</button></p>' : '');
        function sync() { var n = Object.keys(picked).length; ['mStock', 'mShip'].forEach(function (id) { var b = document.getElementById(id); if (b) b.disabled = !n; }); }
        host.querySelectorAll('[data-pick]').forEach(function (c) { c.onchange = function () { if (c.checked) picked[c.getAttribute('data-pick')] = true; else delete picked[c.getAttribute('data-pick')]; sync(); }; });
        var s = document.getElementById('mStock'); if (s) s.onclick = function () { stockDialog(Object.keys(picked), reload); };
        var sh = document.getElementById('mShip'); if (sh) sh.onclick = function () { shipmentDialog(d, 'FROM_MABEL', Object.keys(picked)); };
      }).catch(function (e) { host.innerHTML = H.errorState(e.message); });
    }

    function bindHeader(d, can) {
      var o = d.order, $ = function (id) { return document.getElementById(id); };
      if ($('editPo')) $('editPo').onclick = function () {
        H.formDialog('Ubah data PO', [{ name: 'po_number', label: 'No. PO dari pemesan', required: true, value: o.po_number }, { name: 'segment', label: 'Segmen', type: 'select', value: o.segment, options: segOpts('Tidak dicatat') }, { name: 'project_name', label: 'Nama proyek', value: o.project_name },
          { name: 'pi_number', label: 'No. PI', value: o.pi_number }, { name: 'pi_date', label: 'Tanggal PI', type: 'date', value: String(o.pi_date || '').slice(0, 10) }, { name: 'target_delivery', label: 'Deadline kirim', type: 'date', value: String(o.target_delivery || '').slice(0, 10) },
          { name: 'sales_name', label: 'PIC sales', value: o.sales_name }, { name: 'notes', label: 'Catatan', type: 'textarea', value: o.notes }],
          function (v) { return act(H.api('order.update', Object.assign({ order_id: o.order_id, expected_updated_at: o.updated_at }, v))).then(function () { H.toast('Data PO tersimpan.', 'ok'); }); }, 'Simpan');
      };
      if ($('cancelPo')) $('cancelPo').onclick = function () {
        H.formDialog('Batalkan PO ' + (o.po_number || ''), [{ name: 'reason', label: 'Alasan pembatalan', type: 'textarea', required: true, hint: 'PO yang sudah punya pengiriman aktif tidak dapat dibatalkan.' }],
          function (v) { return act(H.api('order.updateStatus', { order_id: o.order_id, status: 'CANCELLED', reason: v.reason, expected_updated_at: o.updated_at })).then(function () { H.toast('PO dibatalkan.', 'ok'); }); }, 'Batalkan PO');
      };
      if ($('finishPo')) $('finishPo').onclick = function () {
        H.confirmBox('Semua unit sudah diterima atau masuk stok. Tandai PO ini selesai?', 'Tandai selesai').then(function (ok) {
          if (ok) act(H.api('order.updateStatus', { order_id: o.order_id, status: 'COMPLETED', expected_updated_at: o.updated_at })).then(function () { H.toast('PO selesai.', 'ok'); }).catch(function (e) { H.toast(e.message, 'bad'); });
        });
      };
      if ($('addItem')) $('addItem').onclick = function () {
        Promise.all([listMaster('product'), listMaster('vendor')]).then(function (r) {
          H.formDialog('Tambah barang', [{ name: 'product_id', label: 'Barang', type: 'select', required: true, options: opt(r[0], 'product_id', function (p) { return p.product_name + (p.model ? ' (' + p.model + ')' : ''); }, 'Pilih produk') }, { name: 'spec', label: 'Spek' },
            { name: 'qty_customer', label: 'Jumlah dipesan end user', type: 'number', required: true, value: 1 }, { name: 'quantity', label: 'Jumlah order ke vendor', type: 'number', required: true, value: 1, hint: 'Lebihnya dari pesanan jadi stok.' },
            { name: 'vendor_id', label: 'Diambil dari (vendor)', type: 'select', options: opt(r[1], 'vendor_id', 'vendor_name', 'Belum dipilih') }, { name: 'vendor_po_number', label: 'No. PO ke vendor' }],
            function (v) { var p = { order_id: o.order_id, product_id: v.product_id, qty_customer: v.qty_customer, quantity: v.quantity, vendor_id: v.vendor_id, vendor_po_number: v.vendor_po_number }; if (v.spec) p.specification = { spesifikasi: v.spec };
              return act(H.api('po.addItem', p)).then(function () { H.toast('Barang ditambahkan.', 'ok'); }); }, 'Tambah');
        }).catch(function (e) { H.toast(e.message, 'bad'); });
      };
    }

    function bindItems(d) {
      var byId = {}; d.items.forEach(function (i) { byId[i.item_id] = i; });
      document.querySelectorAll('.po-item').forEach(function (card) {
        var it = byId[card.getAttribute('data-item')], q = function (s) { return card.querySelector(s); };
        if (q('[data-next]')) q('[data-next]').onclick = function () { var b = this; b.disabled = true; act(H.api('order.updateItem', { item_id: it.item_id, vendor_stage: b.getAttribute('data-next'), expected_updated_at: it.updated_at })).then(function () { H.toast('Tahap diperbarui.', 'ok'); }).catch(function (e) { H.toast(e.message, 'bad'); b.disabled = false; }); };
        if (q('[data-sn]')) q('[data-sn]').onclick = function () {
          H.formDialog('Isi Serial Number (' + (it.units_total - it.sn_filled) + ' unit belum ber-SN)', [{ name: 'prefix', label: 'Awalan', hint: 'Mode rentang. Contoh: HDE-AIO-' }, { name: 'start', label: 'Nomor awal', hint: 'Contoh: 001 (nol di depan dipertahankan)' }, { name: 'end', label: 'Nomor akhir', hint: 'Contoh: 005' }, { name: 'suffix', label: 'Akhiran (opsional)' },
            { name: 'list', label: 'Atau tempel daftar SN', type: 'textarea', hint: 'Satu SN per baris atau dipisah koma. Jika diisi, mode rentang diabaikan.' }],
            function (v) { var sns; try { sns = H.readSerials(v); } catch (e) { return Promise.reject(e); } return act(H.api('unit.assignSerials', { item_id: it.item_id, serials: sns })).then(function (r) { H.toast(r.assigned + ' Serial Number tersimpan.', 'ok'); }); }, 'Simpan SN');
        };
        if (q('[data-ready]')) q('[data-ready]').onclick = function () {
          listMaster('pic').then(function (pics) {
            if (!pics.length) { H.toast('Tambahkan PIC di Master Data terlebih dahulu.', 'bad'); return; }
            H.formDialog('Tandai semua unit siap QC', [{ name: 'pic_id', label: 'PIC rakit / vendor', type: 'select', required: true, options: opt(pics, 'pic_id', 'pic_name', 'Pilih PIC') }, { name: 'date', label: 'Tanggal selesai rakit', type: 'date', value: H.today() }],
              function (v) { return act(H.api('assembly.readyForQc', { item_id: it.item_id, pic_id: v.pic_id, date: v.date })).then(function (r) { H.toast(r.completed + ' unit siap QC.', 'ok'); }); }, 'Tandai siap QC');
          }).catch(function (e) { H.toast(e.message, 'bad'); });
        };
        if (q('[data-qc]')) q('[data-qc]').onclick = function () { qcDialog(it, function () { return reload(); }); };
        if (q('[data-edit]')) q('[data-edit]').onclick = function () {
          listMaster('vendor').then(function (vs) {
            H.formDialog('Ubah barang', [{ name: 'qty_customer', label: 'Jumlah dipesan end user', type: 'number', value: it.qty_customer, hint: 'Jumlah order ke vendor (' + it.qty_vendor + ') tidak dapat diubah setelah unit dibuat.' },
              { name: 'vendor_id', label: 'Diambil dari (vendor)', type: 'select', value: it.vendor_id, options: opt(vs, 'vendor_id', 'vendor_name', 'Belum dipilih') }, { name: 'vendor_po_number', label: 'No. PO ke vendor', value: it.vendor_po_number },
              { name: 'notes', label: 'Catatan / kendala', type: 'textarea', value: it.notes, hint: 'Contoh: menunggu part, 2 unit menyusul.' }],
              function (v) { return act(H.api('order.updateItem', Object.assign({ item_id: it.item_id, expected_updated_at: it.updated_at }, v))).then(function () { H.toast('Barang tersimpan.', 'ok'); }); }, 'Simpan');
          }).catch(function (e) { H.toast(e.message, 'bad'); });
        };
      });
    }

    /** Marks every assembled, serial-numbered unit of the item as QC pass (all checklist lines PASS), in chunks. Defects go through the QC menu. */
    function qcDialog(it, done) {
      Promise.all([listMaster('pic'), H.api('unit.list', { item_id: it.item_id, qc_status: 'PENDING', pageSize: 100 })]).then(function (r) {
        var pics = r[0], units = r[1].rows.filter(function (u) { return u.serial_number && (u.assembly_status === 'COMPLETED' || u.assembly_status === 'NOT_REQUIRED') && u.unit_status !== 'CANCELLED' && u.unit_status !== 'STOCKED'; });
        if (!pics.length) { H.toast('Tambahkan PIC di Master Data terlebih dahulu.', 'bad'); return; }
        if (!units.length) { H.toast('Belum ada unit yang siap QC. Isi SN dan tandai siap QC dulu.', 'bad'); return; }
        H.formDialog('QC lulus: ' + units.length + ' unit', [{ name: 'inspector_pic_id', label: 'PIC QC', type: 'select', required: true, options: opt(pics, 'pic_id', 'pic_name', 'Pilih PIC') }, { name: 'inspection_date', label: 'Tanggal QC', type: 'date', value: H.today() },
          { name: 'qc_method', label: 'Metode QC', type: 'select', options: H.options(['ONSITE', 'ONLINE']) }],
          function (v) {
            var ids = units.map(function (u) { return u.unit_id; }), passed = 0, failed = [];
            function next() {
              if (!ids.length) return Promise.resolve();
              return H.api('qc.bulkPass', Object.assign({ unit_ids: ids.splice(0, CHUNK_QC) }, v)).then(function (res) { passed += res.passed.length; failed = failed.concat(res.failed); return next(); });
            }
            return next().then(function () {
              if (failed.length) { H.toast(passed + ' unit lulus, ' + failed.length + ' gagal: ' + failed[0].message, 'bad'); } else H.toast(passed + ' unit lulus QC.', 'ok');
              return done();
            });
          }, 'Tandai lulus QC');
      }).catch(function (e) { H.toast(e.message, 'bad'); });
    }

    reload();
  }
})(window.HDE);
