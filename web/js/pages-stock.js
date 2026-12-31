(function (H) {
  var E = H.esc, D = H.fmtDate;
  var POOL = { SALE: 'Untuk dijual', REPLACEMENT: 'Pengganti retur' };
  var STATUS = { IN_STOCK: 'Ada di stok', OUT: 'Keluar' };
  var REASON = { SOLD: 'Terjual', REPLACEMENT: 'Pengganti retur', ADJUSTMENT: 'Penyesuaian (hilang / rusak / koreksi)', OTHER: 'Lainnya' };
  var MOVE = { IN: 'Masuk', OUT: 'Keluar', TRANSFER: 'Pindah kelompok' };
  var TABS = [['summary', 'Ringkasan'], ['units', 'Unit & SN'], ['moves', 'Riwayat']];
  var MAX_IN = 300, MAX_ROWS = 100;
  function opts(map, blank) { return H.options(Object.keys(map).map(function (k) { return { value: k, label: map[k] }; }), blank); }
  function products() { return H.api('master.list', { entity: 'product', activeOnly: true, pageSize: 100 }).then(function (r) { return r.rows; }); }
  function productOpts(rows, blank) { return H.options(rows.map(function (x) { return { value: x.product_id, label: x.product_code + ' - ' + x.product_name }; }), blank); }
  function poolBadge(p) { return H.badge(POOL[p] || p, p === 'SALE' ? 'info' : 'warn'); }

  /** Serial numbers from a prefix+range or a pasted list. Rejects with a readable message. */
  function readSerials(v) {
    var sns;
    if (v.list && v.list.trim()) sns = v.list.split(/[\n,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    else {
      if (!/^\d+$/.test(v.start || '') || !/^\d+$/.test(v.end || '')) throw new Error('Isi nomor awal dan akhir (angka) atau tempel daftar SN.');
      var w = v.start.length, n0 = parseInt(v.start, 10), n1 = parseInt(v.end, 10);
      if (n1 < n0) throw new Error('Nomor akhir harus lebih besar dari nomor awal.');
      if (n1 - n0 + 1 > MAX_IN) throw new Error('Maksimal ' + MAX_IN + ' Serial Number per proses.');
      sns = []; for (var n = n0; n <= n1; n++) { var t = String(n); while (t.length < w) t = '0' + t; sns.push((v.prefix || '') + t + (v.suffix || '')); }
    }
    if (sns.length > MAX_IN) throw new Error('Maksimal ' + MAX_IN + ' Serial Number per proses.');
    return sns;
  }

  H.readSerials = readSerials; // shared with the PO page

  function receiveDialog(done, productId) {
    products().then(function (rows) {
      if (!rows.length) { H.toast('Tambahkan Produk di Master Data terlebih dahulu.', 'bad'); return; }
      H.formDialog('Barang masuk', [
        { name: 'product_id', label: 'Produk', type: 'select', required: true, value: productId || '', options: productOpts(rows, 'Pilih produk') },
        { name: 'pool', label: 'Kelompok stok', type: 'select', required: true, options: opts(POOL, 'Pilih kelompok') },
        { name: 'date', label: 'Tanggal masuk', type: 'date', value: H.today() },
        { name: 'prefix', label: 'Awalan SN', hint: 'Mode rentang. Contoh: HDE-S75-' }, { name: 'start', label: 'Nomor awal', hint: 'Contoh: 001 (nol di depan dipertahankan)' },
        { name: 'end', label: 'Nomor akhir', hint: 'Contoh: 010' }, { name: 'suffix', label: 'Akhiran SN (opsional)' },
        { name: 'list', label: 'Atau tempel daftar SN', type: 'textarea', hint: 'Satu SN per baris atau dipisah koma. Jika diisi, mode rentang diabaikan. Maksimal ' + MAX_IN + ' per proses.' },
        { name: 'note', label: 'Catatan (opsional)', hint: 'Misalnya asal barang atau nomor surat jalan.' }],
        function (v) {
          var sns; try { sns = readSerials(v); } catch (e) { return Promise.reject(e); }
          return H.api('stock.receive', { product_id: v.product_id, pool: v.pool, serials: sns, date: v.date, note: v.note }).then(function (r) { H.toast(r.received + ' unit masuk stok.', 'ok'); done(); });
        }, 'Simpan stok');
    }).catch(function (e) { H.toast(e.message, 'bad'); });
  }

  function minDialog(row, done) {
    H.formDialog('Stok minimum: ' + row.product_name, [
      { name: 'min_stock_sale', label: 'Minimum untuk dijual', type: 'number', value: row.min_stock_sale, hint: '0 berarti tanpa peringatan.' },
      { name: 'min_stock_replacement', label: 'Minimum pengganti retur', type: 'number', value: row.min_stock_replacement }],
      function (v) { return H.api('stock.setMin', { product_id: row.product_id, min_stock_sale: v.min_stock_sale, min_stock_replacement: v.min_stock_replacement }).then(function () { H.toast('Stok minimum tersimpan.', 'ok'); done(); }); });
  }

  function summaryTab(host, st, canWrite) {
    var tot = '';
    host.innerHTML = '<div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari kode atau nama produk…" aria-label="Cari produk">' +
      '<select id="low" aria-label="Filter"><option value="">Semua produk</option><option value="1">Stok di bawah minimum</option></select>' +
      (canWrite ? '<button class="btn primary" id="rcv">Barang masuk</button>' : '') + '</div><div id="totals"></div><div id="list">' + H.skeleton(5) + '</div></div>';
    function load() {
      H.api('stock.listSummary', { q: st.q, low: st.low, page: st.page, pageSize: 25 }).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        document.getElementById('totals').innerHTML = '<p class="stock-totals"><span>Untuk dijual <strong class="num">' + res.totals.sale + '</strong></span><span>Pengganti retur <strong class="num">' + res.totals.replacement + '</strong></span><span>Total di kantor <strong class="num">' + res.totals.total + '</strong></span></p>';
        var cols = [{ key: 'product_name', label: 'Produk', render: function (r) { return '<strong>' + E(r.product_name) + '</strong><div class="muted">' + E(r.product_code) + '</div>'; } },
          { key: 'sale', label: POOL.SALE, render: function (r) { return '<span class="num">' + r.sale + '</span>' + (r.low_sale ? ' ' + H.badge('Di bawah minimum ' + r.min_stock_sale, 'bad') : ''); } },
          { key: 'replacement', label: POOL.REPLACEMENT, render: function (r) { return '<span class="num">' + r.replacement + '</span>' + (r.low_replacement ? ' ' + H.badge('Di bawah minimum ' + r.min_stock_replacement, 'bad') : ''); } },
          { key: 'total', label: 'Total', render: function (r) { return '<strong class="num">' + r.total + '</strong>'; } },
          { key: '_a', label: 'Aksi', render: function (r) { return '<div class="row-actions"><a class="btn sm" href="#/stock/units/' + E(r.product_id) + '">Lihat unit</a>' + (canWrite ? '<button class="btn sm" data-min="' + E(r.product_id) + '">Atur minimum</button>' : '') + '</div>'; } }];
        h.innerHTML = H.table(cols, res.rows, H.empty(st.q || st.low ? 'Tidak ada produk yang sesuai' : 'Belum ada stok', canWrite ? 'Klik Barang masuk untuk mencatat unit pertama di kantor.' : 'Stok belum dicatat.')) + H.pager(res);
        h.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
        h.querySelectorAll('[data-min]').forEach(function (b) { b.onclick = function () { minDialog(res.rows.filter(function (r) { return r.product_id === b.getAttribute('data-min'); })[0], load); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').value = st.q;
    document.getElementById('low').value = st.low ? '1' : '';
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('low').onchange = function (e) { st.low = e.target.value === '1'; st.page = 1; load(); };
    var r = document.getElementById('rcv'); if (r) r.onclick = function () { receiveDialog(load); };
    load();
  }

  function unitsTab(host, st, canWrite, productId) {
    var picked = {}, rowsNow = [];
    if (productId) st.product = productId;
    host.innerHTML = '<div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari Serial Number atau produk…" aria-label="Cari">' +
      '<select id="fp" aria-label="Produk"><option value="">Semua produk</option></select>' +
      '<select id="fk" aria-label="Kelompok">' + opts(POOL, 'Semua kelompok').map(function (o) { return '<option value="' + E(o.value) + '">' + E(o.label) + '</option>'; }).join('') + '</select>' +
      '<select id="fs" aria-label="Status">' + opts(STATUS, 'Semua status').map(function (o) { return '<option value="' + E(o.value) + '">' + E(o.label) + '</option>'; }).join('') + '</select>' +
      (canWrite ? '<button class="btn primary" id="rcv">Barang masuk</button>' : '') + '</div>' +
      (canWrite ? '<div class="toolbar" id="acts"><span class="muted" id="cnt">Belum ada unit dipilih</span><button class="btn" id="out" disabled>Keluarkan terpilih</button><button class="btn" id="mv" disabled>Pindah kelompok</button></div>' : '') +
      '<div id="list">' + H.skeleton(5) + '</div></div>';
    products().then(function (rows) {
      var s = document.getElementById('fp'); if (!s) return;
      s.innerHTML = productOpts(rows, 'Semua produk').map(function (o) { return '<option value="' + E(o.value) + '">' + E(o.label) + '</option>'; }).join('');
      s.value = st.product || '';
    }).catch(function () {});
    function ids() { return Object.keys(picked); }
    function refreshActs() {
      if (!canWrite) return;
      var n = ids().length;
      document.getElementById('cnt').textContent = n ? n + ' unit dipilih' : 'Belum ada unit dipilih';
      document.getElementById('out').disabled = !n; document.getElementById('mv').disabled = !n;
    }
    function load() {
      picked = {}; refreshActs();
      H.api('stock.listUnits', { q: st.q, product_id: st.product, pool: st.pool, stock_status: st.status, page: st.page, pageSize: 25 }).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        rowsNow = res.rows;
        var cols = [];
        if (canWrite) cols.push({ key: '_c', label: 'Pilih', render: function (r) { return r.stock_status === 'IN_STOCK' ? '<input type="checkbox" data-pick="' + E(r.stock_id) + '" aria-label="Pilih ' + E(r.serial_number) + '">' : ''; } });
        cols = cols.concat([{ key: 'serial_number', label: 'Serial Number', render: function (r) { return '<strong class="nowrap">' + E(r.serial_number) + '</strong>'; } },
          { key: 'product_name', label: 'Produk', render: function (r) { return E(r.product_name) + '<div class="muted">' + E(r.product_code) + '</div>'; } },
          { key: 'pool', label: 'Kelompok', render: function (r) { return poolBadge(r.pool); } },
          { key: 'stock_status', label: 'Status', render: function (r) { return r.stock_status === 'IN_STOCK' ? H.badge(STATUS.IN_STOCK, 'ok') : H.badge(STATUS.OUT, 'idle') + (r.out_reason ? '<div class="muted">' + E(REASON[r.out_reason] || r.out_reason) + ', ' + E(D(r.out_date)) + '</div>' : ''); } },
          { key: 'received_date', label: 'Masuk', render: function (r) { return E(D(r.received_date)); } },
          { key: 'received_note', label: 'Catatan', render: function (r) { return E(r.out_note || r.received_note || '-'); } }]);
        h.innerHTML = H.table(cols, res.rows, H.empty('Tidak ada unit', st.q || st.product || st.pool || st.status ? 'Ubah pencarian atau filter.' : 'Klik Barang masuk untuk mencatat unit pertama.')) + H.pager(res);
        h.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
        h.querySelectorAll('[data-pick]').forEach(function (c) { c.onchange = function () { if (c.checked) picked[c.getAttribute('data-pick')] = true; else delete picked[c.getAttribute('data-pick')]; refreshActs(); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    function chosen() { return rowsNow.filter(function (r) { return picked[r.stock_id]; }); }
    ['q', 'fp', 'fk', 'fs'].forEach(function (id) { var el = document.getElementById(id); el.value = id === 'q' ? st.q : id === 'fk' ? st.pool : id === 'fs' ? st.status : (st.product || ''); });
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    [['fp', 'product'], ['fk', 'pool'], ['fs', 'status']].forEach(function (p) { document.getElementById(p[0]).onchange = function (e) { st[p[1]] = e.target.value; st.page = 1; load(); }; });
    if (canWrite) {
      document.getElementById('rcv').onclick = function () { receiveDialog(load, st.product); };
      document.getElementById('out').onclick = function () {
        var sel = chosen(); if (!sel.length) return;
        if (sel.length > MAX_ROWS) { H.toast('Maksimal ' + MAX_ROWS + ' unit per proses.', 'bad'); return; }
        H.formDialog('Keluarkan ' + sel.length + ' unit dari stok', [
          { name: 'out_reason', label: 'Alasan keluar', type: 'select', required: true, options: opts(REASON, 'Pilih alasan') },
          { name: 'date', label: 'Tanggal keluar', type: 'date', value: H.today() },
          { name: 'note', label: 'Catatan', type: 'textarea', hint: 'Wajib untuk Penyesuaian dan Lainnya. Tulis nomor PO atau kasus purna jual terkait bila ada.' }],
          function (v) {
            if ((v.out_reason === 'ADJUSTMENT' || v.out_reason === 'OTHER') && !v.note) return Promise.reject(new Error('Catatan wajib diisi untuk alasan ini.'));
            return H.api('stock.issue', { stock_ids: sel.map(function (r) { return r.stock_id; }), out_reason: v.out_reason, date: v.date, note: v.note }).then(function (r) { H.toast(r.issued + ' unit keluar dari stok.', 'ok'); load(); });
          }, 'Keluarkan');
      };
      document.getElementById('mv').onclick = function () {
        var sel = chosen(); if (!sel.length) return;
        if (sel.length > MAX_ROWS) { H.toast('Maksimal ' + MAX_ROWS + ' unit per proses.', 'bad'); return; }
        H.formDialog('Pindah kelompok ' + sel.length + ' unit', [
          { name: 'to_pool', label: 'Pindah ke', type: 'select', required: true, options: opts(POOL, 'Pilih kelompok') },
          { name: 'date', label: 'Tanggal', type: 'date', value: H.today() }, { name: 'note', label: 'Catatan (opsional)' }],
          function (v) { return H.api('stock.transfer', { stock_ids: sel.map(function (r) { return r.stock_id; }), to_pool: v.to_pool, date: v.date, note: v.note }).then(function (r) { H.toast(r.moved + ' unit dipindahkan.', 'ok'); load(); }); }, 'Pindahkan');
      };
    }
    load();
  }

  function movesTab(host, st) {
    host.innerHTML = '<div class="card"><div class="toolbar"><input class="grow" id="q" type="search" placeholder="Cari Serial Number, produk, alasan, pengguna…" aria-label="Cari">' +
      '<select id="ft" aria-label="Jenis">' + opts(MOVE, 'Semua jenis').map(function (o) { return '<option value="' + E(o.value) + '">' + E(o.label) + '</option>'; }).join('') + '</select></div><div id="list">' + H.skeleton(5) + '</div></div>';
    function load() {
      H.api('stock.listMoves', { q: st.q, move_type: st.type, page: st.page, pageSize: 25 }).then(function (res) {
        var h = document.getElementById('list'); if (!h) return;
        var cols = [{ key: 'created_at', label: 'Waktu', render: function (r) { return E(H.fmtDateTime(r.created_at)); } },
          { key: 'move_type', label: 'Jenis', render: function (r) { return H.badge(MOVE[r.move_type] || r.move_type, r.move_type === 'IN' ? 'ok' : r.move_type === 'OUT' ? 'idle' : 'info'); } },
          { key: 'serial_number', label: 'Serial Number', render: function (r) { return '<strong class="nowrap">' + E(r.serial_number) + '</strong><div class="muted">' + E(r.product_name) + '</div>'; } },
          { key: 'to_pool', label: 'Kelompok', render: function (r) { return r.move_type === 'TRANSFER' ? E(POOL[r.from_pool]) + ' → ' + E(POOL[r.to_pool]) : E(POOL[r.move_type === 'IN' ? r.to_pool : r.from_pool] || '-'); } },
          { key: 'reason', label: 'Alasan / catatan', render: function (r) { var x = String(r.reason || ''); var k = x.split(' - ')[0]; return E(REASON[k] ? REASON[k] + (x.length > k.length ? ' - ' + x.slice(k.length + 3) : '') : x || '-'); } },
          { key: 'actor', label: 'Oleh' }];
        h.innerHTML = H.table(cols, res.rows, H.empty('Belum ada riwayat', 'Setiap barang masuk, keluar, dan pindah kelompok tercatat di sini.')) + H.pager(res);
        h.querySelectorAll('[data-page]').forEach(function (b) { b.onclick = function () { st.page = Number(b.getAttribute('data-page')); load(); }; });
      }).catch(function (e) { var h = document.getElementById('list'); if (h) h.innerHTML = H.errorState(e.message); });
    }
    document.getElementById('q').value = st.q; document.getElementById('ft').value = st.type;
    document.getElementById('q').oninput = H.debounce(function (e) { st.q = e.target.value; st.page = 1; load(); }, 300);
    document.getElementById('ft').onchange = function (e) { st.type = e.target.value; st.page = 1; load(); };
    load();
  }

  var STATE = { summary: { q: '', low: false, page: 1 }, units: { q: '', product: '', pool: '', status: 'IN_STOCK', page: 1 }, moves: { q: '', type: '', page: 1 } };

  H.pages.stock = function (el, id, nav, args) {
    var tab = TABS.filter(function (t) { return t[0] === args[0]; })[0] || TABS[0], canWrite = H.canWrite();
    el.innerHTML = '<div class="page-head"><h1>Stok</h1><p class="muted">Barang di kantor per Serial Number: untuk dijual atau pengganti retur. Barang keluar mengurangi stok.</p></div>' +
      '<div class="tabs" role="tablist">' + TABS.map(function (t) { return '<button role="tab" aria-selected="' + (t === tab) + '" data-tab="' + t[0] + '">' + E(t[1]) + '</button>'; }).join('') + '</div><div id="stockBody"></div>';
    el.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { location.hash = '#/stock/' + b.getAttribute('data-tab'); }; });
    var body = document.getElementById('stockBody');
    if (tab[0] === 'summary') summaryTab(body, STATE.summary, canWrite);
    else if (tab[0] === 'units') {
      if (args[1]) { STATE.units.product = args[1]; STATE.units.status = 'IN_STOCK'; STATE.units.page = 1; }
      unitsTab(body, STATE.units, canWrite);
    } else movesTab(body, STATE.moves);
  };
})(window.HDE);
