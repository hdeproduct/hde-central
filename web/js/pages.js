(function (H) {
  H.pages._soon = function (el, id, nav) {
    var item = nav.filter(function (n) { return n.id === id; })[0];
    el.innerHTML = '<div class="page-head"><h1>' + H.esc(item ? item.label : 'Halaman') + '</h1></div>' +
      '<div class="card">' + H.empty('Modul belum tersedia', 'Modul ini dibangun pada phase berikutnya.') + '</div>';
  };

  H.pages.dashboard = function (el) {
    el.innerHTML = '<div class="page-head"><h1>Dashboard</h1><p class="muted">Ringkasan operasional HDe</p></div><div class="card" id="statusCard">' + H.skeleton(4) + '</div>';
    H.api('system.getStatus').then(function (s) {
      var card = document.getElementById('statusCard');
      if (!card) return;
      if (!s.initialized || !s.ok) {
        card.innerHTML = '<div class="banner warn" role="alert">Database belum siap. ' + (H.session.role === 'SUPER_ADMIN' ? 'Jalankan inisialisasi di menu Setup Sistem.' : 'Hubungi Super Admin.') + '</div>';
        return;
      }
      // KPI cards arrive with the order/unit modules (Phase 5); no placeholder numbers are shown.
      card.innerHTML = H.empty('Belum ada data operasional', 'KPI dan grafik akan tampil setelah order pertama dicatat.');
    }).catch(function (e) { document.getElementById('statusCard').innerHTML = H.errorState(e.message); });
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
