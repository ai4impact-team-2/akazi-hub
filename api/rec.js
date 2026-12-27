// Interview recordings. The employer's browser records the call (only after both people agree),
// encrypts each 10-second piece so only the applicant and the employer can open it, and sends it
// here. This function stores the encrypted pieces in Vercel Blob and hands them back to those two
// people only. The server never has the key, so it cannot watch the recording.
import { put, get, del, list } from '@vercel/blob';
import { currentUser } from './_lib/session.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';
import { roomAccess, rateLimit, envVar } from './_lib/room.js';

const MAX_PART = 4 * 1024 * 1024; // Vercel Functions accept request bodies up to 4.5 MB
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const token = () => envVar('BLOB_READ_WRITE_TOKEN');
const noStorage = () => json({ error: 'Recording storage is not connected.', code: 'no_storage' }, 503);
const prefix = (r, rid) => `interviews/${r.app}/${rid}/`;
let access = null; // 'private' when the Blob store supports it, otherwise 'public' (pieces are encrypted either way)

async function pieces(r, rid) {
  const out = [];
  let cursor;
  do {
    const res = await list({ prefix: prefix(r, rid), cursor, limit: 1000, token: token() });
    out.push(...res.blobs.map((b) => b.pathname));
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
  return out.sort(); // names start with the zero-padded piece number, so this is recording order
}

export async function GET(req) {
  try {
    const u = new URL(req.url);
    const op = u.searchParams.get('op');
    if (op === 'status') return json({ storage: !!token() });
    const user = await currentUser(req);
    const r = await roomAccess(user, u.searchParams.get('app'), u.searchParams.get('w'));
    const rid = u.searchParams.get('rid');
    if (!ID.test(String(rid || ''))) return json({ error: 'Bad request' }, 400);
    if (!token()) return noStorage();
    await rateLimit(user, 'recget', 600);
    if (op === 'list') return json({ pieces: await pieces(r, rid) });
    if (op === 'get') {
      const p = u.searchParams.get('p'), acc = u.searchParams.get('a') === 'public' ? 'public' : 'private';
      if (typeof p !== 'string' || !p.startsWith(prefix(r, rid)) || p.includes('..') || p.length > 300) return json({ error: 'Not found' }, 404);
      const res = await get(p, { access: acc, token: token() });
      if (!res || res.statusCode !== 200) return json({ error: 'Not found' }, 404);
      return new Response(res.stream, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store' } });
    }
    return json({ error: 'Bad request' }, 400);
  } catch (e) { return fail(e); }
}

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const u = new URL(req.url);
    const user = await currentUser(req);
    const op = u.searchParams.get('op');

    if (op === 'put') {
      const r = await roomAccess(user, u.searchParams.get('app'), u.searchParams.get('w'));
      if (r.role !== 'e') return json({ error: 'Only the employer’s browser saves the recording.' }, 403);
      if (!token()) return noStorage();
      await rateLimit(user, 'recput', 60);
      const rid = u.searchParams.get('rid'), seq = Number(u.searchParams.get('seq'));
      if (!ID.test(String(rid || '')) || !Number.isInteger(seq) || seq < 0 || seq > 99999) return json({ error: 'Bad request' }, 400);
      if (Number(req.headers.get('content-length') || 0) > MAX_PART) return json({ error: 'Piece too large' }, 413);
      const buf = Buffer.from(await req.arrayBuffer());
      if (!buf.length || buf.length > MAX_PART) return json({ error: 'Bad piece' }, 400);
      const name = prefix(r, rid) + String(seq).padStart(5, '0') + '.bin';
      const opts = { contentType: 'application/octet-stream', addRandomSuffix: true, token: token() };
      let res = null;
      if (access !== 'public') {
        try { res = await put(name, buf, { ...opts, access: 'private' }); access = 'private'; }
        catch (e) { if (access === 'private') throw e; } // maybe this store only takes public files: try that below
      }
      if (!res) { res = await put(name, buf, { ...opts, access: 'public' }); access = 'public'; } // remembered only once it has worked
      return json({ ok: true, a: access });
    }

    if (op === 'delete') {
      const b = await body(req, 10 * 1024);
      const r = await roomAccess(user, b.app, b.w);
      if (r.role !== 'e') return json({ error: 'Only the employer can delete a recording.' }, 403);
      if (!ID.test(String(b.rid || ''))) return json({ error: 'Bad request' }, 400);
      if (!token()) return noStorage();
      const all = await pieces(r, b.rid);
      for (let i = 0; i < all.length; i += 100) await del(all.slice(i, i + 100), { token: token() });
      return json({ ok: true, deleted: all.length });
    }
    return json({ error: 'Bad request' }, 400);
  } catch (e) { return fail(e); }
}
