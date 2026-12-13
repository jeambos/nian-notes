import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDb } from './support/d1.mjs';
import {
  authenticateRequest, changePassword, getUserTokenVersion, hashPassword, releasePasswordAttempt,
  reservePasswordAttempt, setUserEmail, signSessionToken, verifySessionToken,
} from '../functions/_lib/auth.js';
import { onRequestPut as saveProfile } from '../functions/api/profile.js';
import { onRequestPost as logout } from '../functions/api/auth/logout.js';
import { onRequestPost as verifyOtp } from '../functions/api/auth/email-code/verify.js';
import { apiFetch, getCachedUser, getStoredToken, lockLocalSession, setCachedUser, setStoredToken } from '../assets/garden/markdown.js';

const author = { id: 'u_test', username: 'author', displayName: 'Author', color: 'orange', role: 'author' };
const secret = 'test-session-key';
async function fixture(t) {
  const { db, sqlite } = await createTestDb();
  t.after(() => sqlite.close());
  const oldHash = await hashPassword('original-password');
  sqlite.prepare('INSERT INTO users (id,username,display_name,password_hash,color,role,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(author.id, author.username, author.displayName, oldHash, author.color, author.role, 0);
  return { db, sqlite, env: { DB: db, SESSION_SECRET: secret }, oldHash };
}

function request(path, token, method = 'GET', body) {
  return new Request(new URL(path, 'https://example.test'), {
    method, headers: { Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined,
  });
}

test('an ordinary profile save overlapping a password rotation cannot restore the prior password or renew its old session', async t => {
  const { db, sqlite, env, oldHash } = await fixture(t);
  const token = await signSessionToken(author, secret);
  const newHash = await hashPassword('replacement-password');
  const prepare = db.prepare;
  const batch = db.batch;
  let saving = false;
  let rotated = false;
  db.prepare = sql => {
    if (sql.includes('SET display_name = COALESCE')) saving = true;
    return prepare(sql);
  };
  db.batch = async statements => {
    if (saving) {
      saving = false;
      rotated = await changePassword(db, author.id, oldHash, newHash, 0);
    }
    return batch(statements);
  };
  const res = await saveProfile({ env, request: request('/api/profile', token, 'PUT', { displayName: 'Renamed' }) });
  assert.equal(res.status, 409);
  assert.equal(rotated, true);
  assert.equal(sqlite.prepare('SELECT password_hash FROM users').get().password_hash, newHash);
  assert.equal(res.headers.get('Set-Cookie'), null);
  assert.equal(await authenticateRequest(request('/api/auth/me', token), env), null);
  assert.equal(await changePassword(db, author.id, oldHash, 'unused', 0), false);
  assert.equal(await getUserTokenVersion(db, author.id), 1);
});

test('changing recovery email or password consumes outstanding challenges and invalidates earlier sessions', async t => {
  const { db, sqlite, oldHash } = await fixture(t);
  const writeChallenge = sqlite.prepare('INSERT OR REPLACE INTO app_config (key,value) VALUES (?,?)');
  const key = `login_otp:${author.id}`;
  await setUserEmail(db, author.id, 'original@example.test');
  writeChallenge.run(key, '{}');
  await setUserEmail(db, author.id, 'next@example.test', { revokeExisting: true });
  assert.equal(sqlite.prepare('SELECT value FROM app_config WHERE key = ?').get(key), undefined);
  assert.equal(await getUserTokenVersion(db, author.id), 1);
  writeChallenge.run(key, '{}');
  assert.equal(await changePassword(db, author.id, oldHash, await hashPassword('new-password'), 1), true);
  assert.equal(sqlite.prepare('SELECT value FROM app_config WHERE key = ?').get(key), undefined);
  assert.equal(await getUserTokenVersion(db, author.id), 2);
});

test('profile fields, password and session version commit together', async t => {
  t.mock.method(console, 'error', () => {});
  const { db, sqlite, env, oldHash } = await fixture(t);
  const token = await signSessionToken(author, secret);
  const updates = { displayName: 'Changed', isolationEnabled: false, emojiSlots: ['moon'],
    currentPassword: 'original-password', newPassword: 'new-password' };
  const save = () => saveProfile({ env, request: request('/api/profile', token, 'PUT', updates) });
  sqlite.exec(`CREATE TRIGGER temporary_storage_failure BEFORE INSERT ON app_config
    WHEN NEW.key = 'user_emojis:u_test' BEGIN SELECT RAISE(ABORT, 'test storage unavailable'); END`);
  assert.equal((await save()).status, 500);
  assert.equal(await getUserTokenVersion(db, author.id), 0);
  const original = sqlite.prepare('SELECT display_name, password_hash FROM users').get();
  assert.equal(original.display_name, author.displayName);
  assert.equal(original.password_hash, oldHash);
  sqlite.exec('DROP TRIGGER temporary_storage_failure');
  const result = await save();
  assert.equal(result.status, 200);
  const body = await result.json();
  assert.equal(body.isolationEnabled, false);
  assert.deepEqual(body.user.emojiSlots, ['moon']);
  assert.equal((await authenticateRequest(request('/', body.token), env)).user.displayName, 'Changed');
  assert.equal(await authenticateRequest(request('/', token), env), null);
});

test('attempts are reserved atomically before password or email verification', async t => {
  const { db, sqlite, env } = await fixture(t);
  const attempts = await Promise.all(Array.from({ length: 10 }, () =>
    reservePasswordAttempt(db, { accountKey: author.id, ip: 'local-test' })));
  assert.equal(attempts.filter(a => a.allowed).length, 8);
  await releasePasswordAttempt(db, attempts[0].reservations);
  assert.ok((await reservePasswordAttempt(db, { accountKey: author.id, ip: 'local-test' })).allowed);

  await setUserEmail(db, author.id, 'user@example.test');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nian-otp:${secret}:${author.id}:123456`));
  const challenge = {
    hash: Buffer.from(hash).toString('hex'), tokenVersion: 0, email: 'user@example.test',
    sentAt: Date.now(), expiresAt: Date.now() + 600000, attempts: 0,
  };
  const key = `login_otp:${author.id}`;
  const insert = sqlite.prepare('INSERT OR REPLACE INTO app_config (key,value) VALUES (?,?)');
  const check = code => verifyOtp({ env, request: request('/verify', '', 'POST', { userId: author.id, code }) });
  insert.run(key, JSON.stringify(challenge));
  assert.equal((await check('123456')).status, 200);
  assert.equal((await check('123456')).status, 401);
  insert.run(key, JSON.stringify(challenge));
  await Promise.all(Array.from({ length: 7 }, () => check('000000')));
  assert.equal(JSON.parse(sqlite.prepare('SELECT value FROM app_config WHERE key = ?').get(key).value).attempts, 5);
  assert.equal((await check('123456')).status, 401);
});

test('logout from a device revokes its whole session family and leaves another device signed in', async t => {
  const { env } = await fixture(t);
  const token = await signSessionToken(author, secret);
  const claims = await verifySessionToken(token, secret);
  const renewed = await signSessionToken(author, secret, 0, { sessionId: claims.sid });
  const other = await signSessionToken(author, secret);
  const locked = new Request('https://example.test', { headers: { Cookie: `garden_session=${token}; nian_logged_out=1` } });
  assert.equal(await authenticateRequest(locked, env), null);
  const result = await logout({ env, request: new Request('https://example.test', {
    method: 'POST', headers: { 'X-Nian-Logout': claims.logout },
  }) });
  assert.equal(result.status, 200);
  assert.equal(await authenticateRequest(request('/', token), env), null);
  assert.equal(await authenticateRequest(request('/', renewed), env), null);
  assert.equal((await authenticateRequest(request('/', other), env)).user.id, author.id);
});

test('offline logout keeps a personal draft and completes revocation before reading the next session', async t => {
  function storage() {
    const values = new Map();
    return { get length() { return values.size; }, key: i => [...values.keys()][i],
      getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  }
  const names = ['localStorage', 'sessionStorage', 'document', 'location', 'fetch'];
  const previous = names.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  t.after(() => names.forEach((key, i) => {
    if (previous[i]) Object.defineProperty(globalThis, key, previous[i]);
    else delete globalThis[key];
  }));
  for (const [key, value] of Object.entries({ localStorage: storage(), sessionStorage: storage(), document: {},
    location: { protocol: 'https:' } })) Object.defineProperty(globalThis, key, { configurable: true, value });
  const token = await signSessionToken(author, secret);
  setStoredToken(token);
  setCachedUser(author);
  localStorage.setItem('nian_single_draft_v1', JSON.stringify({ userId: author.id, rawText: 'private draft' }));
  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(lockLocalSession(), /offline/);
  assert.equal(getStoredToken(), '');
  assert.equal(getCachedUser(), null);
  assert.equal(localStorage.getItem('nian_single_draft_v1'), null);
  assert.match(localStorage.getItem(`nian_single_draft_v1:${author.id}`), /private draft/);
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    if (url.endsWith('logout')) assert.ok(options.headers['X-Nian-Logout']);
    return Response.json(url.endsWith('login') ? { user: author, token } : { authenticated: false });
  };
  assert.deepEqual(await apiFetch('/nian/api/auth/me'), { authenticated: false });
  assert.deepEqual(calls, ['/nian/api/auth/logout', '/nian/api/auth/me']);
  await apiFetch('/nian/api/auth/login', { method: 'POST' });
  setStoredToken(token);
  assert.equal(getStoredToken(), token);
});
