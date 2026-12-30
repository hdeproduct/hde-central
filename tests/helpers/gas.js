// In-memory Apps Script runtime: loads the real src/*.js (alphabetical, like clasp) into one vm context.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import crypto from 'node:crypto';

const srcDir = fileURLToPath(new URL('../../src/', import.meta.url));

function fmt(d, _tz, pattern) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return pattern.replace("yyyy-MM-dd'T'HH:mm:ssXXX", `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+07:00`).replace('yyyy-MM-dd', `${p.year}-${p.month}-${p.day}`).replace('yyyy', p.year);
}

class Sheet {
  constructor(name) { this.name = name; this.grid = []; this.frozen = 0; this.filter = null; }
  get cols() { return this.grid.reduce((m, r) => Math.max(m, r.length), 0); }
  getLastRow() { let l = 0; this.grid.forEach((r, i) => { if (r.some((v) => v !== '' && v != null)) l = i + 1; }); return l; }
  getLastColumn() { return this.cols; }
  getMaxColumns() { return Math.max(this.cols, 26); }
  getMaxRows() { return Math.max(this.grid.length, 1000); }
  insertColumnsAfter() {}
  setFrozenRows(n) { this.frozen = n; }
  getFilter() { return this.filter; }
  getRange(r, c, nr = 1, nc = 1) {
    const s = this;
    const chain = { setFontWeight: () => chain, setBackground: () => chain, setFontColor: () => chain, setNumberFormat: () => chain, createFilter() { s.filter = {}; return chain; } };
    return Object.assign(chain, {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (s.grid[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; })),
      setValues: (vals) => { vals.forEach((row, i) => { const g = (s.grid[r - 1 + i] = s.grid[r - 1 + i] || []); row.forEach((v, j) => { g[c - 1 + j] = v; }); }); return chain; }
    });
  }
  appendRow(row) { this.grid[this.getLastRow()] = row.slice(); }
}

export function createGas() {
  const sheets = [new Sheet('Sheet1')];
  const props = { SPREADSHEET_ID: 'TEST' };
  const cache = new Map();
  const folders = [];
  let nextFolder = 1;
  const files = new Map(); let nextFile = 1;
  const mkFolder = (name, parent) => { const f = { id: 'F' + nextFolder++, name, parent, trashed: false }; folders.push(f);
    return { createFile: (b) => mkFolder.file(f.id, b), getId: () => f.id, isTrashed: () => f.trashed, createFolder: (n) => mkFolder(n, f.id), getFoldersByName: (n) => { const m = folders.filter((x) => x.parent === f.id && x.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => mkFolder.wrap(m[i++]) }; } }; };
  mkFolder.file = (folderId, b) => { const id = 'FILE' + nextFile++; files.set(id, { folderId, ...b, sharing: null }); return { getId: () => id }; };
  mkFolder.wrap = (f) => ({ createFile: (b) => mkFolder.file(f.id, b), getId: () => f.id, isTrashed: () => f.trashed, createFolder: (n) => mkFolder(n, f.id), getFoldersByName: (n) => { const m = folders.filter((x) => x.parent === f.id && x.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => mkFolder.wrap(m[i++]) }; } });
  const ss = {
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(n); sheets.push(s); return s; },
    getSheets: () => sheets,
    deleteSheet: (s) => sheets.splice(sheets.indexOf(s), 1)
  };
  const root = { getFoldersByName: (n) => { const m = folders.filter((x) => !x.parent && x.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => mkFolder.wrap(m[i++]) }; } };
  const mails = [], hooks = { fetch: () => ({ code: 400, body: {} }) };
  const ctx = {
    console,
    SpreadsheetApp: { openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    UrlFetchApp: { fetch: (url) => { const r = hooks.fetch(url); return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.body) }; } },
    MailApp: { sendEmail: (m) => { mails.push(m); } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) || null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    DriveApp: { getFileById: (id) => { const f = files.get(id); if (!f) throw new Error('nf'); return { getBlob: () => ({ getBytes: () => f.bytes }) }; }, getRootFolder: () => root, createFolder: (n) => mkFolder(n, null), getFolderById: (id) => { const f = folders.find((x) => x.id === id); if (!f) throw new Error('not found'); return mkFolder.wrap(f); } },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: fmt,
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, text) => [...crypto.createHash('sha256').update(text).digest()].map((b) => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: (msg, key) => [...crypto.createHmac('sha256', key).update(msg).digest()],
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
      base64Decode: (s) => { if (!/^[A-Za-z0-9+/=\s]*$/.test(s)) throw new Error('bad'); return [...Buffer.from(s, 'base64')].map((b) => (b > 127 ? b - 256 : b)); },
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString('base64')
    }
  };
  vm.createContext(ctx);
  for (const f of readdirSync(srcDir).filter((x) => x.endsWith('.js') && !x.includes('example')).sort()) vm.runInContext(readFileSync(srcDir + f, 'utf8'), ctx, { filename: f });
  const call = (action, payload, token) => JSON.parse(ctx.apiDispatch(JSON.stringify({ action, payload, token })));
  return { ctx, sheets, folders, files, mails, hooks, call, run: (code) => vm.runInContext(code, ctx) };
}
