import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load(file, names) {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8') + `;this.__x={${names.join(',')}}`, ctx);
  return ctx.__x;
}
const { SCHEMA, SEED_ROLES, SEED_CATEGORIES, SEED_CONFIG, DRIVE_TREE } = load('Schema.js', ['SCHEMA', 'SEED_ROLES', 'SEED_CATEGORIES', 'SEED_CONFIG', 'DRIVE_TREE']);
const { rbacCan } = load('Rbac.js', ['rbacCan']);

test('schema: unique table names, unique columns, pk is first column', () => {
  const names = SCHEMA.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of SCHEMA) {
    assert.equal(new Set(t.columns).size, t.columns.length, `${t.name} duplicate column`);
    assert.equal(t.columns[0], t.pk, `${t.name} pk must be column 1 (Db.list relies on it)`);
  }
});

test('schema: every foreign key points to an existing table and own column', () => {
  const by = Object.fromEntries(SCHEMA.map((t) => [t.name, t]));
  for (const t of SCHEMA) for (const [col, ref] of t.fks) {
    assert.ok(t.columns.includes(col), `${t.name}.${col} missing`);
    assert.ok(by[ref], `${t.name}.${col} -> unknown table ${ref}`);
  }
});

test('schema: contains every sheet from the spec', () => {
  const need = 'M_Product M_Product_Category M_Customer M_Vendor M_PIC M_QC_TEMPLATE M_QC_TEMPLATE_ITEM M_User M_Role M_Configuration T_Order T_Order_Item T_Unit T_Assembly T_Assembly_Log T_QC T_QC_Detail T_Delivery T_Delivery_Item T_AfterSales T_AfterSales_Log T_Warranty T_Document T_Activity_Log'.split(' ');
  const have = SCHEMA.map((t) => t.name);
  for (const n of need) assert.ok(have.includes(n), n);
});

test('seed: roles, categories, config keys unique and roles cover RBAC', () => {
  for (const [rows, key] of [[SEED_ROLES, 'role_id'], [SEED_CATEGORIES, 'category_id'], [SEED_CONFIG, 'config_key']]) {
    assert.equal(new Set(rows.map((r) => r[key])).size, rows.length);
  }
  assert.equal(SEED_ROLES.map((r) => r.role_id).sort().join(), 'ADMIN_HDE,LEAD_PBS,SUPER_ADMIN');
  assert.equal(SEED_CATEGORIES.length, 5);
});

test('drive tree: matches spec (9 top folders, 28 subfolders)', () => {
  assert.equal(Object.keys(DRIVE_TREE).length, 9);
  assert.equal(Object.values(DRIVE_TREE).flat().length, 28);
});

test('rbac: SUPER_ADMIN full, ADMIN_HDE operational, LEAD_PBS read-only', () => {
  assert.ok(rbacCan('SUPER_ADMIN', 'system.manage'));
  assert.ok(rbacCan('ADMIN_HDE', 'order.create'));
  assert.ok(rbacCan('ADMIN_HDE', 'qc.submitResult'));
  assert.ok(!rbacCan('ADMIN_HDE', 'system.manage'));
  assert.ok(!rbacCan('ADMIN_HDE', 'system.initialize'));
  assert.ok(rbacCan('LEAD_PBS', 'order.list'));
  assert.ok(rbacCan('LEAD_PBS', 'order.getDetail'));
  assert.ok(rbacCan('LEAD_PBS', 'dashboard.getOverview'));
  assert.ok(!rbacCan('LEAD_PBS', 'order.create'));
  assert.ok(!rbacCan('LEAD_PBS', 'qc.submitResult'));
  assert.ok(!rbacCan('LEAD_PBS', 'system.manage'));
  assert.ok(!rbacCan('UNKNOWN', 'order.list'));
  assert.ok(!rbacCan('SUPER_ADMIN', undefined));
});
