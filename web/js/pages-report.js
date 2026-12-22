(function (H) {
  var E = H.esc;
  var D = function (v) { return v ? H.fmtDate(v) : ''; };
  // Each report reuses an existing list endpoint, so server-side RBAC and filtering stay in one place.
  var REPORTS = {
    order: { label: 'Order', api: 'order.list', cols: [['order_id', 'Order'], ['order_date', 'Tanggal', D], ['customer_name', 'Customer'], ['po_number', 'No. PO'], ['target_delivery', 'Target kirim', D], ['order_status', 'Status'], ['priority', 'Prioritas']], status: ['RECEIVED', 'VALIDATED', 'CONFIRMED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'], statusKey: 'status' },
    unit: { label: 'Unit & SN', api: 'unit.list', cols: [['unit_id', 'Unit'], ['order_id', 'Order'], ['product_name', 'Produk'], ['serial_number', 'Serial Number'], ['unit_status', 'Status'], ['assembly_status', 'Assembly'], ['qc_status', 'QC'], ['delivery_status', 'Pengiriman']] },
    assembly: { label: 'Assembly', api: 'assembly.list', cols: [['assembly_id', 'Assembly'], ['unit_id', 'Unit'], ['product_name', 'Produk'], ['assembly_type', 'Tipe'], ['pic_name', 'PIC'], ['vendor_name', 'Vendor'], ['target_date', 'Target', D], ['completion_date', 'Selesai', D], ['progress_percent', 'Progres %'], ['status', 'Status']], status: ['SCHEDULED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'], statusKey: 'status' },
    qc: { label: 'QC', api: 'qc.list', cols: [['qc_id', 'QC'], ['unit_id', 'Unit'], ['inspection_date', 'Tanggal', D], ['qc_result', 'Hasil']], status: ['PASS', 'FAIL', 'CONDITIONAL'], statusKey: 'result' },
    delivery: { label: 'Delivery', api: 'delivery.list', cols: [['delivery_number', 'Pengiriman'], ['order_id', 'Order'], ['scheduled_date', 'Jadwal', D], ['actual_ship_date', 'Dikirim', D], ['received_date', 'Diterima', D], ['courier', 'Kurir'], ['delivery_status', 'Status']], status: ['PREPARATION', 'READY', 'SHIPPED', 'IN_TRANSIT', 'DELIVERED', 'PARTIAL_DELIVERED', 'FAILED', 'CANCELLED'], statusKey: 'status' },
    aftersales: { label: 'After-Sales', api: 'case.list', cols: [['case_number', 'Case'], ['case_type', 'Jenis'], ['unit_id', 'Unit'], ['serial_number', 'SN'], ['customer_name', 'Customer'], ['reported_date', 'Dilaporkan', D], ['sla_due_date', 'SLA', D], ['priority', 'Prioritas'], ['case_status', 'Status']], status: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_PART', 'WAITING_VENDOR', 'RESOLVED', 'CLOSED', 'REJECTED'], statusKey: 'status' },
    warranty: { label: 'Garansi', api: 'warranty.list', cols: [['unit_id', 'Unit'], ['serial_number', 'SN'], ['product_name', 'Produk'], ['customer_name', 'Customer'], ['warranty_start', 'Mulai', D], ['warranty_end', 'Berakhir', D], ['warranty_type', 'Jenis'], ['effective_status', 'Status']], status: ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'NOT_STARTED', 'VOID'], statusKey: 'status' }
  };
  var MAX_PAGES = 50; // shortcut: 5000 rows per export; raise or move to a server-side export when data grows.

  function fetchAll(rep, filter) {
    var all = [];
    function go(page) {
      return H.api(rep.api, Object.assign({}, filter, { page: page, pageSize: 100 })).then(function (r) {
        all = all.concat(r.rows);
        return r.page < r.pages && page < MAX_PAGES ? go(page + 1) : { rows: all, truncated: r.page < r.pages };
      });
    }
    return go(1);
  }
  function csvCell(v) { var s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; } // leading quote blocks spreadsheet formula injection
  function toCsv(rep, rows) {
    return '\ufeff' + [rep.cols.map(function (c) { return csvCell(c[1]); }).join(',')].concat(rows.map(function (r) { return rep.cols.map(function (c) { return csvCell(c[2] ? c[2](r[c[0]]) : r[c[0]]); }).join(','); })).join('\r\n');
  }

  H.pages.reports = function (el) {
    var keys = Object.keys(REPORTS), cur = keys[0], data = null;
    el.innerHTML = '<div class="page-head"><h1>Laporan</h1><p class="muted">Data sesuai hak akses Anda. Ekspor CSV dapat dibuka di Excel.</p></div><div class="card"><div class="toolbar no-print"><select id="rt" aria-label="Jenis laporan">' +
      keys.map(function (k) { return '<option value="' + k + '">' + E(REPORTS[k].label) + '</option>'; }).join('') + '</select><select id="rs" aria-label="Status"></select><input class="grow" id="rq" type="search" placeholder="Cari…" aria-label="Cari">' +
      '<button class="btn primary" id="rg">Tampilkan</button><button class="btn" id="rc" disabled>Ekspor CSV</button><button class="btn" id="rp" disabled>Cetak</button></div><div id="rb"><p class="muted">Pilih jenis laporan lalu klik Tampilkan.</p></div></div>';
    var sel = document.getElementById('rs');
    function fillStatus() { var r = REPORTS[cur]; sel.style.display = r.status ? '' : 'none'; sel.innerHTML = '<option value="">Semua status</option>' + (r.status || []).map(function (s) { return '<option>' + s + '</option>'; }).join(''); }
    fillStatus();
    document.getElementById('rt').onchange = function (e) { cur = e.target.value; data = null; fillStatus(); document.getElementById('rb').innerHTML = '<p class="muted">Klik Tampilkan.</p>'; document.getElementById('rc').disabled = document.getElementById('rp').disabled = true; };
    document.getElementById('rg').onclick = function () {
      var rep = REPORTS[cur], f = { q: document.getElementById('rq').value }, b = this;
      if (rep.statusKey && sel.value) f[rep.statusKey] = sel.value;
      b.disabled = true; document.getElementById('rb').innerHTML = H.skeleton(5);
      fetchAll(rep, f).then(function (res) {
        data = { rep: rep, rows: res.rows, key: cur };
        document.getElementById('rb').innerHTML = (res.truncated ? '<div class="banner warn">Hanya ' + res.rows.length + ' baris pertama yang dimuat. Persempit filter.</div>' : '') +
          '<p class="muted">' + res.rows.length + ' baris · dicetak ' + E(H.fmtDate(new Date().toISOString().slice(0, 10))) + '</p>' +
          H.table(rep.cols.map(function (c) { return { key: c[0], label: c[1], render: function (r) { return E(c[2] ? c[2](r[c[0]]) : r[c[0]]); } }; }), res.rows, H.empty('Tidak ada data', 'Tidak ada baris yang cocok dengan filter.'));
        document.getElementById('rc').disabled = document.getElementById('rp').disabled = !res.rows.length;
      }).catch(function (e) { document.getElementById('rb').innerHTML = H.errorState(e.message); }).then(function () { b.disabled = false; });
    };
    document.getElementById('rc').onclick = function () {
      if (!data) return;
      var blob = new Blob([toCsv(data.rep, data.rows)], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'hde-' + data.key + '-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    document.getElementById('rp').onclick = function () { window.print(); };
  };
  H.pages.__csv = toCsv; // exposed for tests
})(window.HDE);
