// Accounts and sessions: scrypt password hashes, HMAC-signed httpOnly cookie.
import { scrypt as _scrypt, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
export { createHmac, timingSafeEqual };
import { promisify } from 'node:util';
import { cmd, pipe, getDoc } from './kv.js';

const scrypt = promisify(_scrypt);
const COOKIE = 'akazi_s';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw Object.assign(new Error('SESSION_SECRET is not set'), { status: 503 });
  return s;
}
const b64u = (buf) => Buffer.from(buf).toString('base64url');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const h = await scrypt(pw, salt, 64);
  return `s1$${b64u(salt)}$${b64u(h)}`;
}
export async function checkPassword(pw, stored) {
  const [, salt, hash] = String(stored || '').split('$');
  if (!salt || !hash) return false;
  const h = await scrypt(pw, Buffer.from(salt, 'base64url'), 64);
  const want = Buffer.from(hash, 'base64url');
  return want.length === h.length && timingSafeEqual(want, h);
}

export function sessionCookie(uid) {
  const payload = b64u(JSON.stringify({ uid, exp: Date.now() + MAX_AGE * 1000 }));
  const sig = createHmac('sha256', secret()).update(payload).digest('base64url');
  return `${COOKIE}=${payload}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function readCookie(req) {
  const raw = req.headers.get('cookie') || '';
  const m = raw.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const [payload, sig] = m.slice(COOKIE.length + 1).split('.');
  if (!payload || !sig) return null;
  const want = createHmac('sha256', secret()).update(payload).digest('base64url');
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return p.exp > Date.now() ? { uid: p.uid, issued: p.exp - MAX_AGE * 1000 } : null;
  } catch { return null; }
}

// Levels: 0 signed out, 1 view (suspended), 2 interact (member), 3 admin (board team), 4 owner.
export async function currentUser(req) {
  const s = readCookie(req);
  if (!s) return { uid: null, level: 0 };
  const uid = s.uid;
  const [userRaw, ownerId, accRaw, blockedRaw] = await pipe([
    ['GET', 'u:' + uid], ['GET', 'owner'], ['GET', 'd:accounts/' + uid], ['GET', 'd:blocked/' + uid],
  ]);
  if (!userRaw) return { uid: null, level: 0 };
  const user = JSON.parse(userRaw);
  if (user.since && s.issued < user.since) return { uid: null, level: 0 }; // logged in before the account was secured
  const acc = accRaw ? JSON.parse(accRaw) : null;
  const blocked = blockedRaw ? JSON.parse(blockedRaw) : null;
  const owner = ownerId === uid;
  const board = !!(acc && acc.role === 'founder' && acc.founderOk);
  let level = owner ? 4 : board ? 3 : 2;
  if (!owner && blocked && blocked.on) level = 1;
  return { uid, level, owner, admin: level >= 3, name: user.name, email: user.email };
}

export async function createUser({ email, password, name }) {
  email = String(email || '').trim().toLowerCase();
  name = String(name || '').trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  if (String(password || '').length < 8) throw Object.assign(new Error('Use a password of at least 8 characters.'), { status: 400 });
  if (!name) throw Object.assign(new Error('Enter your name.'), { status: 400 });
  const uid = newUid();
  const taken = await cmd('SET', 'ue:' + email, uid, 'NX');
  if (taken !== 'OK') throw Object.assign(new Error('An account with this email already exists. Log in instead.'), { status: 409 });
  const user = { id: uid, email, name, hash: await hashPassword(password), created: Date.now() };
  await cmd('SET', 'u:' + uid, JSON.stringify(user));
  // The first person to sign up becomes the board owner (Admin).
  await cmd('SET', 'owner', uid, 'NX');
  return uid;
}

export async function login({ email, password }) {
  email = String(email || '').trim().toLowerCase();
  const rl = await pipe([['INCR', 'rl:login:' + email], ['EXPIRE', 'rl:login:' + email, 900]]);
  if (rl[0] > 10) throw Object.assign(new Error('Too many attempts. Wait 15 minutes and try again.'), { status: 429 });
  const uid = await cmd('GET', 'ue:' + email);
  const user = uid ? await cmd('GET', 'u:' + uid) : null;
  const u = user ? JSON.parse(user) : null;
  if (u && !u.hash) throw Object.assign(new Error(u.google ? 'This account signs in with Google. Use “Continue with Google”.' : 'This account signs in with a phone code. Use “Phone number”.'), { status: 401 });
  const ok = u ? await checkPassword(String(password || ''), u.hash) : false;
  if (!ok) throw Object.assign(new Error('Wrong email or password.'), { status: 401 });
  await cmd('DEL', 'rl:login:' + email);
  return uid;
}

const newUid = () => 'u' + randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x');

// Sign-in with Google or a phone code: finds the person's account, links it, or creates one (no password).
// provider 'google': key = Google account id (sub). provider 'phone': key = phone number in +250… form.
export async function externalUser({ provider, key, email, emailVerified, name }) {
  const k = (provider === 'google' ? 'ug:' : 'up:') + key;
  email = String(email || '').trim().toLowerCase();
  name = String(name || '').trim().slice(0, 80);
  let uid = await cmd('GET', k);
  if (uid) return { uid, created: false };
  // A verified Google email that already has an AKAZI HUB account: link it. Email sign-up never proves the
  // address is yours, so someone else may have set that password: remove it and end older log-ins.
  if (provider === 'google' && email && emailVerified) {
    uid = await cmd('GET', 'ue:' + email);
    if (uid) {
      const raw = await cmd('GET', 'u:' + uid);
      if (raw) {
        const u = JSON.parse(raw);
        u.google = key;
        u.hash = null;
        u.since = Date.now();
        await pipe([['SET', 'u:' + uid, JSON.stringify(u)], ['SET', k, uid, 'NX']]);
        return { uid, created: false };
      }
    }
  }
  uid = newUid();
  if ((await cmd('SET', k, uid, 'NX')) !== 'OK') return { uid: await cmd('GET', k), created: false };
  const user = { id: uid, email: '', name: name || (provider === 'phone' ? 'New member' : 'Google user'), hash: null, created: Date.now() };
  if (provider === 'google') { user.google = key; if (email && emailVerified && (await cmd('SET', 'ue:' + email, uid, 'NX')) === 'OK') user.email = email; }
  else user.phone = key;
  await cmd('SET', 'u:' + uid, JSON.stringify(user));
  await cmd('SET', 'owner', uid, 'NX');
  return { uid, created: true };
}

export async function displayNames(ids) {
  const out = {};
  const clean = [...new Set((ids || []).map(String))].filter((i) => /^[\w-]{1,64}$/.test(i)).slice(0, 100);
  if (!clean.length) return out;
  const vals = await cmd('MGET', ...clean.map((i) => 'u:' + i));
  clean.forEach((id, i) => { out[id] = { id, name: vals[i] ? JSON.parse(vals[i]).name : '' }; });
  return out;
}
export { getDoc };
