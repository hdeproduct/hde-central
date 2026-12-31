/**
 * Role -> permission map. Pure: no Apps Script globals.
 * Permission = "module.action". '*' matches anything, 'order.*' matches a module,
 * '*.list' / '*.get*' style matches an action pattern across modules.
 */
var ROLE_PERMISSIONS = {
  SUPER_ADMIN: ['*'],
  ADMIN_HDE: [
    'system.getCurrentUser', 'system.getStatus',
    'dashboard.*', 'order.*', 'unit.*', 'assembly.*', 'qc.*', 'delivery.*', 'case.*', 'warranty.*',
    'document.*', 'report.*', 'master.*', 'stock.*', 'po.*'
  ],
  LEAD_PBS: [
    'system.getCurrentUser', 'system.getStatus',
    'dashboard.*', 'report.*', 'audit.*',
    '*.list', '*.list*', '*.get*', 'warranty.verify'
  ]
};

function rbacCan(role, permission) {
  var rules = ROLE_PERMISSIONS[role];
  if (!rules || typeof permission !== 'string') return false;
  var parts = permission.split('.');
  var mod = parts[0], act = parts[1] || '';
  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    if (r === '*' || r === permission) return true;
    var rp = r.split('.');
    var modOk = rp[0] === '*' || rp[0] === mod;
    var actOk = rp[1] === '*' || rp[1] === act || (rp[1] && rp[1].slice(-1) === '*' && act.indexOf(rp[1].slice(0, -1)) === 0);
    if (rp.length === 2 && modOk && actOk) return true;
  }
  return false;
}
