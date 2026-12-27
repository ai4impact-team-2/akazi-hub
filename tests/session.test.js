import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, checkPassword, sessionCookie, currentUser, secret } from '../api/_lib/session.js';
import { body, fail, sameOrigin } from '../api/_lib/http.js';

// Made-up values for these tests only. The database is replaced with an in-memory stand-in.
process.env.SESSION_SECRET = 'test-only-'.repeat(4);
process.env.KV_REST_API_URL = 'https://kv.test';
process.env.KV_REST_API_TOKEN = 'test-only';
let db = {};
globalThis.fetch = async (url, { body }) => {
  assert.equal(url, 'https://kv.test/pipeline');
  return Response.json(JSON.parse(body).map(([, key]) => ({ result: db[key] ?? null })));
};
const withCookie = (cookie) => new Request('https://akazi.test/api/auth', { headers: { cookie } });
const signIn = (uid) => sessionCookie(uid).split(';')[0];

test('passwords are checked against a salted hash', async () => {
  const stored = await hashPassword('correct horse');
  assert.ok(!stored.includes('correct horse'));
  assert.notEqual(stored, await hashPassword('correct horse'));
  assert.equal(await checkPassword('correct horse', stored), true);
  assert.equal(await checkPassword('wrong horse', stored), false);
  assert.equal(await checkPassword('anything', null), false);
});

test('a signed cookie logs the person in with the right level', async () => {
  db = { 'u:a': '{"name":"Aline"}', 'u:b': '{"name":"Ben"}', owner: 'a' };
  assert.equal((await currentUser(withCookie(signIn('a')))).level, 4);
  assert.equal((await currentUser(withCookie(signIn('b')))).level, 2);
  db['d:blocked/b'] = '{"on":true}';
  assert.equal((await currentUser(withCookie(signIn('b')))).level, 1);
});

test('a forged, altered or missing cookie is signed out', async () => {
  db = { 'u:a': '{"name":"Aline"}', 'u:b': '{"name":"Ben"}', owner: 'a' };
  const sig = signIn('b').split('.')[1];
  const forged = Buffer.from(JSON.stringify({ uid: 'a', exp: Date.now() + 1e9 })).toString('base64url');
  for (const c of [`akazi_s=${forged}.${sig}`, `akazi_s=${forged}`, 'akazi_s=', 'other=1']) {
    assert.equal((await currentUser(withCookie(c))).level, 0, c);
  }
});

test('log-ins from before an account was secured stop working', async () => {
  db = { 'u:a': JSON.stringify({ name: 'Aline', since: Date.now() + 5000 }) };
  assert.equal((await currentUser(withCookie(signIn('a')))).uid, null);
});

test('a short session secret is refused', () => {
  const good = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'short';
  try { assert.throws(secret, { status: 503 }); } finally { process.env.SESSION_SECRET = good; }
});

test('requests from other sites are refused', () => {
  const from = (origin) => sameOrigin(new Request('https://akazi.test/api/auth', { headers: { origin } }));
  assert.equal(from('https://akazi.test'), true);
  assert.equal(from('https://evil.test'), false);
  assert.equal(from('null'), false);
});

test('bad request bodies are rejected and server errors stay private', async (t) => {
  const post = (b) => new Request('https://akazi.test', { method: 'POST', body: b });
  await assert.rejects(body(post('{oops')), { status: 400 });
  await assert.rejects(body(post('x'.repeat(11)), 10), { status: 413 });
  t.mock.method(console, 'error', () => {});
  const r = fail(new Error('internal detail'));
  assert.equal(r.status, 500);
  assert.ok(!(await r.text()).includes('internal detail'));
});
