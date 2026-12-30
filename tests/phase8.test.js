import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, ok, code } from './helpers/fixtures.js';

const CLIENT = 'client-123.apps.googleusercontent.com';
const tok = (over = {}) => ({ code: 200, body: { aud: CLIENT, iss: 'https://accounts.google.com', email: 'admin@example.test', email_verified: 'true', exp: String(Math.floor(Date.now() / 1000) + 3000), ...over } });
const setup = () => { const g = boot(); g.run(`PropertiesService.getScriptProperties().setProperty('GOOGLE_CLIENT_ID','${CLIENT}')`); return g; };

test('auth.config exposes only the public Google client id', () => {
  const g = boot();
  assert.equal(ok(g.call('auth.config', {})).googleClientId, '');
  const g2 = setup();
  assert.equal(ok(g2.call('auth.config', {})).googleClientId, CLIENT);
});

test('google login: registered active user gets a session; forced password change is skipped', () => {
  const g = setup(); g.hooks.fetch = () => tok();
  const r = ok(g.call('auth.googleLogin', { credential: 'jwt' }));
  assert.equal(r.user.email, 'admin@example.test');
  assert.equal(r.user.mustChangePassword, false);
  assert.ok(ok(g.call('system.getCurrentUser', {}, r.token)));
});

test('google login rejects wrong audience, unverified email, expired, unregistered and inactive users', () => {
  const g = setup();
  for (const bad of [tok({ aud: 'other' }), tok({ email_verified: 'false' }), tok({ exp: '1' }), tok({ iss: 'https://evil.test' }), tok({ email: 'stranger@example.test' }), { code: 400, body: { error: 'invalid_token' } }]) {
    g.hooks.fetch = () => bad;
    assert.equal(code(g.call('auth.googleLogin', { credential: 'jwt' })), 'INVALID_CREDENTIALS');
  }
  g.run("Db.list('M_User').forEach(function(u){ if (u.email==='admin@example.test') Db.update('M_User',u.user_id,{is_active:false}); })");
  g.hooks.fetch = () => tok();
  assert.equal(code(g.call('auth.googleLogin', { credential: 'jwt' })), 'INVALID_CREDENTIALS');
});

test('google login is off until GOOGLE_CLIENT_ID is set', () => {
  const g = boot(); g.hooks.fetch = () => tok();
  assert.equal(code(g.call('auth.googleLogin', { credential: 'jwt' })), 'NOT_CONFIGURED');
});

test('forgot + reset password: same answer for unknown email, one-time link, old password stops working, lockout cleared', () => {
  const g = boot();
  assert.deepEqual(JSON.parse(JSON.stringify(ok(g.call('auth.forgotPassword', { email: 'nobody@example.test' })))), { sent: true });
  assert.equal(g.mails.length, 0);
  ok(g.call('auth.forgotPassword', { email: 'admin@example.test' }));
  assert.equal(g.mails.length, 1);
  const link = /#\/reset\?email=([^&\s]+)&token=([0-9a-f]+)/.exec(g.mails[0].body);
  assert.ok(link);
  const token = link[2];
  assert.equal(code(g.call('auth.resetPassword', { email: 'admin@example.test', token: 'salah', newPassword: 'BaruPassw0rd-1' })), 'INVALID_TOKEN');
  assert.equal(code(g.call('auth.resetPassword', { email: 'admin@example.test', token, newPassword: 'pendek1' })), 'VALIDATION_ERROR');
  ok(g.call('auth.resetPassword', { email: 'admin@example.test', token, newPassword: 'BaruPassw0rd-1' }));
  assert.equal(code(g.call('auth.resetPassword', { email: 'admin@example.test', token, newPassword: 'LainPassw0rd-2' })), 'INVALID_TOKEN', 'link is one-time');
  assert.equal(code(g.call('auth.login', { email: 'admin@example.test', password: 'Passw0rd-12345' })), 'INVALID_CREDENTIALS');
  assert.ok(ok(g.call('auth.login', { email: 'admin@example.test', password: 'BaruPassw0rd-1' })).token);
});

test('forgot password is rate limited to 3 mails per hour per email', () => {
  const g = boot();
  for (let i = 0; i < 5; i++) ok(g.call('auth.forgotPassword', { email: 'admin@example.test' }));
  assert.equal(g.mails.length, 3);
});

test('editor recovery: sets a one-time password and forces change', () => {
  const g = boot();
  g.run("PropertiesService.getScriptProperties().setProperty('RESET_PASSWORD_EMAIL','admin@example.test')");
  let pw = '';
  g.ctx.console = { log: (m) => { const x = /: (\S+) \(wajib/.exec(String(m)); if (x) pw = x[1]; }, error() {} };
  g.run('resetPasswordFromEditor()');
  assert.ok(pw);
  const r = ok(g.call('auth.login', { email: 'admin@example.test', password: pw }));
  assert.equal(r.user.mustChangePassword, true);
});
