/**
 * API controller. One transport-agnostic entry: apiDispatch(requestJson) -> responseJson.
 * Used by google.script.run (GAS web app) and doPost (PWA fetch), so business logic exists once.
 * Request: { action, payload, token }.  Response: { success, data, message } | { success:false, error:{code,message} }.
 */
var API_ROUTES = {
  'auth.login': { open: true, fn: function (ctx, p) { return Auth.login(p); } },
  'auth.logout': { perm: null, fn: function (ctx, p, token) { return Auth.logout(token); } },
  'auth.changePassword': { perm: null, fn: function (ctx, p) { return Auth.changePassword(ctx, p); } },
  'system.getCurrentUser': { perm: 'system.getCurrentUser', fn: function (ctx) { return ctx; } },
  'system.getStatus': { perm: 'system.getStatus', fn: function () { return getInitializationStatus(); } },
  'system.initialize': { perm: 'system.manage', fn: function (ctx) { return initializeHDeCentral(); } },
  'system.getConfiguration': {
    perm: 'system.manage',
    fn: function () { return Db.list('M_Configuration').filter(function (c) { return c.config_group !== 'drive'; }); }
  }
};

function handleRequest(req) {
  try {
    var route = API_ROUTES[req && req.action];
    if (!route) throw new AppError('NOT_FOUND', 'Aksi tidak dikenal.', 404);
    var ctx = null;
    if (!route.open) {
      ctx = Auth.authenticate(req.token);
      // perm null = any signed-in user.
      if (route.perm && !rbacCan(ctx.role, route.perm)) {
        auditLog('AUTH', ctx.userId, 'FORBIDDEN', '', '', req.action, 'Akses ditolak', ctx.email);
        throw new AppError('FORBIDDEN', 'Anda tidak memiliki akses.', 403);
      }
    }
    return { success: true, data: route.fn(ctx, req.payload || {}, req.token), message: 'Operation successful' };
  } catch (e) {
    if (e instanceof AppError) return { success: false, error: { code: e.code, message: e.message } };
    console.error(String(e && e.stack || e));
    return { success: false, error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan sistem.' } };
  }
}

function apiDispatch(requestJson) {
  var req;
  try { req = JSON.parse(requestJson); } catch (e) {
    return JSON.stringify({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Request tidak valid.' } });
  }
  return JSON.stringify(handleRequest(req));
}
