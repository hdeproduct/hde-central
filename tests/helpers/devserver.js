// Local dev/QA only: serves dist/ and runs the real backend code on the in-memory Apps Script mock at POST /api.
// Data is volatile and seeded with sample rows for screenshots; nothing here touches Google.
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createGas } from './gas.js';
import { fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';

const g = createGas();
g.run(`var TEST_HASH=function(pw,salt){var h=salt;for(var i=0;i<1500;i++){h=Utilities.base64Encode(Utilities.computeHmacSha256Signature(h+i,pw));}return h;}`);
g.run('initializeHDeCentral()');
for (const [email, role] of [['admin@example.test', 'ADMIN_HDE'], ['lead@example.test', 'LEAD_PBS'], ['boss@example.test', 'SUPER_ADMIN']]) {
  g.run(`Db.insert('M_User',{user_id:newId('USR'),full_name:'${role}',email:'${email}',role_id:'${role}',is_active:true,password_salt:'s',password_hash:TEST_HASH('Passw0rd-12345','s'),must_change_password:false})`);
}
if (process.argv.includes('--seed')) {
  const t = g.call('auth.login', { email: 'admin@example.test', password: 'Passw0rd-12345' }).data.token;
  const c = (a, p) => { const r = g.call(a, p, t); if (!r.success) throw new Error(a + JSON.stringify(r)); return r.data; };
  const cat = c('master.list', { entity: 'category' }).rows[0];
  const cus = c('master.create', { entity: 'customer', data: { customer_name: 'Contoh Customer A', city: 'Jakarta' } });
  const prod = c('master.create', { entity: 'product', data: { category_id: cat.category_id, product_code: 'DEMO-1', product_name: 'Contoh Produk', model: 'X1', requires_assembly: false } });
  const o = c('order.create', { customer_id: cus.customer_id, order_date: '2026-12-01', target_delivery: '2026-12-30', po_number: 'PO-CONTOH', items: [{ product_id: prod.product_id, quantity: 3 }] }).order;
  c('order.updateStatus', { order_id: o.order_id, status: 'VALIDATED' }); c('order.updateStatus', { order_id: o.order_id, status: 'CONFIRMED' });
  const pic = c('master.create', { entity: 'pic', data: { pic_name: 'Budi Teknisi', department: 'Produksi' } });
  c('master.create', { entity: 'vendor', data: { vendor_name: 'Vendor Contoh' } });
  const p2 = c('master.create', { entity: 'product', data: { category_id: cat.category_id, product_code: 'DEMO-2', product_name: 'Produk Rakit', model: 'R2', requires_assembly: true, assembly_type_default: 'INTERNAL' } });
  c('qc.createTemplate', { category_id: cat.category_id, template_name: 'Checklist Contoh', version: '1', effective_date: '2026-01-01', items: [{ item_name: 'Pemeriksaan fisik', inspection_method: 'Visual' }, { item_name: 'Fungsi daya', inspection_method: 'Uji nyala' }, { item_name: 'Aksesori lengkap', is_mandatory: false }] });
  const o2 = c('order.create', { customer_id: cus.customer_id, order_date: '2026-12-05', target_delivery: '2026-12-28', po_number: 'PO-RAKIT', items: [{ product_id: p2.product_id, quantity: 3 }] }).order;
  c('order.updateStatus', { order_id: o2.order_id, status: 'VALIDATED' }); c('order.updateStatus', { order_id: o2.order_id, status: 'CONFIRMED' });
  const us = c('unit.list', { order_id: o2.order_id, sort: 'unit_id', dir: 'asc' }).rows;
  us.forEach((u, i) => c('unit.updateSerial', { unit_id: u.unit_id, serial_number: 'RK-00' + (i + 1) }));
  c('assembly.assign', { unit_ids: [us[0].unit_id, us[1].unit_id], pic_id: pic.pic_id, target_date: '2026-12-10', start_date: '2026-12-06' });
  const asm = c('assembly.list', {}).rows; c('assembly.updateProgress', { assembly_id: asm[0].assembly_id, progress_percent: 60, description: 'Rangka dan panel terpasang', activity_date: '2026-12-07' });
  c('assembly.complete', { assembly_id: asm[1].assembly_id, completion_date: '2026-12-09' });
}
const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(g.ctx.apiDispatch(b)); }); return;
  }
  const path = req.url.split('?')[0];
  const p = join(dist, path === '/' ? 'index.html' : path);
  if (!p.startsWith(dist) || !existsSync(p) || statSync(p).isDirectory()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', types[extname(p)] || 'application/octet-stream'); res.end(readFileSync(p));
}).listen(8801, () => console.log('dev server on 8801'));
