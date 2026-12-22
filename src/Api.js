/**
 * API controller. One transport-agnostic entry: apiDispatch(requestJson) -> responseJson.
 * Used by google.script.run (GAS web app) and doPost (PWA fetch), so business logic exists once.
 * Request: { action, payload, token }.  Response: { success, data, message } | { success:false, error:{code,message} }.
 */
var API_ROUTES = {
  'auth.login': { open: true, fn: function (ctx, p) { return Auth.login(p); } },
  'auth.logout': { perm: null, fn: function (ctx, p, token) { return Auth.logout(token); } },
  'auth.changePassword': { perm: null, fn: function (ctx, p, token) { return Auth.changePassword(ctx, p, token); } },
  'system.getCurrentUser': { perm: 'system.getCurrentUser', fn: function (ctx) { return ctx; } },
  'system.getStatus': { perm: 'system.getStatus', fn: function () { return getInitializationStatus(); } },
  'system.initialize': { perm: 'system.manage', fn: function (ctx) { return initializeHDeCentral(); } },
  'master.list': { perm: 'master.list', fn: function (c, p) { return Master.list(c, p); } },
  'master.get': { perm: 'master.get', fn: function (c, p) { return Master.get(c, p); } },
  'master.create': { perm: 'master.create', fn: function (c, p) { return Master.create(c, p); } },
  'master.update': { perm: 'master.update', fn: function (c, p) { return Master.update(c, p); } },
  'order.list': { perm: 'order.list', fn: function (c, p) { return Orders.list(c, p); } },
  'order.getDetail': { perm: 'order.getDetail', fn: function (c, p) { return Orders.getDetail(c, p); } },
  'order.create': { perm: 'order.create', fn: function (c, p) { return Orders.create(c, p); } },
  'order.update': { perm: 'order.update', fn: function (c, p) { return Orders.update(c, p); } },
  'order.updateStatus': { perm: 'order.updateStatus', fn: function (c, p) { return Orders.updateStatus(c, p); } },
  'order.addItem': { perm: 'order.addItem', fn: function (c, p) { return Orders.addItem(c, p); } },
  'order.updateItem': { perm: 'order.updateItem', fn: function (c, p) { return Orders.updateItem(c, p); } },
  'unit.generate': { perm: 'unit.generate', fn: function (c, p) { return Units.generate(c, p); } },
  'unit.list': { perm: 'unit.list', fn: function (c, p) { return Units.list(c, p); } },
  'unit.updateSerial': { perm: 'unit.updateSerial', fn: function (c, p) { return Units.updateSerial(c, p); } },
  'unit.getHistory': { perm: 'unit.getHistory', fn: function (c, p) { return Units.getHistory(c, p); } },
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
      if (ctx.mustChangePassword && ['auth.changePassword', 'auth.logout', 'system.getCurrentUser'].indexOf(req.action) < 0) {
        throw new AppError('PASSWORD_CHANGE_REQUIRED', 'Anda harus mengganti password terlebih dahulu.', 403);
      }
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
