(function (H) {
  var ROLE_LABEL = { SUPER_ADMIN: 'Super Admin', ADMIN_HDE: 'Admin HDe', LEAD_PBS: 'Lead PBS' };
  // Menu visibility is convenience only; the backend enforces every permission.
  var NAV = [
    { id: 'dashboard', label: 'Dashboard' }, { id: 'orders', label: 'Order' }, { id: 'units', label: 'Unit & SN' },
    { id: 'assembly', label: 'Assembly' }, { id: 'qc', label: 'Quality Control' }, { id: 'delivery', label: 'Delivery' },
    { id: 'aftersales', label: 'After-Sales' }, { id: 'warranty', label: 'Garansi' }, { id: 'master', label: 'Master Data' },
    { id: 'reports', label: 'Laporan' }, { id: 'users', label: 'Pengguna', roles: ['SUPER_ADMIN'] }, { id: 'setup', label: 'Setup Sistem', roles: ['SUPER_ADMIN'] }
  ];
  var root = document.getElementById('app');

  function parts() { return (location.hash || '#/dashboard').replace(/^#\//, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent); }
  function route() { return parts()[0] || 'dashboard'; }

  function renderLogin(msg) {
    root.innerHTML = '<main class="login"><form class="card" id="loginForm" novalidate>' +
      '<h1>HDe Central</h1><p class="sub">Masuk untuk melanjutkan</p>' +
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
    root.innerHTML = '<main class="login"><form class="card" id="pwForm" novalidate><h1>Ganti password</h1><p class="sub">Password sementara harus diganti sebelum Anda melanjutkan.</p>' +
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
    var nav = NAV.filter(function (n) { return !n.roles || n.roles.indexOf(u.role) >= 0; }).map(function (n) {
      return '<a href="#/' + n.id + '"' + (n.id === r ? ' aria-current="page"' : '') + '>' + H.esc(n.label) + '</a>';
    }).join('');
    root.innerHTML = '<div class="shell" id="shell"><aside class="sidebar" id="sidebar"><div class="brand">HDe Central</div><nav class="nav" aria-label="Menu utama">' + nav + '</nav></aside>' +
      '<div class="scrim" id="scrim"></div><div class="main"><header class="topbar">' +
      '<button class="btn menu-btn" id="menuBtn" aria-label="Buka menu" aria-controls="sidebar">Menu</button><div class="grow"></div>' +
      '<div><strong>' + H.esc(u.fullName) + '</strong> <span class="muted">' + H.esc(ROLE_LABEL[u.role] || u.role) + '</span></div>' +
      '<button class="btn" id="logoutBtn">Keluar</button></header><main class="content" id="content"></main></div></div>';
    var shell = document.getElementById('shell');
    document.getElementById('menuBtn').onclick = function () { shell.classList.toggle('open'); };
    document.getElementById('scrim').onclick = function () { shell.classList.remove('open'); };
    document.getElementById('logoutBtn').onclick = function () {
      H.api('auth.logout').catch(function () {}).then(function () { H.token.clear(); H.session = null; renderLogin(); });
    };
    var page = H.pages[r] || H.pages._soon;
    page(document.getElementById('content'), r, NAV, parts().slice(1));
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
