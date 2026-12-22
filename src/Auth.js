/**
 * App-level authentication. The web app runs as ANYONE_ANONYMOUS, so Google identity
 * is not available: users are registered in M_User and sign in with email + password.
 * shortcut: a deactivated user keeps a live session until it expires (<= session_ttl_seconds); upgrade by tracking sessions per user.
 */
var Auth = (function () {
  var HASH_ROUNDS = 1500;

  function cfgNum(key, dflt) {
    var c = Db.find('M_Configuration', key);
    var n = c ? Number(c.config_value) : NaN;
    return isFinite(n) ? n : dflt;
  }

  function hashPassword(password, salt) {
    var h = salt;
    for (var i = 0; i < HASH_ROUNDS; i++) {
      h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + i, password));
    }
    return h;
  }

  function randomToken() {
    return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  }

  /** One-time password (letters + digits, passes the policy) with its salt and hash. */
  function newCredentials() {
    var temp = randomToken().slice(0, 14) + 'a1', salt = randomToken();
    return { temp: temp, salt: salt, hash: hashPassword(temp, salt) };
  }

  function checkPolicy(pw) {
    if (typeof pw !== 'string' || pw.length < 10) throw new AppError('VALIDATION_ERROR', 'Password minimal 10 karakter.');
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) throw new AppError('VALIDATION_ERROR', 'Password harus mengandung huruf dan angka.');
  }

  function findByEmail(email) {
    var e = String(email || '').trim().toLowerCase();
    var users = Db.list('M_User');
    for (var i = 0; i < users.length; i++) if (String(users[i].email).toLowerCase() === e) return users[i];
    return null;
  }

  function publicUser(u) {
    return { userId: u.user_id, fullName: u.full_name, email: u.email, role: u.role_id, mustChangePassword: toBool(u.must_change_password) };
  }

  function login(p) {
    requireFields(p, ['email', 'password']);
    var cache = CacheService.getScriptCache();
    var lockKey = 'fail:' + sha256Hex(String(p.email).toLowerCase());
    var fails = Number(cache.get(lockKey) || 0);
    if (fails >= cfgNum('auth.max_failed_logins', 5)) throw new AppError('LOCKED', 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.', 429);

    var u = findByEmail(p.email);
    var ok = !!u && toBool(u.is_active) && u.password_hash && hashPassword(String(p.password), u.password_salt) === u.password_hash;
    if (!ok) {
      cache.put(lockKey, String(fails + 1), cfgNum('auth.lockout_seconds', 900));
      auditLog('AUTH', String(p.email).toLowerCase(), 'LOGIN_FAILED', '', '', '', 'Login gagal', 'anonymous');
      throw new AppError('INVALID_CREDENTIALS', 'Email atau password salah.', 401);
    }
    cache.remove(lockKey);
    var ttl = Math.min(cfgNum('auth.session_ttl_seconds', 7200), 21600);
    var token = randomToken();
    var user = publicUser(u);
    cache.put('sess:' + sha256Hex(token), JSON.stringify(user), ttl);
    Db.update('M_User', u.user_id, { last_login_at: nowIso() });
    auditLog('AUTH', u.user_id, 'LOGIN', '', '', '', 'Login berhasil', u.email);
    return { token: token, expiresInSeconds: ttl, user: user };
  }

  function authenticate(token) {
    if (!token || typeof token !== 'string') throw new AppError('UNAUTHENTICATED', 'Silakan login.', 401);
    var raw = CacheService.getScriptCache().get('sess:' + sha256Hex(token));
    if (!raw) throw new AppError('UNAUTHENTICATED', 'Sesi berakhir. Silakan login kembali.', 401);
    return JSON.parse(raw);
  }

  function logout(token) {
    if (token) CacheService.getScriptCache().remove('sess:' + sha256Hex(token));
    return {};
  }

  function changePassword(ctx, p, token) {
    requireFields(p, ['oldPassword', 'newPassword']);
    checkPolicy(p.newPassword);
    var u = Db.find('M_User', ctx.userId);
    if (!u || hashPassword(String(p.oldPassword), u.password_salt) !== u.password_hash) {
      throw new AppError('INVALID_CREDENTIALS', 'Password lama salah.', 401);
    }
    var salt = randomToken();
    Db.update('M_User', u.user_id, { password_salt: salt, password_hash: hashPassword(p.newPassword, salt), must_change_password: false, updated_at: nowIso() });
    auditLog('M_User', u.user_id, 'CHANGE_PASSWORD', '', '', '', 'Password diubah', ctx.email);
    // Same token keeps working: clear the "must change" flag in the cached session.
    if (token) CacheService.getScriptCache().put('sess:' + sha256Hex(token), JSON.stringify(Object.assign({}, ctx, { mustChangePassword: false })), Math.min(cfgNum('auth.session_ttl_seconds', 7200), 21600));
    return {};
  }

  /** Editor-run once after initializeHDeCentral(). Prints a one-time password to the execution log. */
  function createInitialSuperAdmin() {
    var email = getProp('INITIAL_ADMIN_EMAIL', true), name = getProp('INITIAL_ADMIN_NAME') || 'Super Admin';
    if (findByEmail(email)) return 'SUPER_ADMIN sudah ada, tidak dibuat ulang.';
    var cred = newCredentials(), temp = cred.temp;
    Db.insert('M_User', {
      user_id: newId('USR'), full_name: name, email: email, role_id: 'SUPER_ADMIN', is_active: true,
      password_salt: cred.salt, password_hash: cred.hash, must_change_password: true, created_at: nowIso(), updated_at: nowIso()
    });
    auditLog('M_User', email, 'CREATE_SUPER_ADMIN', '', '', '', 'Super admin awal dibuat', 'system');
    console.log('Password sementara untuk ' + email + ': ' + temp + ' (wajib diganti saat login pertama)');
    return 'Dibuat. Lihat Execution log untuk password sementara.';
  }

  return { newCredentials: newCredentials, findByEmail: findByEmail, login: login, logout: logout, authenticate: authenticate, changePassword: changePassword, createInitialSuperAdmin: createInitialSuperAdmin };
})();

function createInitialSuperAdmin() { return Auth.createInitialSuperAdmin(); }
