/** User administration (SUPER_ADMIN only, enforced by the route permission). Temporary passwords are returned once and never stored in plain text. */
var Users = (function () {
  function pub(u) {
    return { user_id: u.user_id, full_name: u.full_name, email: u.email, role_id: u.role_id, is_active: toBool(u.is_active), must_change_password: toBool(u.must_change_password), last_login_at: u.last_login_at };
  }

  function list() { return Db.list('M_User').map(pub); }

  function create(ctx, p) {
    requireFields(p, ['full_name', 'email', 'role_id']);
    var email = clip(p.email, 150).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('VALIDATION_ERROR', 'Format email tidak valid.');
    return Db.tx(function (tx) {
      var role = tx.find('M_Role', p.role_id);
      if (!role || !activeOnly(role)) throw new AppError('VALIDATION_ERROR', 'Role tidak valid.');
      if (tx.list('M_User').some(function (u) { return String(u.email).toLowerCase() === email; })) throw new AppError('DUPLICATE', 'Email sudah terdaftar.');
      var cred = Auth.newCredentials();
      var u = tx.insert('M_User', { user_id: newId('USR'), full_name: clip(p.full_name, 150), email: email, role_id: role.role_id, is_active: true, password_salt: cred.salt, password_hash: cred.hash, must_change_password: true, created_at: nowIso(), updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('M_User', u.user_id, 'CREATE', 'role_id', '', role.role_id, email, ctx.email));
      return { user: pub(u), temporaryPassword: cred.temp };
    });
  }

  function guardLastSuperAdmin(tx, target) {
    if (target.role_id !== 'SUPER_ADMIN') return;
    var others = tx.list('M_User').filter(function (u) { return u.user_id !== target.user_id && u.role_id === 'SUPER_ADMIN' && toBool(u.is_active); });
    if (!others.length) throw new AppError('INVALID_STATE', 'Harus ada minimal satu SUPER_ADMIN aktif.');
  }

  function setActive(ctx, p) {
    requireFields(p, ['user_id']);
    return Db.tx(function (tx) {
      var u = tx.find('M_User', p.user_id);
      if (!u) throw new AppError('NOT_FOUND', 'Pengguna tidak ditemukan.', 404);
      var on = toBool(p.is_active);
      if (!on) {
        if (u.user_id === ctx.userId) throw new AppError('INVALID_STATE', 'Anda tidak dapat menonaktifkan akun sendiri.');
        guardLastSuperAdmin(tx, u);
      }
      var after = tx.update('M_User', u.user_id, { is_active: on, updated_at: nowIso() }).after;
      tx.insert('T_Activity_Log', auditEntry('M_User', u.user_id, on ? 'ACTIVATE' : 'DEACTIVATE', 'is_active', u.is_active, on, '', ctx.email));
      return pub(after);
    });
  }

  function changeRole(ctx, p) {
    requireFields(p, ['user_id', 'role_id']);
    return Db.tx(function (tx) {
      var u = tx.find('M_User', p.user_id), role = tx.find('M_Role', p.role_id);
      if (!u) throw new AppError('NOT_FOUND', 'Pengguna tidak ditemukan.', 404);
      if (!role || !activeOnly(role)) throw new AppError('VALIDATION_ERROR', 'Role tidak valid.');
      if (u.role_id === 'SUPER_ADMIN' && role.role_id !== 'SUPER_ADMIN') guardLastSuperAdmin(tx, u);
      var after = tx.update('M_User', u.user_id, { role_id: role.role_id, updated_at: nowIso() }).after;
      tx.insert('T_Activity_Log', auditEntry('M_User', u.user_id, 'UPDATE', 'role_id', u.role_id, role.role_id, '', ctx.email));
      return pub(after);
    });
  }

  function resetPassword(ctx, p) {
    requireFields(p, ['user_id']);
    return Db.tx(function (tx) {
      var u = tx.find('M_User', p.user_id);
      if (!u) throw new AppError('NOT_FOUND', 'Pengguna tidak ditemukan.', 404);
      var cred = Auth.newCredentials();
      tx.update('M_User', u.user_id, { password_salt: cred.salt, password_hash: cred.hash, must_change_password: true, updated_at: nowIso() });
      tx.insert('T_Activity_Log', auditEntry('M_User', u.user_id, 'RESET_PASSWORD', '', '', '', '', ctx.email));
      return { temporaryPassword: cred.temp };
    });
  }

  return { list: list, create: create, setActive: setActive, changeRole: changeRole, resetPassword: resetPassword };
})();
