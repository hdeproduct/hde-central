(function (H) {
  var ROLE_LABEL = { SUPER_ADMIN: 'Super Admin', ADMIN_HDE: 'Admin HDe', LEAD_PBS: 'Lead PBS' };
  // Menu visibility is convenience only; the backend enforces every permission.
  var ICONS = {"dashboard": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"9\" rx=\"1\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"5\" rx=\"1\"/><rect x=\"14\" y=\"12\" width=\"7\" height=\"9\" rx=\"1\"/><rect x=\"3\" y=\"16\" width=\"7\" height=\"5\" rx=\"1\"/>", "orders": "<path d=\"M6 2h9l5 5v15H6z\"/><path d=\"M14 2v6h6M9 13h7M9 17h7\"/>", "units": "<path d=\"M21 8 12 3 3 8v8l9 5 9-5z\"/><path d=\"m3 8 9 5 9-5M12 13v8\"/>", "assembly": "<path d=\"M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z\"/>", "qc": "<path d=\"M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6z\"/><path d=\"m9 12 2 2 4-4\"/>", "delivery": "<path d=\"M2 6h12v11H2zM14 10h4l4 3v4h-8\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/><circle cx=\"18\" cy=\"18\" r=\"2\"/>", "aftersales": "<path d=\"M4 13v-1a8 8 0 0 1 16 0v1\"/><path d=\"M4 13h3v5H5a1 1 0 0 1-1-1zM20 13h-3v5h2a1 1 0 0 0 1-1z\"/>", "warranty": "<circle cx=\"12\" cy=\"9\" r=\"6\"/><path d=\"m9 14-2 7 5-3 5 3-2-7\"/>", "master": "<ellipse cx=\"12\" cy=\"5\" rx=\"8\" ry=\"3\"/><path d=\"M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6\"/>", "reports": "<path d=\"M4 20V4M4 20h16\"/><path d=\"M8 16v-5M12 16V8M16 16v-3\"/>", "users": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2 20c0-3.5 3-6 7-6s7 2.5 7 6M17 5a3.5 3.5 0 0 1 0 7M22 20c0-2.6-1.6-4.6-4-5.4\"/>", "setup": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z\"/>"};
  // Menu visibility is convenience only; the backend enforces every permission.
  var NAV = [
    { id: 'dashboard', label: 'Dashboard' },
    { group: 'Operasional', id: 'orders', label: 'Order' }, { id: 'units', label: 'Unit & SN' },
    { id: 'assembly', label: 'Assembly' }, { id: 'qc', label: 'Quality Control' }, { id: 'delivery', label: 'Delivery' },
    { group: 'Purna jual', id: 'aftersales', label: 'After-Sales' }, { id: 'warranty', label: 'Garansi' },
    { group: 'Data', id: 'master', label: 'Master Data' }, { id: 'reports', label: 'Laporan' },
    { group: 'Administrasi', id: 'users', label: 'Pengguna', roles: ['SUPER_ADMIN'] }, { id: 'setup', label: 'Setup Sistem', roles: ['SUPER_ADMIN'] }
  ];
  function icon(id) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[id] || '') + '</svg>'; }
  var root = document.getElementById('app');

  function parts() { return (location.hash || '#/dashboard').replace(/^#\//, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent); }
  function route() { return parts()[0] || 'dashboard'; }

  function renderLogin(msg) {
    root.innerHTML = '<main class="auth-shell"><form class="auth-card" id="loginForm" novalidate>' +
      '<div class="auth-brand"><div class="brand-logo">HC</div><div><h1>HDe Central</h1><p>Product &amp; Business Support</p></div></div>' +
      (msg ? '<div class="banner warn" role="alert">' + H.esc(msg) + '</div>' : '') +
      '<div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="username" required></div>' +
      '<div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required></div>' +
      '<div class="field"><div class="err" id="loginErr" role="alert"></div></div>' +
      '<button class="btn primary" id="loginBtn" type="submit" style="width:100%;justify-content:center">Masuk</button></form></main>';
    document.getElementById('loginForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = document.getElementById('email').value.trim(), pw = document.getElementById('password').value;
      var err = document.getElementById('loginErr'), btn = document.getElementById('loginBtn');
      if (!email || !pw) { err.textContent = 'Email dan password wajib diisi.'; return; }
      err.textContent = ''; btn.disabled = true; btn.textContent = 'Memproses…';
      H.api('auth.login', { email: email, password: pw }).then(function (d) {
        H.token.set(d.token); H.session = d.user; start();
      }).catch(function (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = 'Masuk'; });
    });
  }

  function renderChangePassword() {
    root.innerHTML = '<main class="auth-shell"><form class="auth-card" id="pwForm" novalidate>' + '<div class="auth-brand"><div class="brand-logo">HC</div><div><h1>Ganti password</h1><p>Password sementara harus diganti sebelum Anda melanjutkan.</p></div></div>' +
      '<div class="field"><label for="op">Password saat ini</label><input id="op" type="password" autocomplete="current-password" required></div>' +
      '<div class="field"><label for="np">Password baru</label><input id="np" type="password" autocomplete="new-password" required><small class="muted">Minimal 10 karakter, mengandung huruf dan angka.</small></div>' +
      '<div class="field"><label for="np2">Ulangi password baru</label><input id="np2" type="password" autocomplete="new-password" required></div>' +
      '<div class="field"><div class="err" id="pwErr" role="alert"></div></div><button class="btn primary" type="submit" style="width:100%;justify-content:center">Simpan password</button></form></main>';
    document.getElementById('pwForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var o = document.getElementById('op').value, n = document.getElementById('np').value, n2 = document.getElementById('np2').value, err = document.getElementById('pwErr'), btn = ev.target.querySelector('.primary');
      if (!o || !n) { err.textContent = 'Semua kolom wajib diisi.'; return; }
      if (n !== n2) { err.textContent = 'Password baru dan ulangannya tidak sama.'; return; }
      err.textContent = ''; btn.disabled = true;
      H.api('auth.changePassword', { oldPassword: o, newPassword: n }).then(function () { H.session.mustChangePassword = false; H.toast('Password diganti.', 'ok'); renderShell(); })
        .catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }

  function enter() { if (H.session.mustChangePassword) renderChangePassword(); else renderShell(); }

  function renderShell() {
    var u = H.session, r = route();
    var cur = NAV.filter(function (n) { return n.id === r; })[0], title = cur ? cur.label : 'HDe Central';
    var nav = NAV.filter(function (n) { return !n.roles || n.roles.indexOf(u.role) >= 0; }).map(function (n) {
      return (n.group ? '<div class="nav-section">' + H.esc(n.group) + '</div>' : '') + '<a href="#/' + n.id + '"' + (n.id === r ? ' aria-current="page"' : '') + '>' + icon(n.id) + '<span>' + H.esc(n.label) + '</span></a>';
    }).join('');
    root.innerHTML = '<div class="shell" id="shell"><aside class="sidebar" id="sidebar"><div class="sidebar-header"><div class="brand-logo sm">HC</div><div><div class="sidebar-title">HDe Central</div><div class="sidebar-sub">Product &amp; Business Support</div></div></div><nav class="nav" aria-label="Menu utama">' + nav + '</nav>' +
      '<div class="sidebar-footer"><div class="user-mini"><span class="avatar" aria-hidden="true">' + H.esc((u.fullName || '?').trim().charAt(0).toUpperCase()) + '</span><div class="user-mini-info"><div class="fw-600 truncate">' + H.esc(u.fullName) + '</div><div class="text-xs text-muted">' + H.esc(ROLE_LABEL[u.role] || u.role) + '</div></div></div></div></aside>' +
      '<div class="scrim" id="scrim"></div><div class="main"><header class="topbar">' +
      '<div class="topbar-left"><button class="icon-btn menu-btn" id="menuBtn" aria-label="Buka menu" aria-controls="sidebar">&#9776;</button><span class="page-title" id="pageTitle">' + H.esc(title) + '</span></div>' +
      '<div class="topbar-right"><button class="btn btn-secondary btn-sm" id="logoutBtn">Keluar</button></div></header><main class="content" id="content"></main></div></div>';
    var shell = document.getElementById('shell');
    document.getElementById('menuBtn').onclick = function () { shell.classList.toggle('open'); };
    document.getElementById('scrim').onclick = function () { shell.classList.remove('open'); };
    document.getElementById('logoutBtn').onclick = function () {
      H.api('auth.logout').catch(function () {}).then(function () { H.token.clear(); H.session = null; renderLogin(); });
    };
    var page = H.pages[r] || H.pages._soon;
    var content = document.getElementById('content');
    page(content, r, NAV, parts().slice(1));
    // The topbar already shows the section title; keep the h1 for screen readers only.
    var h1 = content.querySelector('.page-head h1');
    if (h1 && h1.textContent.trim() === title) h1.className = 'sr-only';
  }

  function start() {
    if (!H.token.get()) { renderLogin(); return; }
    var p = H.session ? Promise.resolve(H.session) : H.api('system.getCurrentUser');
    p.then(function (u) { H.session = u; enter(); }).catch(function (e) {
      if (e.code !== 'UNAUTHENTICATED') H.toast(e.message, 'bad');
      renderLogin(e.code === 'UNAUTHENTICATED' ? e.message : '');
    });
  }

  H.onSessionEnd = function () { renderLogin('Sesi berakhir. Silakan login kembali.'); };
  window.addEventListener('hashchange', function () { if (H.session) enter(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !(window.google && google.script)) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  start();
})(window.HDE);
