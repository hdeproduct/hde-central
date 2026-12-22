import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
test('build: GAS and PWA outputs share the same code', () => {
  execFileSync('node', ['scripts/build.mjs'], { cwd: root, env: { ...process.env, HDE_API_URL: 'https://example.test/exec' } });
  const gas = readFileSync(root + 'src/Index.html', 'utf8');
  const pwaApi = readFileSync(root + 'dist/js/api.js', 'utf8');
  assert.ok(gas.includes(pwaApi.trim()), 'api.js must be identical in both targets');
  assert.ok(gas.includes("API_URL: ''"), 'GAS build must not embed the PWA URL');
  assert.ok(readFileSync(root + 'dist/js/config.js', 'utf8').includes('https://example.test/exec'));
  for (const f of ['index.html', 'manifest.json', 'sw.js', '_headers']) assert.ok(existsSync(root + 'dist/' + f), f);
  JSON.parse(readFileSync(root + 'dist/manifest.json', 'utf8'));
});
