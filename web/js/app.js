(function (H) {
  var ROLE_LABEL = { SUPER_ADMIN: 'Super Admin', ADMIN_HDE: 'Admin HDe', LEAD_PBS: 'Lead PBS' };
  // Menu visibility is convenience only; the backend enforces every permission.
  var ICONS = {"dashboard": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"9\" rx=\"1\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"5\" rx=\"1\"/><rect x=\"14\" y=\"12\" width=\"7\" height=\"9\" rx=\"1\"/><rect x=\"3\" y=\"16\" width=\"7\" height=\"5\" rx=\"1\"/>", "orders": "<path d=\"M6 2h9l5 5v15H6z\"/><path d=\"M14 2v6h6M9 13h7M9 17h7\"/>", "units": "<path d=\"M21 8 12 3 3 8v8l9 5 9-5z\"/><path d=\"m3 8 9 5 9-5M12 13v8\"/>", "assembly": "<path d=\"M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z\"/>", "qc": "<path d=\"M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6z\"/><path d=\"m9 12 2 2 4-4\"/>", "delivery": "<path d=\"M2 6h12v11H2zM14 10h4l4 3v4h-8\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/><circle cx=\"18\" cy=\"18\" r=\"2\"/>", "aftersales": "<path d=\"M4 13v-1a8 8 0 0 1 16 0v1\"/><path d=\"M4 13h3v5H5a1 1 0 0 1-1-1zM20 13h-3v5h2a1 1 0 0 0 1-1z\"/>", "warranty": "<circle cx=\"12\" cy=\"9\" r=\"6\"/><path d=\"m9 14-2 7 5-3 5 3-2-7\"/>", "master": "<ellipse cx=\"12\" cy=\"5\" rx=\"8\" ry=\"3\"/><path d=\"M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6\"/>", "reports": "<path d=\"M4 20V4M4 20h16\"/><path d=\"M8 16v-5M12 16V8M16 16v-3\"/>", "users": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2 20c0-3.5 3-6 7-6s7 2.5 7 6M17 5a3.5 3.5 0 0 1 0 7M22 20c0-2.6-1.6-4.6-4-5.4\"/>", "setup": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z\"/>"};
  // Menu visibility is convenience only; the backend enforces every permission.
  var NAV = [
    { id: 'dashboard', label: 'Dashboard' },
    { group: 'Operasional', id: 'po', label: 'PO' }, { id: 'orders', label: 'Order' }, { id: 'tracking', label: 'Tracking PO' }, { id: 'units', label: 'Unit & SN' }, { id: 'stock', label: 'Stok' },
    { id: 'assembly', label: 'Assembly' }, { id: 'qc', label: 'Quality Control' }, { id: 'delivery', label: 'Delivery' },
    { group: 'Purna jual', id: 'aftersales', label: 'After-Sales' }, { id: 'warranty', label: 'Garansi' },
    { group: 'Data', id: 'master', label: 'Master Data' }, { id: 'reports', label: 'Laporan' }, { id: 'guide', label: 'Panduan Pengisian' },
    { group: 'Administrasi', id: 'users', label: 'Pengguna', roles: ['SUPER_ADMIN'] }, { id: 'setup', label: 'Setup Sistem', roles: ['SUPER_ADMIN'] }
  ];
  ICONS.po = '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>';
  ICONS.tracking = '<path d="M3 5h18M3 12h18M3 19h18"/><path d="M8 3v4M8 10v4M8 17v4"/>';
  ICONS.stock = '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>';
  ICONS.guide = '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 9h8M8 13h6"/>';
  ICONS.search = '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>';
  ICONS.logout = '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>';
  ICONS.menu = '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>';
  ICONS.close = '<path d="M18 6 6 18"/><path d="M6 6l12 12"/>';
  ICONS.pin = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>';
  function icon(id) { return '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[id] || '') + '</svg>'; }
  var PIN_KEY = 'hde_central_sidebar_pinned', MOBILE_NAV = ['dashboard', 'po', 'assembly', 'delivery'];
  function pinned() { try { return localStorage.getItem(PIN_KEY) === '1'; } catch (e) { return false; } }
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
      '<button class="btn primary btn-block" id="loginBtn" type="submit">Masuk</button><p class="auth-links"><a href="#/forgot" id="forgotLink">Lupa password?</a></p>' +
      '<div id="googleBox" class="auth-google" hidden><div class="auth-or"><span>atau</span></div><div id="googleBtn"></div></div><p class="auth-footer">Akses hanya untuk pengguna yang didaftarkan Super Admin.</p></form></main>';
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
    document.getElementById('forgotLink').onclick = function (ev) { ev.preventDefault(); renderForgot(document.getElementById('email').value.trim()); };
    setupGoogle();
  }

  // Google sign-in runs only on the PWA (the GAS-hosted page cannot load Google's script) and only once GOOGLE_CLIENT_ID is configured.
  function setupGoogle() {
    if (!H.config.API_URL || (window.google && google.script)) return;
    H.api('auth.config').then(function (c) {
      if (!c.googleClientId) return;
      var box = document.getElementById('googleBox'); if (!box) return;
      var sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
      sc.onload = function () {
        google.accounts.id.initialize({ client_id: c.googleClientId, callback: function (resp) {
          var err = document.getElementById('loginErr'); if (err) err.textContent = '';
          H.api('auth.googleLogin', { credential: resp.credential }).then(function (d) { H.token.set(d.token); H.session = d.user; start(); })
            .catch(function (e) { var x = document.getElementById('loginErr'); if (x) x.textContent = e.message; });
        } });
        box.hidden = false;
        google.accounts.id.renderButton(document.getElementById('googleBtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'id', width: 300 });
      };
      document.head.appendChild(sc);
    }).catch(function () {});
  }

  function authCard(id, title, sub, body) {
    root.innerHTML = '<main class="auth-shell"><form class="auth-card" id="' + id + '" novalidate><div class="auth-brand"><div class="brand-logo">HC</div><div><h1>' + title + '</h1><p>' + sub + '</p></div></div>' + body + '</form></main>';
    return document.getElementById(id);
  }

  function renderForgot(email) {
    var f = authCard('fpForm', 'Lupa password', 'Kami kirim tautan atur ulang ke email Anda.',
      '<div class="field"><label for="fpEmail">Email terdaftar</label><input id="fpEmail" type="email" autocomplete="username" required value="' + H.esc(email || '') + '"></div>' +
      '<div class="field"><div class="err" id="fpErr" role="alert"></div><div id="fpOk"></div></div>' +
      '<button class="btn primary btn-block" type="submit">Kirim tautan</button><p class="auth-links"><a href="#/" id="backLogin">Kembali ke login</a></p>');
    document.getElementById('backLogin').onclick = function (ev) { ev.preventDefault(); renderLogin(); };
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var em = document.getElementById('fpEmail').value.trim(), err = document.getElementById('fpErr'), btn = f.querySelector('.primary');
      if (!em) { err.textContent = 'Email wajib diisi.'; return; }
      err.textContent = ''; btn.disabled = true;
      H.api('auth.forgotPassword', { email: em }).then(function () {
        document.getElementById('fpOk').innerHTML = '<div class="banner ok" role="status">Jika email terdaftar, tautan atur ulang sudah dikirim dan berlaku 30 menit. Periksa juga folder spam.</div>';
        btn.textContent = 'Kirim ulang';
      }).catch(function (e) { err.textContent = e.message; }).then(function () { btn.disabled = false; });
    });
  }

  function renderReset(email, token) {
    var f = authCard('rsForm', 'Atur ulang password', 'Buat password baru untuk ' + H.esc(email) + '.',
      '<div class="field"><label for="rp">Password baru</label><input id="rp" type="password" autocomplete="new-password" required><small class="muted">Minimal 10 karakter, mengandung huruf dan angka.</small></div>' +
      '<div class="field"><label for="rp2">Ulangi password baru</label><input id="rp2" type="password" autocomplete="new-password" required></div>' +
      '<div class="field"><div class="err" id="rsErr" role="alert"></div></div><button class="btn primary btn-block" type="submit">Simpan password</button>');
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var n = document.getElementById('rp').value, n2 = document.getElementById('rp2').value, err = document.getElementById('rsErr'), btn = f.querySelector('.primary');
      if (!n) { err.textContent = 'Password baru wajib diisi.'; return; }
      if (n !== n2) { err.textContent = 'Password baru dan ulangannya tidak sama.'; return; }
      err.textContent = ''; btn.disabled = true;
      H.api('auth.resetPassword', { email: email, token: token, newPassword: n }).then(function () { renderLogin('Password berhasil diubah. Silakan masuk dengan password baru.'); })
        .catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    });
  }

  function renderChangePassword() {
    root.innerHTML = '<main class="auth-shell"><form class="auth-card" id="pwForm" novalidate>' + '<div class="auth-brand"><div class="brand-logo">HC</div><div><h1>Ganti password</h1><p>Password sementara harus diganti sebelum Anda melanjutkan.</p></div></div>' +
      '<div class="field"><label for="op">Password saat ini</label><input id="op" type="password" autocomplete="current-password" required></div>' +
      '<div class="field"><label for="np">Password baru</label><input id="np" type="password" autocomplete="new-password" required><small class="muted">Minimal 10 karakter, mengandung huruf dan angka.</small></div>' +
      '<div class="field"><label for="np2">Ulangi password baru</label><input id="np2" type="password" autocomplete="new-password" required></div>' +
      '<div class="field"><div class="err" id="pwErr" role="alert"></div></div><button class="btn primary btn-block" type="submit">Simpan password</button></form></main>';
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

  function visibleNav(u) { return NAV.filter(function (n) { return !n.roles || n.roles.indexOf(u.role) >= 0; }); }

  function navButton(n, r) {
    return '<a class="nav-item' + (n.id === r ? ' active' : '') + '" href="#/' + n.id + '"' + (n.id === r ? ' aria-current="page"' : '') + ' title="' + H.esc(n.label) + '"><span class="nav-ico">' + icon(n.id) + '</span><span class="nav-lbl">' + H.esc(n.label) + '</span></a>';
  }

  function openMenuSearch() {
    if (!H.session) return;
    var m = H.modal('Cari menu', '<input type="search" id="msInput" class="menu-search-input" placeholder="Ketik nama menu…" aria-label="Cari menu" autocomplete="off"><div id="msList" class="menu-search-list"></div>');
    var input = m.el.querySelector('#msInput'), list = m.el.querySelector('#msList');
    function fill() {
      var q = input.value.trim().toLowerCase();
      var items = visibleNav(H.session).filter(function (n) { return !q || n.label.toLowerCase().indexOf(q) >= 0; });
      list.innerHTML = items.length ? items.map(function (n) { return navButton(n, '').replace(/ title="[^"]*"/, ''); }).join('') : H.empty('Menu tidak ditemukan', 'Coba kata kunci lain.');
    }
    input.oninput = fill; fill();
    input.onkeydown = function (e) { if (e.key === 'Enter') { var a = list.querySelector('a'); if (a) a.click(); } };
    list.onclick = function (e) { if (e.target.closest('a')) m.close(); };
  }

  function renderShell() {
    var u = H.session, r = route(), items = visibleNav(u), init = H.esc((u.fullName || '?').trim().charAt(0).toUpperCase());
    var nav = items.map(function (n) { return (n.group ? '<div class="nav-section" aria-hidden="true">' + H.esc(n.group) + '</div>' : '') + navButton(n, r); }).join('');
    var mob = items.filter(function (n) { return MOBILE_NAV.indexOf(n.id) >= 0; }).map(function (n) {
      return '<a class="mob-nav-btn' + (n.id === r ? ' active' : '') + '" href="#/' + n.id + '"><span class="mob-nav-ico">' + icon(n.id) + '</span><span class="mob-nav-lbl">' + H.esc(n.label) + '</span></a>';
    }).join('') + '<button type="button" class="mob-nav-btn" id="mobMenuBtn"><span class="mob-nav-ico">' + icon('menu') + '</span><span class="mob-nav-lbl">Menu</span></button>';
    root.innerHTML = '<div class="app-shell' + (pinned() ? ' sidebar-pinned' : '') + '" id="shell">' +
      '<header class="topbar"><div class="topbar-left"><button type="button" class="icon-btn mobile-only" id="menuBtn" aria-label="Buka menu" aria-controls="sidebar">' + icon('menu') + '</button>' +
      '<div class="topbar-brand"><div class="brand-logo sm">HC</div><span>HDe Central</span></div></div>' +
      '<div class="topbar-right"><button type="button" class="menu-search-btn" id="searchBtn" aria-label="Cari menu (Ctrl+K)">' + icon('search') + '<span>Cari menu</span><kbd>Ctrl K</kbd></button>' +
      '<div class="topbar-user"><div class="avatar" aria-hidden="true">' + init + '</div><div class="topbar-user-info"><div class="tu-name truncate">' + H.esc(u.fullName) + '</div><div class="tu-role truncate">' + H.esc(ROLE_LABEL[u.role] || u.role) + '</div></div></div>' +
      '<button type="button" class="icon-btn logout-btn" id="logoutBtn" aria-label="Keluar" title="Keluar">' + icon('logout') + '</button></div></header>' +
      '<div class="app-body"><div class="sidebar-backdrop" id="scrim"></div>' +
      '<aside class="sidebar" id="sidebar"><div class="sidebar-header"><div class="brand-logo sm">HC</div><div><div class="sidebar-title">HDe Central</div><div class="sidebar-sub">Product &amp; Business Support</div></div>' +
      '<button type="button" class="sidebar-close mobile-only" id="closeBtn" aria-label="Tutup menu">' + icon('close') + '</button></div>' +
      '<nav class="sidebar-nav" aria-label="Menu utama">' + nav + '</nav>' +
      '<div class="sidebar-pin"><button type="button" class="nav-item" id="pinBtn" aria-pressed="' + pinned() + '"><span class="nav-ico">' + icon('pin') + '</span><span class="nav-lbl" id="pinLbl">' + (pinned() ? 'Ciutkan menu' : 'Sematkan menu') + '</span></button></div>' +
      '<div class="sidebar-footer"><div class="user-mini"><div class="avatar" aria-hidden="true">' + init + '</div><div class="user-mini-info"><div class="truncate fw-600">' + H.esc(u.fullName) + '</div><div class="truncate text-xs text-muted">' + H.esc(ROLE_LABEL[u.role] || u.role) + '</div></div></div>' +
      '<button type="button" class="btn btn-secondary sidebar-logout" id="logoutBtn2">Keluar</button></div></aside>' +
      '<div class="main-col"><main class="main-content" id="content"></main><nav class="mobile-bottom-nav mobile-only" aria-label="Navigasi cepat">' + mob + '</nav></div></div></div>';
    var shell = document.getElementById('shell');
    function drawer(open) { shell.classList.toggle('open', open); }
    document.getElementById('menuBtn').onclick = function () { drawer(true); };
    document.getElementById('mobMenuBtn').onclick = function () { drawer(true); };
    document.getElementById('closeBtn').onclick = function () { drawer(false); };
    document.getElementById('scrim').onclick = function () { drawer(false); };
    document.getElementById('sidebar').addEventListener('click', function (e) { if (e.target.closest('a.nav-item')) drawer(false); });
    document.getElementById('searchBtn').onclick = openMenuSearch;
    document.getElementById('pinBtn').onclick = function () {
      var on = !shell.classList.contains('sidebar-pinned');
      try { localStorage.setItem(PIN_KEY, on ? '1' : '0'); } catch (e) {}
      shell.classList.toggle('sidebar-pinned', on); this.setAttribute('aria-pressed', on);
      document.getElementById('pinLbl').textContent = on ? 'Ciutkan menu' : 'Sematkan menu'; this.blur();
    };
    function logout() { H.api('auth.logout').catch(function () {}).then(function () { H.token.clear(); H.session = null; renderLogin(); }); }
    document.getElementById('logoutBtn').onclick = function () { H.confirmBox('Anda akan keluar dari akun ini. Lanjutkan?', 'Keluar').then(function (ok) { if (ok) logout(); }); };
    document.getElementById('logoutBtn2').onclick = logout;
    var page = H.pages[r] || H.pages._soon;
    page(document.getElementById('content'), r, NAV, parts().slice(1));
  }

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k' && H.session && !H.session.mustChangePassword && document.getElementById('shell')) { e.preventDefault(); openMenuSearch(); }
  });

  function start() {
    var rs = /^#\/reset\?email=([^&]+)&token=([0-9a-f]+)$/.exec(location.hash);
    if (rs) { // the link is single-use: drop it from the address bar and history entry
      var em = decodeURIComponent(rs[1]), tk = rs[2];
      history.replaceState(null, '', location.pathname + location.search);
      H.token.clear(); H.session = null; renderReset(em, tk); return;
    }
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
