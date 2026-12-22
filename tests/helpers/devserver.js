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
