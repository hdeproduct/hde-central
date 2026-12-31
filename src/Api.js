/**
 * API controller. One transport-agnostic entry: apiDispatch(requestJson) -> responseJson.
 * Used by google.script.run (GAS web app) and doPost (PWA fetch), so business logic exists once.
 * Request: { action, payload, token }.  Response: { success, data, message } | { success:false, error:{code,message} }.
 */
var API_ROUTES = {
  'auth.login': { open: true, fn: function (ctx, p) { return Auth.login(p); } },
  'auth.config': { open: true, fn: function (ctx, p) { return Auth.publicConfig(); } },
  'auth.googleLogin': { open: true, fn: function (ctx, p) { return Auth.googleLogin(p); } },
  'auth.forgotPassword': { open: true, fn: function (ctx, p) { return Auth.forgotPassword(p); } },
  'auth.resetPassword': { open: true, fn: function (ctx, p) { return Auth.resetPassword(p); } },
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
  'unit.assignSerials': { perm: 'unit.assignSerials', fn: function (c, p) { return Batch.assignSerials(c, p); } },
  'assembly.readyForQc': { perm: 'assembly.readyForQc', fn: function (c, p) { return Batch.readyForQc(c, p); } },
  'qc.bulkPass': { perm: 'qc.bulkPass', fn: function (c, p) { return Batch.qcPass(c, p); } },
  'order.listTracking': { perm: 'order.listTracking', fn: function (c, p) { return Batch.listTracking(c, p); } },
  'po.create': { perm: 'po.create', fn: function (c, p) { return Po.create(c, p); } },
  'po.addItem': { perm: 'po.addItem', fn: function (c, p) { return Po.addItem(c, p); } },
  'po.list': { perm: 'po.list', fn: function (c, p) { return Po.list(c, p); } },
  'po.get': { perm: 'po.get', fn: function (c, p) { return Po.get(c, p); } },
  'po.listAtMabel': { perm: 'po.listAtMabel', fn: function (c, p) { return Po.listAtMabel(c, p); } },
  'po.toStock': { perm: 'po.toStock', fn: function (c, p) { return Po.toStock(c, p); } },
  'stock.receive': { perm: 'stock.receive', fn: function (c, p) { return Stock.receive(c, p); } },
  'stock.issue': { perm: 'stock.issue', fn: function (c, p) { return Stock.issue(c, p); } },
  'stock.transfer': { perm: 'stock.transfer', fn: function (c, p) { return Stock.transfer(c, p); } },
  'stock.setMin': { perm: 'stock.setMin', fn: function (c, p) { return Stock.setMin(c, p); } },
  'stock.listSummary': { perm: 'stock.listSummary', fn: function (c, p) { return Stock.listSummary(c, p); } },
  'stock.listUnits': { perm: 'stock.listUnits', fn: function (c, p) { return Stock.listUnits(c, p); } },
  'stock.listMoves': { perm: 'stock.listMoves', fn: function (c, p) { return Stock.listMoves(c, p); } },
  'unit.updateSerial': { perm: 'unit.updateSerial', fn: function (c, p) { return Units.updateSerial(c, p); } },
  'unit.getHistory': { perm: 'unit.getHistory', fn: function (c, p) { return Units.getHistory(c, p); } },
  'assembly.list': { perm: 'assembly.list', fn: function (c, p) { return Assembly.list(c, p); } },
  'assembly.getHistory': { perm: 'assembly.getHistory', fn: function (c, p) { return Assembly.getHistory(c, p); } },
  'assembly.assign': { perm: 'assembly.assign', fn: function (c, p) { return Assembly.assign(c, p); } },
  'assembly.updateProgress': { perm: 'assembly.updateProgress', fn: function (c, p) { return Assembly.updateProgress(c, p); } },
  'assembly.complete': { perm: 'assembly.complete', fn: function (c, p) { return Assembly.complete(c, p); } },
  'assembly.cancel': { perm: 'assembly.cancel', fn: function (c, p) { return Assembly.cancel(c, p); } },
  'qc.listTemplates': { perm: 'qc.listTemplates', fn: function (c, p) { return Qc.listTemplates(c, p); } },
  'qc.getTemplate': { perm: 'qc.getTemplate', fn: function (c, p) { return Qc.getTemplate(c, p); } },
  'qc.createTemplate': { perm: 'qc.createTemplate', fn: function (c, p) { return Qc.createTemplate(c, p); } },
  'qc.setTemplateActive': { perm: 'qc.setTemplateActive', fn: function (c, p) { return Qc.setTemplateActive(c, p); } },
  'qc.getQueue': { perm: 'qc.getQueue', fn: function (c, p) { return Qc.getQueue(c, p); } },
  'qc.createInspection': { perm: 'qc.createInspection', fn: function (c, p) { return Qc.createInspection(c, p); } },
  'qc.submitResult': { perm: 'qc.submitResult', fn: function (c, p) { return Qc.submitResult(c, p); } },
  'qc.list': { perm: 'qc.list', fn: function (c, p) { return Qc.list(c, p); } },
  'qc.getDetail': { perm: 'qc.getDetail', fn: function (c, p) { return Qc.getDetail(c, p); } },
  'qc.getHistory': { perm: 'qc.getHistory', fn: function (c, p) { return Qc.getHistory(c, p); } },
  'delivery.list': { perm: 'delivery.list', fn: function (c, p) { return Delivery.list(c, p); } },
  'delivery.getDetail': { perm: 'delivery.getDetail', fn: function (c, p) { return Delivery.getDetail(c, p); } },
  'delivery.getEligibleUnits': { perm: 'delivery.getEligibleUnits', fn: function (c, p) { return Delivery.eligibleUnits(c, p); } },
  'delivery.create': { perm: 'delivery.create', fn: function (c, p) { return Delivery.create(c, p); } },
  'delivery.addUnits': { perm: 'delivery.addUnits', fn: function (c, p) { return Delivery.addUnits(c, p); } },
  'delivery.removeUnits': { perm: 'delivery.removeUnits', fn: function (c, p) { return Delivery.removeUnits(c, p); } },
  'delivery.updateStatus': { perm: 'delivery.updateStatus', fn: function (c, p) { return Delivery.updateStatus(c, p); } },
  'delivery.confirmReceived': { perm: 'delivery.confirmReceived', fn: function (c, p) { return Delivery.confirmReceived(c, p); } },
  'user.list': { perm: 'user.manage', fn: function (c, p) { return Users.list(c, p); } },
  'user.create': { perm: 'user.manage', fn: function (c, p) { return Users.create(c, p); } },
  'user.setActive': { perm: 'user.manage', fn: function (c, p) { return Users.setActive(c, p); } },
  'user.changeRole': { perm: 'user.manage', fn: function (c, p) { return Users.changeRole(c, p); } },
  'user.resetPassword': { perm: 'user.manage', fn: function (c, p) { return Users.resetPassword(c, p); } },
  'unit.getDetail': { perm: 'unit.getDetail', fn: function (c, p) { return Units.getDetail(c, p); } },
  'dashboard.summary': { perm: 'dashboard.summary', fn: function (c, p) { return Dashboard.summary(c, p); } },
  'case.list': { perm: 'case.list', fn: function (c, p) { return AfterSales.list(c, p); } },
  'case.getDetail': { perm: 'case.getDetail', fn: function (c, p) { return AfterSales.getDetail(c, p); } },
  'case.create': { perm: 'case.create', fn: function (c, p) { return AfterSales.create(c, p); } },
  'case.update': { perm: 'case.update', fn: function (c, p) { return AfterSales.update(c, p); } },
  'case.updateStatus': { perm: 'case.updateStatus', fn: function (c, p) { return AfterSales.updateStatus(c, p); } },
  'case.addLog': { perm: 'case.addLog', fn: function (c, p) { return AfterSales.addLog(c, p); } },
  'case.linkReplacement': { perm: 'case.linkReplacement', fn: function (c, p) { return AfterSales.linkReplacement(c, p); } },
  'warranty.list': { perm: 'warranty.list', fn: function (c, p) { return Warranty.list(c, p); } },
  'warranty.getHistory': { perm: 'warranty.getHistory', fn: function (c, p) { return Warranty.getHistory(c, p); } },
  'warranty.verify': { perm: 'warranty.verify', fn: function (c, p) { return Warranty.verify(c, p); } },
  'warranty.create': { perm: 'warranty.create', fn: function (c, p) { return Warranty.create(c, p); } },
  'warranty.update': { perm: 'warranty.update', fn: function (c, p) { return Warranty.update(c, p); } },
  'warranty.void': { perm: 'warranty.void', fn: function (c, p) { return Warranty.void(c, p); } },
  'warranty.claim': { perm: 'warranty.claim', fn: function (c, p) { return Warranty.claim(c, p); } },
  'document.list': { perm: 'document.list', fn: function (c, p) { return Documents.list(c, p); } },
  'document.upload': { perm: 'document.upload', fn: function (c, p) { return Documents.upload(c, p); } },
  'document.getFile': { perm: 'document.getFile', fn: function (c, p) { return Documents.getFile(c, p); } },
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
