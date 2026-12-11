// Live interview signaling: the applicant's and the employer's browsers swap connection
// details here, then talk to each other directly (WebRTC). Video never passes through this server.
import { cmd, pipe } from './_lib/kv.js';
import { currentUser } from './_lib/session.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';
import { roomAccess, rateLimit, envVar } from './_lib/room.js';

const QUEUE_TTL = 120;   // seconds an undelivered message is kept
const HERE_TTL = 25;     // seconds someone counts as "in the room" after their last request
const MAX_MSG = 64 * 1024;

const q = (r, uid) => `rtc:${r.app}:q:${uid}`;
const here = (r, uid) => `rtc:${r.app}:here:${uid}`;

// STUN finds each browser's public address; TURN relays the call when a network blocks direct
// connections (common on mobile data). Add a TURN service in the environment variables (see README).
let cfCache = null;
async function iceServers() {
  const list = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
  const urls = envVar('TURN_URLS');
  if (urls) list.push({ urls: urls.split(',').map((s) => s.trim()).filter(Boolean), username: envVar('TURN_USERNAME') || '', credential: envVar('TURN_CREDENTIAL') || '' });
  const keyId = envVar('CLOUDFLARE_TURN_KEY_ID'), token = envVar('CLOUDFLARE_TURN_API_TOKEN');
  if (keyId && token) {
    if (!cfCache || cfCache.exp < Date.now()) {
      try {
        const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }),
        });
        const j = r.ok ? await r.json() : null;
        if (j && j.iceServers) cfCache = { list: [].concat(j.iceServers), exp: Date.now() + 12 * 3600e3 };
      } catch (e) { console.error('TURN credentials', e); }
    }
    if (cfCache) list.push(...cfCache.list);
  }
  return list;
}

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const user = await currentUser(req);
    const b = await body(req, MAX_MSG + 4096);
    const r = await roomAccess(user, b.app, b.w);
    await rateLimit(user, 'rtc', 240);

    if (b.op === 'join') {
      const [, , peerHere] = await pipe([['DEL', q(r, r.me)], ['SET', here(r, r.me), '1', 'EX', HERE_TTL], ['EXISTS', here(r, r.peer)]]);
      return json({ role: r.role, peerHere: !!peerHere, ice: await iceServers() });
    }
    if (b.op === 'send') {
      const m = JSON.stringify({ m: b.msg, at: Date.now() });
      if (m.length > MAX_MSG) return json({ error: 'Message too large' }, 413);
      await pipe([['RPUSH', q(r, r.peer), m], ['EXPIRE', q(r, r.peer), QUEUE_TTL], ['SET', here(r, r.me), '1', 'EX', HERE_TTL]]);
      return json({ ok: true });
    }
    if (b.op === 'recv') {
      const [msgs, , peerHere] = await pipe([['LPOP', q(r, r.me), '50'], ['SET', here(r, r.me), '1', 'EX', HERE_TTL], ['EXISTS', here(r, r.peer)]]);
      const out = [];
      for (const s of [].concat(msgs || [])) { try { out.push(JSON.parse(s)); } catch {} }
      return json({ msgs: out, peerHere: !!peerHere });
    }
    if (b.op === 'leave') {
      await cmd('DEL', here(r, r.me));
      return json({ ok: true });
    }
    return json({ error: 'Bad request' }, 400);
  } catch (e) { return fail(e); }
}
