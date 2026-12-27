import test from 'node:test';
import assert from 'node:assert/strict';
import { allowed, validPath } from '../api/_lib/rules.js';

const guest = { uid: null, level: 0 };
const suspended = { uid: 'me', level: 1 };
const member = { uid: 'me', level: 2 };
const admin = { uid: 'boss', level: 3 };

test('visitors can read public pages only, and write nothing', () => {
  for (const p of ['posters', 'verify', 'notices', 'blocked']) assert.equal(allowed(p, 'read', guest), true, p);
  for (const p of ['cvs/me', 'accounts/me', 'wapps/me', 'data/users/me', 'reports/me']) assert.equal(allowed(p, 'read', guest), false, p);
  assert.equal(allowed('posters/me', 'write', guest), false);
});

test('members can write their own records but not other people’s', () => {
  for (const c of ['posters', 'apps', 'reports', 'accounts', 'wapps', 'eapps', 'cvs', 'keys', 'ivrec']) {
    assert.equal(allowed(`${c}/me`, 'write', member), true, `${c}/me`);
    assert.equal(allowed(`${c}/other`, 'write', member), false, `${c}/other`);
  }
});

test('members cannot read other people’s accounts, reports or messages', () => {
  for (const c of ['accounts', 'reports', 'contact']) {
    assert.equal(allowed(`${c}/me`, 'read', member), true, `${c}/me`);
    assert.equal(allowed(`${c}/other`, 'read', member), false, `${c}/other`);
    assert.equal(allowed(`${c}/other`, 'read', admin), true, `admin ${c}/other`);
  }
});

test('private user data is closed to everyone else, including admins', () => {
  assert.equal(allowed('data/users/me', 'read', member), true);
  assert.equal(allowed('data/users/me', 'read', admin), false);
  assert.equal(allowed('data/users/me', 'write', admin), false);
});

test('suspended members cannot write', () => {
  assert.equal(allowed('posters/me', 'write', suspended), false);
  assert.equal(allowed('data/users/me', 'write', suspended), false);
});

test('only the board team can verify, block or post notices', () => {
  for (const p of ['verify/x', 'blocked/x', 'notices/x']) {
    assert.equal(allowed(p, 'write', member), false, p);
    assert.equal(allowed(p, 'write', admin), true, p);
  }
});

test('unsafe paths are rejected', () => {
  for (const p of ['', 'a/../b', './a', 'a//b', 'a b/c', 'x'.repeat(1001), null]) {
    assert.equal(validPath(p, true), false);
    assert.equal(validPath(p, false), false);
  }
  assert.equal(validPath('posters/me', true), true);
  assert.equal(validPath('posters', false), true);
  assert.equal(validPath('posters', true), false);
});
