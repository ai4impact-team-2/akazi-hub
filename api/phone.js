// Sign in with a phone number: a 6-digit code sent by SMS through Africa's Talking.
// Needs AT_USERNAME and AT_API_KEY (and optionally AT_SENDER_ID). AT_USERNAME=sandbox uses the free test sandbox.
import { randomInt } from 'node:crypto';
import { externalUser, sessionCookie, secret, createHmac, timingSafeEqual } from './_lib/session.js';
import { cmd, pipe } from './_lib/kv.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';

const TTL = 600; // code lasts 10 minutes

// Rwandan mobile numbers: 07X XXX XXXX, 2507…, +250 7…
export function normPhone(raw) {
  const d = String(raw || '').replace(/[\s\-().]/g, '');
  const m = /^(?:\+?250|0)?(7[2389]\d{7})$/.exec(d);
  return m ? '+250' + m[1] : null;
}
const hashCode = (phone, code) => createHmac('sha256', secret()).update('otp:' + phone + ':' + code).digest();

async function sendSms(to, message) {
  const user = process.env.AT_USERNAME, key = process.env.AT_API_KEY;
  const host = user === 'sandbox' ? 'https://api.sandbox.africastalking.com' : 'https://api.africastalking.com';
  const form = new URLSearchParams({ username: user, to, message });
  if (process.env.AT_SENDER_ID) form.set('from', process.env.AT_SENDER_ID);
  const r = await fetch(host + '/version1/messaging', {
    method: 'POST',
    headers: { apiKey: key, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form, signal: AbortSignal.timeout(10000),
  });
  const j = await r.json().catch(() => ({}));
  const rec = j?.SMSMessageData?.Recipients?.[0];
  if (!r.ok || !rec || ![100, 101, 102].includes(Number(rec.statusCode))) {
    console.error('Africa’s Talking SMS error', r.status, JSON.stringify(j).slice(0, 300));
    return false;
  }
  return true;
}

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    if (!process.env.AT_USERNAME || !process.env.AT_API_KEY) return json({ error: 'Phone sign-in isn’t set up on this website yet.', code: 'phone_disabled' }, 503);
    const b = await body(req, 4 * 1024);
    const phone = normPhone(b.phone);
    if (!phone) return json({ error: 'Enter a Rwandan mobile number, like 078 123 4567.', code: 'bad_phone' }, 400);

    if (b.action === 'send') {
      const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
      const [nPhone, , nIp] = await pipe([['INCR', 'rl:otp:' + phone], ['EXPIRE', 'rl:otp:' + phone, 900], ['INCR', 'rl:otpip:' + ip], ['EXPIRE', 'rl:otpip:' + ip, 3600]]);
      if (nPhone > 3 || nIp > 10) return json({ error: 'Too many codes requested. Wait 15 minutes and try again.', code: 'rate_limited' }, 429);
      const code = String(randomInt(0, 1e6)).padStart(6, '0');
      await pipe([['SET', 'otp:' + phone, hashCode(phone, code).toString('base64url'), 'EX', TTL], ['DEL', 'otpn:' + phone]]);
      const ok = await sendSms(phone, `${code} is your AKAZI HUB code. It expires in 10 minutes. Never share it with anyone, not even AKAZI HUB staff.`);
      if (!ok) return json({ error: 'We couldn’t send the SMS. Check the number and try again.', code: 'sms_failed' }, 502);
      return json({ ok: true, phone, expiresIn: TTL });
    }

    if (b.action === 'verify') {
      const code = String(b.code || '').replace(/\D/g, '');
      const [stored, tries] = await pipe([['GET', 'otp:' + phone], ['INCR', 'otpn:' + phone], ['EXPIRE', 'otpn:' + phone, TTL]]);
      if (!stored) return json({ error: 'That code has expired. Send a new one.', code: 'expired' }, 400);
      if (tries > 5) { await cmd('DEL', 'otp:' + phone); return json({ error: 'Too many wrong codes. Send a new one.', code: 'expired' }, 400); }
      const want = Buffer.from(stored, 'base64url'), got = hashCode(phone, code);
      if (code.length !== 6 || want.length !== got.length || !timingSafeEqual(want, got)) return json({ error: 'That code is wrong. Check the SMS and try again.', code: 'wrong_code' }, 400);
      await pipe([['DEL', 'otp:' + phone], ['DEL', 'otpn:' + phone], ['DEL', 'rl:otp:' + phone]]);
      const { uid, created } = await externalUser({ provider: 'phone', key: phone, name: b.name });
      return json({ ok: true, created }, 200, { 'Set-Cookie': sessionCookie(uid) });
    }
    return json({ error: 'Bad request' }, 400);
  } catch (e) { return fail(e); }
}
