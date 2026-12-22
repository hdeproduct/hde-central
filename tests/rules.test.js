import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({});
for (const f of ['Util.js', 'Rules.js']) vm.runInContext(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), ctx);
const r = (code) => vm.runInContext(code, ctx);

test('dates: months clamp to month end, warranty ends the day before the anniversary', () => {
  assert.equal(r("addMonths('2026-01-31', 1)"), '2026-02-28');
  assert.equal(r("addMonths('2024-01-31', 1)"), '2024-02-29');
  assert.equal(r("addMonths('2026-11-15', 3)"), '2027-02-15');
  assert.equal(r("warrantyEnd('2026-01-01', 12)"), '2026-12-31');
  assert.equal(r("warrantyEnd('2026-03-15', 6)"), '2026-09-14');
  assert.equal(r("isIsoDate('2026-02-30')"), false);
});

test('warranty status is computed from dates; VOID wins', () => {
  const w = (s, e, st = 'ACTIVE') => `({warranty_start:'${s}',warranty_end:'${e}',warranty_status:'${st}'})`;
  assert.equal(r(`warrantyStatus(${w('2026-01-01', '2026-12-31')}, '2026-06-01', 30)`), 'ACTIVE');
  assert.equal(r(`warrantyStatus(${w('2026-01-01', '2026-12-31')}, '2026-12-01', 30)`), 'EXPIRING_SOON');
  assert.equal(r(`warrantyStatus(${w('2026-01-01', '2026-12-31')}, '2026-12-31', 30)`), 'EXPIRING_SOON'); // last day still covered
  assert.equal(r(`warrantyStatus(${w('2026-01-01', '2026-12-31')}, '2027-01-01', 30)`), 'EXPIRED');
  assert.equal(r(`warrantyStatus(${w('2026-06-01', '2027-05-31')}, '2026-05-31', 30)`), 'NOT_STARTED');
  assert.equal(r(`warrantyStatus(${w('', '')}, '2026-05-31', 30)`), 'NOT_STARTED');
  assert.equal(r(`warrantyStatus(${w('2026-01-01', '2026-12-31', 'VOID')}, '2026-06-01', 30)`), 'VOID');
});

test('files: real signature decides the type; names are sanitized', () => {
  assert.equal(r('sniffMime([0x25,0x50,0x44,0x46,0x2d])'), 'application/pdf');
  assert.equal(r('sniffMime([0xff,0xd8,0xff,0xe0])'), 'image/jpeg');
  assert.equal(r('sniffMime([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])'), 'image/png');
  assert.equal(r('sniffMime([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50])'), 'image/webp');
  assert.equal(r('sniffMime([0x4d,0x5a,0x90,0x00])'), ''); // Windows executable
  assert.equal(r('sniffMime([])'), '');
  assert.equal(r("sanitizeFileName('../../etc/pass wd.pdf')"), 'pass_wd.pdf');
  assert.equal(r("sanitizeFileName('C:\\\\x\\\\laporan QC (1).pdf')"), 'laporan_QC_1_.pdf');
  assert.equal(r("sanitizeFileName('')"), 'file');
});

test('case workflow: only listed transitions', () => {
  assert.equal(r("canCaseTransition('OPEN','CLOSED')"), false);
  assert.equal(r("canCaseTransition('RESOLVED','CLOSED')"), true);
  assert.equal(r("canCaseTransition('RESOLVED','IN_PROGRESS')"), true);
  assert.equal(r("canCaseTransition('CLOSED','IN_PROGRESS')"), false);
  assert.equal(r("canCaseTransition('REJECTED','OPEN')"), false);
});

test('sortRows compares numeric text as numbers', () => {
  assert.equal(r("sortRows([{a:'10'},{a:'9'},{a:'100'}],'a','asc',['a']).map(function(x){return x.a}).join()"), '9,10,100');
});
