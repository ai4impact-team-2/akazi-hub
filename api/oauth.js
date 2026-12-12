// "Continue with Google": OAuth 2.0 / OpenID Connect sign-in.
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. In Google Cloud, add this redirect URI:
//   https://<your domain>/api/oauth   (or set GOOGLE_REDIRECT_URI to the exact one you registered)
import { randomBytes } from 'node:crypto';
import { externalUser, sessionCookie } from './_lib/session.js';
import { kvConfigured } from './_lib/kv.js';

const STATE = 'akazi_oa';
const redirectUri = (url) => process.env.GOOGLE_REDIRECT_URI || `${url.origin}/api/oauth`;

function go(location, cookies = []) {
  const h = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers: h });
}
const clearState = `${STATE}=; Path=/api/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
const back = (msg) => go('/?authError=' + encodeURIComponent(msg) + '#login', [clearState]);

export async function GET(req) {
  const url = new URL(req.url);
  const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret || !kvConfigured()) return back('Google sign-in isn’t set up on this website yet.');

  // Step 1: send the person to Google.
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) {
    const state = randomBytes(18).toString('base64url');
    const q = new URLSearchParams({ client_id: id, redirect_uri: redirectUri(url), response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
    return go('https://accounts.google.com/o/oauth2/v2/auth?' + q, [`${STATE}=${state}; Path=/api/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`]);
  }

  // Step 2: Google sends them back here.
  if (url.searchParams.get('error')) return back(url.searchParams.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in didn’t work. Please try again.');
  const cookie = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(STATE + '='));
  const state = cookie ? cookie.slice(STATE.length + 1) : '';
  if (!state || state !== url.searchParams.get('state')) return back('That sign-in link expired. Please try again.');

  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: id, client_secret: secret, redirect_uri: redirectUri(url), grant_type: 'authorization_code' }),
      signal: AbortSignal.timeout(10000),
    });
    const t = await r.json().catch(() => ({}));
    if (!r.ok || !t.id_token) { console.error('Google token error', r.status, JSON.stringify(t).slice(0, 300)); return back('Google sign-in didn’t work. Please try again.'); }
    // The ID token came straight from Google over TLS, so its signature needn't be re-checked (OpenID Connect Core 3.1.3.7).
    const p = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString());
    if (p.aud !== id || !['accounts.google.com', 'https://accounts.google.com'].includes(p.iss) || p.exp * 1000 < Date.now() || !p.sub) return back('Google sign-in didn’t work. Please try again.');
    const { uid, created } = await externalUser({ provider: 'google', key: String(p.sub), email: p.email, emailVerified: p.email_verified === true || p.email_verified === 'true', name: p.name });
    return go(`/?signedIn=google${created ? '&new=1' : ''}#login`, [sessionCookie(uid), clearState]);
  } catch (e) {
    console.error(e);
    return back('Google sign-in didn’t work. Please try again.');
  }
}
