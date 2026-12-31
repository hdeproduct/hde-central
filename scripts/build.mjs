// Builds one frontend into two targets: src/Index.html (GAS, inlined) and dist/ (PWA for Cloudflare Pages).
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = join(root, 'web');
const JS = ['config', 'api', 'ui', 'pages', 'pages-master', 'pages-orders', 'pages-ops', 'pages-after', 'pages-report', 'pages-track', 'pages-stock', 'pages-po', 'app'];
const apiUrl = process.env.HDE_API_URL || (existsSync(join(root, 'build.config.local.json')) ? JSON.parse(readFileSync(join(root, 'build.config.local.json'), 'utf8')).apiUrl : '');
const buildId = new Date().toISOString().replace(/\D/g, '').slice(0, 14);

const css = readFileSync(join(web, 'css/app.css'), 'utf8');
const js = JS.map((f) => readFileSync(join(web, `js/${f}.js`), 'utf8'));
const html = readFileSync(join(web, 'index.html'), 'utf8').replace(/\r\n/g, '\n'); // CRLF checkouts (autocrlf) would break the tag replacements below
if (js.some((s) => /<\/script/i.test(s))) throw new Error('JS contains </script>, cannot inline');

// GAS: everything inlined, API_URL stays empty so google.script.run is used.
const gas = html
  .replace('<link rel="manifest" href="manifest.json">\n', '').replace('<link rel="icon" href="assets/icon.svg" type="image/svg+xml">\n', '').replace('<link rel="apple-touch-icon" href="assets/icon-192.png">\n', '')
  .replace('<!--@CSS-->', `<style>${css}</style>`)
  .replace('<!--@JS-->', `<script>${js.join('\n')}</script>`);
writeFileSync(join(root, 'src/Index.html'), gas);

// PWA: separate files, API_URL injected.
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'css'), { recursive: true });
mkdirSync(join(dist, 'js'), { recursive: true });
cpSync(join(web, 'assets'), join(dist, 'assets'), { recursive: true });
cpSync(join(web, 'manifest.json'), join(dist, 'manifest.json'));
writeFileSync(join(dist, 'css/app.css'), css);
JS.forEach((f, i) => writeFileSync(join(dist, `js/${f}.js`), f === 'config' ? js[i].replace("API_URL: ''", `API_URL: ${JSON.stringify(apiUrl)}`) : js[i]));
writeFileSync(join(dist, 'sw.js'), readFileSync(join(web, 'sw.js'), 'utf8').replace('__BUILD__', buildId));
writeFileSync(join(dist, 'index.html'), html
  .replace('<!--@CSS-->', '<link rel="stylesheet" href="css/app.css">')
  .replace('<!--@JS-->', JS.map((f) => `<script src="js/${f}.js"></script>`).join('\n')));
writeFileSync(join(dist, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob:; connect-src 'self' https://accounts.google.com/gsi/ https://script.google.com https://script.googleusercontent.com; frame-src https://accounts.google.com/gsi/; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\n/index.html\n  Cache-Control: no-cache\n/sw.js\n  Cache-Control: no-cache\n/\n  Cache-Control: no-cache\n/js/*\n  Cache-Control: public, max-age=300\n/css/*\n  Cache-Control: public, max-age=300\n/assets/*\n  Cache-Control: public, max-age=86400\n`);
console.log(`built: src/Index.html, dist/ (build ${buildId}, apiUrl ${apiUrl ? 'set' : 'EMPTY'})`);
