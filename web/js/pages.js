(function (H) {
  H.pages._soon = function (el, id, nav) {
    var item = nav.filter(function (n) { return n.id === id; })[0];
    el.innerHTML = '<div class="page-head"><h1>' + H.esc(item ? item.label : 'Halaman') + '</h1></div>' +
      '<div class="card">' + H.empty('Modul belum tersedia', 'Modul ini dibangun pada phase berikutnya.') + '</div>';
  };

  H.pages.dashboard = function (el) {
    el.innerHTML = '<div class="page-head"><h1>Dashboard</h1><p class="muted">Ringkasan operasional HDe</p></div><div id="dash">' + H.skeleton(6) + '</div>';
    var E = H.esc;
    function dist(title, obj, route) {
      var keys = Object.keys(obj), total = keys.reduce(function (n, k) { return n + obj[k]; }, 0);
      if (!total) return '<div class="card"><h2>' + E(title) + '</h2>' + '<p class="muted">Belum ada data.</p></div>';
      return '<div class="card"><h2>' + E(title) + '</h2><ul class="bars">' + keys.sort(function (a, b) { return obj[b] - obj[a]; }).map(function (k) {
        return '<li><span class="bar-l">' + E(H.label(k)) + '</span><span class="bar-t"><span class="bar-f" style="width:' + Math.round(obj[k] / total * 100) + '%"></span></span><span class="bar-n">' + obj[k] + '</span></li>';
      }).join('') + '</ul></div>';
    }
    H.api('dashboard.summary').then(function (d) {
      var host = document.getElementById('dash'); if (!host) return;
      var k = d.kpi, cards = [['Order aktif', k.open_orders, 'dari ' + k.total_orders + ' order', 'orders', 'navy'], ['Unit', k.units, k.delivered_units + ' sudah diterima', 'units', 'blue'], ['Assembly berjalan', k.assembly_in_progress, '', 'assembly', 'blue'],
        ['Menunggu QC', k.qc_pending_units, 'unit selesai rakit', 'qc', k.qc_pending_units ? 'amber' : 'navy'], ['Pengiriman aktif', k.deliveries_active, '', 'delivery', 'blue'], ['Case terbuka', k.open_cases, '', 'aftersales', k.open_cases ? 'amber' : 'navy'], ['Garansi aktif', k.active_warranties, '', 'warranty', 'green']];
      var alerts = d.alerts.filter(function (a) { return a.count > 0; });
      host.innerHTML = '<div class="card"><h2>Perlu perhatian</h2>' + (alerts.length ? '<ul class="alerts">' + alerts.map(function (a) { return '<li><a href="#/' + a.route + '"><strong>' + a.count + '</strong> ' + E(a.label) + '</a></li>'; }).join('') + '</ul>' : '<p class="muted">Tidak ada yang perlu ditindaklanjuti.</p>') + '</div>' +
        '<div class="kpis">' + cards.map(function (c) { return '<a class="kpi tone-' + c[4] + '" href="#/' + c[3] + '"><span class="kpi-n">' + c[1] + '</span><span class="kpi-l">' + E(c[0]) + '</span>' + (c[2] ? '<small class="muted">' + E(c[2]) + '</small>' : '') + '</a>'; }).join('') + '</div>' +
        '<div class="grid2">' + dist('Order per status', d.orders_by_status) + dist('Unit per status assembly', d.units_by_assembly) + dist('Unit per status QC', d.units_by_qc) + dist('Unit per status pengiriman', d.units_by_delivery) + dist('Case per status', d.cases_by_status) + '</div>' +
        '<p class="muted">Data per ' + E(H.fmtDate(d.as_of)) + '. Peringatan dihitung dari tanggal target/SLA yang tercatat.</p>';
    }).catch(function (e) {
      var host = document.getElementById('dash'); if (!host) return;
      host.innerHTML = '<div class="card">' + (e.code === 'NOT_INITIALIZED' || /belum/i.test(e.message) ? '<div class="banner warn" role="alert">Database belum siap. ' + (H.session.role === 'SUPER_ADMIN' ? 'Jalankan inisialisasi di menu Setup Sistem.' : 'Hubungi Super Admin.') + '</div>' : H.errorState(e.message)) + '</div>';
    });
  };

  H.pages.setup = function (el) {
    el.innerHTML = '<div class="page-head"><h1>Setup Sistem</h1><p class="muted">Inisialisasi aman dijalankan berulang kali. Data tidak dihapus.</p></div>' +
      '<div class="card"><div id="setupBody">' + H.skeleton(5) + '</div><p style="margin-top:16px"><button class="btn primary" id="initBtn">Jalankan inisialisasi</button></p></div>';
    function load() {
      H.api('system.getStatus').then(function (s) {
        var issues = (s.issues || []).map(function (i) { return '<li>' + H.esc(i) + '</li>'; }).join('');
        document.getElementById('setupBody').innerHTML = '<dl class="kv"><dt>Status</dt><dd>' + (s.ok ? H.badge('Siap', 'ok') : H.badge('Perlu inisialisasi', 'warn')) +
          '</dd><dt>Jumlah sheet</dt><dd>' + H.esc(s.sheets || 0) + '</dd><dt>Super Admin aktif</dt><dd>' + (s.hasSuperAdmin ? 'Ya' : 'Belum ada') + '</dd></dl>' +
          (issues ? '<h2 style="margin-top:16px">Temuan</h2><ul>' + issues + '</ul>' : '');
      }).catch(function (e) { document.getElementById('setupBody').innerHTML = H.errorState(e.message); });
    }
    load();
    document.getElementById('initBtn').onclick = function () {
      if (!confirm('Jalankan inisialisasi? Proses ini hanya menambah yang belum ada.')) return;
      var b = this; b.disabled = true;
      H.api('system.initialize').then(function (r) { H.toast(r.ok ? 'Inisialisasi selesai.' : 'Selesai dengan temuan.', r.ok ? 'ok' : 'bad'); load(); })
        .catch(function (e) { H.toast(e.message, 'bad'); }).then(function () { b.disabled = false; });
    };
  };
})(window.HDE);
