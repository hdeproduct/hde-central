/**
 * Idempotent bootstrap. Safe to run repeatedly: never deletes data,
 * never reorders columns, only creates what is missing.
 */

/** Editor-run: copies values from the git-ignored Local.local.js into Script Properties. */
function setupScriptProperties() {
  if (typeof LOCAL_SETUP === 'undefined') throw new Error('Local.local.js tidak ada. Salin dari Local.local.example.js.');
  var props = PropertiesService.getScriptProperties();
  Object.keys(LOCAL_SETUP).forEach(function (k) { props.setProperty(k, String(LOCAL_SETUP[k])); });
  return Object.keys(LOCAL_SETUP);
}

function initializeHDeCentral() {
  var report = { startedAt: nowIso(), steps: {} };
  report.steps.database = initializeDatabase();
  report.steps.systemConfig = initializeSystemConfig();
  report.steps.masterData = initializeMasterData();
  report.steps.drive = initializeDriveFolders();
  report.steps.validation = validateDatabaseStructure();
  report.ok = report.steps.validation.ok;
  report.finishedAt = nowIso();
  auditLog('SYSTEM', 'init', 'INITIALIZE', '', '', report.ok ? 'OK' : 'ISSUES', JSON.stringify(report.steps.validation.issues), 'system');
  console.log(JSON.stringify(report));
  return report;
}

function initializeDatabase() {
  var ss = Db.spreadsheet();
  var created = [], extended = [];
  SCHEMA.forEach(function (t) {
    var sh = ss.getSheetByName(t.name);
    if (!sh) {
      sh = ss.insertSheet(t.name);
      created.push(t.name);
    }
    var width = t.columns.length;
    if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
    var existing = sh.getLastColumn() > 0 ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    if (existing.length === 0 || existing.every(function (h) { return h === ''; })) {
      sh.getRange(1, 1, 1, width).setValues([t.columns]);
    } else {
      // Append only the columns that are missing; a different order is reported by validateDatabaseStructure.
      var missing = t.columns.filter(function (c) { return existing.indexOf(c) < 0; });
      if (missing.length) {
        sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
        extended.push(t.name + ': +' + missing.join(','));
      }
    }
    var headerWidth = Math.max(width, sh.getLastColumn());
    sh.getRange(1, 1, 1, headerWidth).setFontWeight('bold').setBackground('#0f2a4a').setFontColor('#ffffff');
    sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), headerWidth).setNumberFormat('@');
    sh.setFrozenRows(1);
    if (!sh.getFilter()) sh.getRange(1, 1, Math.max(sh.getLastRow(), 2), headerWidth).createFilter();
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  return { created: created, extended: extended, total: SCHEMA.length };
}

function initializeSystemConfig() {
  var added = [];
  SEED_CONFIG.forEach(function (c) {
    if (!Db.find('M_Configuration', c.config_key)) {
      Db.insert('M_Configuration', Object.assign({ updated_at: nowIso() }, c));
      added.push(c.config_key);
    }
  });
  return { added: added };
}

function initializeMasterData() {
  var added = [];
  SEED_ROLES.forEach(function (r) {
    if (!Db.find('M_Role', r.role_id)) { Db.insert('M_Role', r); added.push(r.role_id); }
  });
  SEED_CATEGORIES.forEach(function (c) {
    if (!Db.find('M_Product_Category', c.category_id)) { Db.insert('M_Product_Category', c); added.push(c.category_id); }
  });
  return { added: added };
}

function initializeDriveFolders() {
  var created = [], reused = 0;

  function resolve(path, parent, name) {
    var key = 'drive.folder.' + path;
    var saved = Db.find('M_Configuration', key);
    if (saved && saved.config_value) {
      try { var f = DriveApp.getFolderById(saved.config_value); if (!f.isTrashed()) { reused++; return f; } } catch (e) { /* recreate below */ }
    }
    var it = parent ? parent.getFoldersByName(name) : DriveApp.getRootFolder().getFoldersByName(name);
    var folder;
    if (it.hasNext()) { folder = it.next(); reused++; }
    else { folder = parent ? parent.createFolder(name) : DriveApp.createFolder(name); created.push(path); }
    Db.upsert('M_Configuration', { config_key: key, config_value: folder.getId(), config_group: 'drive', description: 'Folder ID ' + path, updated_at: nowIso() });
    return folder;
  }

  var root = resolve(DRIVE_ROOT_NAME, null, DRIVE_ROOT_NAME);
  Object.keys(DRIVE_TREE).forEach(function (top) {
    var tf = resolve(DRIVE_ROOT_NAME + '/' + top, root, top);
    DRIVE_TREE[top].forEach(function (sub) { resolve(DRIVE_ROOT_NAME + '/' + top + '/' + sub, tf, sub); });
  });
  // Folders inherit the owner's private sharing; nothing here makes them public.
  return { created: created, reused: reused };
}

function validateDatabaseStructure() {
  var ss = Db.spreadsheet(), issues = [];
  SCHEMA.forEach(function (t) {
    var sh = ss.getSheetByName(t.name);
    if (!sh) { issues.push('Sheet hilang: ' + t.name); return; }
    var head = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    t.columns.forEach(function (c, i) {
      if (head[i] !== c) issues.push(t.name + ': kolom ' + (i + 1) + ' seharusnya "' + c + '", ditemukan "' + (head[i] || '') + '"');
    });
  });
  var cfg = Db.list('M_Configuration');
  var expected = [];
  Object.keys(DRIVE_TREE).forEach(function (top) {
    expected.push(DRIVE_ROOT_NAME + '/' + top);
    DRIVE_TREE[top].forEach(function (s) { expected.push(DRIVE_ROOT_NAME + '/' + top + '/' + s); });
  });
  expected.push(DRIVE_ROOT_NAME);
  expected.forEach(function (p) {
    if (!cfg.some(function (c) { return c.config_key === 'drive.folder.' + p && c.config_value; })) issues.push('Folder ID belum tersimpan: ' + p);
  });
  return { ok: issues.length === 0, issues: issues };
}

function getInitializationStatus() {
  var v;
  try { v = validateDatabaseStructure(); } catch (e) { return { initialized: false, ok: false, issues: [e.message] }; }
  var users = Db.list('M_User');
  return { initialized: true, ok: v.ok, issues: v.issues, sheets: SCHEMA.length, hasSuperAdmin: users.some(function (u) { return u.role_id === 'SUPER_ADMIN' && toBool(u.is_active); }) };
}
