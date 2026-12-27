// CV Coach: reads the text of a public job advert page, so a job seeker can paste a link instead of the whole advert.
// Logged-in users only, rate limited, public http(s) addresses only (no private or local networks), small pages only.
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { currentUser } from './_lib/session.js';
import { pipe } from './_lib/kv.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';

const MAX_BYTES = 1_500_000;
const MAX_TEXT = 15000;
const PER_HOUR = () => Number(process.env.JOBPAGE_REQUESTS_PER_HOUR || 20);

function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
  }
  const s = ip.toLowerCase();
  // IPv4 inside IPv6 (::ffff:127.0.0.1, which URLs rewrite as ::ffff:7f00:1, and NAT64 64:ff9b::): check the IPv4 part.
  const dotted = /^(?:::(?:ffff:(?:0:)?)?|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) return privateIp(dotted[1]);
  const hex = /^(?:::(?:ffff:(?:0:)?)?|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(s);
  if (hex) { const a = parseInt(hex[1], 16), b = parseInt(hex[2], 16); return privateIp([a >> 8, a & 255, b >> 8, b & 255].join('.')); }
  return s === '::' || s === '::1' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe8') || s.startsWith('fe9') || s.startsWith('fea') || s.startsWith('feb');
}

async function publicUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  if (u.port && !['80', '443'].includes(u.port)) return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(host) && !host.includes('.')) return null;
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null;
  return u;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', bull: '•', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return ' '; } }
  return ENT[e.toLowerCase()] ?? m;
});

function htmlToText(html) {
  const t = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|nav|footer|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article|ul|ol|table|dd|dt)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(t).replace(/[ \t\f\v ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Many job sites publish the advert as schema.org JobPosting data: the cleanest source when it is there.
function findPosting(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 6) return null;
  if (Array.isArray(v)) { for (const x of v) { const f = findPosting(x, depth + 1); if (f) return f; } return null; }
  const type = [].concat(v['@type'] || []);
  if (type.includes('JobPosting')) return v;
  return findPosting(v['@graph'], depth + 1) || null;
}
function postingText(p) {
  const s = (x) => (typeof x === 'string' ? htmlToText(x) : '');
  const place = [].concat(p.jobLocation || []).map((l) => [l?.address?.addressLocality, l?.address?.addressRegion, l?.address?.addressCountry?.name || l?.address?.addressCountry].filter((x) => typeof x === 'string').join(', ')).filter(Boolean).join('; ');
  return [
    p.title && `Job title: ${s(p.title)}`,
    p.hiringOrganization?.name && `Employer: ${s(p.hiringOrganization.name)}`,
    place && `Location: ${place}`,
    p.employmentType && `Type: ${[].concat(p.employmentType).join(', ')}`,
    p.validThrough && `Apply by: ${s(p.validThrough)}`,
    p.description && `Description:\n${s(p.description)}`,
    p.responsibilities && `Responsibilities:\n${s(p.responsibilities)}`,
    p.qualifications && `Qualifications:\n${s(p.qualifications)}`,
    p.skills && `Skills: ${s(typeof p.skills === 'string' ? p.skills : '')}`,
    p.experienceRequirements && typeof p.experienceRequirements === 'string' && `Experience: ${s(p.experienceRequirements)}`,
  ].filter(Boolean).join('\n');
}

async function readCapped(res) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length; chunks.push(value);
    if (n > MAX_BYTES) { reader.cancel().catch(() => {}); break; }
  }
  const all = new Uint8Array(Math.min(n, MAX_BYTES)); let o = 0;
  for (const c of chunks) { const part = c.subarray(0, Math.min(c.length, all.length - o)); all.set(part, o); o += part.length; if (o >= all.length) break; }
  return new TextDecoder('utf-8', { fatal: false }).decode(all);
}

const say = (error, code, status = 422) => json({ ok: false, error, code }, status);

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const user = await currentUser(req);
    if (!user.uid) return json({ error: 'Log in to use CV Coach.', code: 'login' }, 401);
    if (user.level < 2) return json({ error: 'Your account is suspended.', code: 'not_granted' }, 403);
    const hourKey = `rl:page:${user.uid}:${Math.floor(Date.now() / 36e5)}`;
    const [n] = await pipe([['INCR', hourKey], ['EXPIRE', hourKey, 3700]]);
    if (n > PER_HOUR()) return say('You have read a lot of pages this hour. Paste the job text instead, or try later.', 'rate_limited', 429);

    const b = await body(req, 4 * 1024);
    let url = await publicUrl(b.url);
    if (!url) return say('That link can’t be read. Use a normal public web address.', 'bad_url', 400);

    let res;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(9000),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AkaziHubCvCoach/1.0)', Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8', 'Accept-Language': 'en,fr;q=0.8,rw;q=0.6' },
      }).catch((e) => ({ failed: e }));
      if (res.failed) return say(res.failed?.name === 'TimeoutError' ? 'The website took too long to answer.' : 'The website could not be reached.', 'unreachable', 502);
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        url = await publicUrl(new URL(res.headers.get('location'), url).href);
        if (!url) return say('That link redirects somewhere that can’t be read.', 'bad_url', 400);
        continue;
      }
      break;
    }
    if (res.status >= 300 && res.status < 400) return say('That link redirects too many times.', 'redirects', 502);
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 999) return say('This website doesn’t let other sites read its pages (many need a login, like LinkedIn).', 'blocked', 502);
    if (!res.ok) return say(`The website answered with error ${res.status}.`, 'http_error', 502);
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type && !/text\/html|application\/xhtml|text\/plain/.test(type)) return say(type.includes('pdf') ? 'That link is a PDF. Copy the text from the PDF, or add a screenshot.' : 'That link is not a web page.', 'not_html', 415);

    const html = await readCapped(res);
    const title = htmlToText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').slice(0, 200);
    let posting = '';
    for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      try { const p = findPosting(JSON.parse(m[1].trim())); if (p) { posting = postingText(p); break; } } catch { /* ignore bad JSON-LD */ }
    }
    const main = (/<main\b[\s\S]*?<\/main>/i.exec(html) || /<article\b[\s\S]*?<\/article>/i.exec(html) || [html])[0];
    let text = htmlToText(main);
    if (text.length < 300) text = htmlToText(html);
    text = (posting ? posting + (text ? '\n\nREST OF THE PAGE:\n' + text : '') : text).slice(0, MAX_TEXT);
    if (text.replace(/\s/g, '').length < 150) return say('The page had almost no readable text. It may need a login or load the advert with scripts.', 'empty', 422);
    return json({ ok: true, url: url.href, title, text, structured: !!posting });
  } catch (e) { return fail(e); }
}
