// Sign up, log in, log out, and "who am I".
import { currentUser, createUser, login, sessionCookie, clearCookie } from './_lib/session.js';
import { kvConfigured } from './_lib/kv.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';

export async function GET(req) {
  try {
    if (!kvConfigured()) return json({ ready: false, user: null, reason: 'database' });
    if (!process.env.SESSION_SECRET) return json({ ready: false, user: null, reason: 'secret' });
    const u = await currentUser(req);
    const methods = { google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), phone: !!(process.env.AT_USERNAME && process.env.AT_API_KEY) };
    return json({ ready: true, methods, user: u.uid ? { id: u.uid, name: u.name, email: u.email, owner: !!u.owner, admin: !!u.admin, level: u.level } : null });
  } catch (e) { return fail(e); }
}

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const b = await body(req, 10 * 1024);
    if (b.action === 'logout') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
    let uid;
    if (b.action === 'signup') uid = await createUser(b);
    else if (b.action === 'login') uid = await login(b);
    else return json({ error: 'Bad request' }, 400);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(uid) });
  } catch (e) { return fail(e); }
}
