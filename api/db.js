// Document API: read docs and collections, write and delete docs — every call checked
// against the access rules, with server-side protection of application history.
import { getDoc, getDocs, setDoc, delDoc, listCol, cmd } from './_lib/kv.js';
import { currentUser } from './_lib/session.js';
import { allowed, validPath } from './_lib/rules.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';
import { seedDocs } from './_lib/seed.js';

const MAX_DOC = 256 * 1024;

async function ensureSeed() {
  if ((await cmd('SET', 'seeded', '1', 'NX')) !== 'OK') return;
  for (const [p, d] of Object.entries(seedDocs())) await setDoc(p, d);
}

async function readBatch(user, docs = [], cols = []) {
  const out = { docs: {}, cols: {} };
  const okDocs = docs.filter((p) => validPath(p, true) && allowed(p, 'read', user)).slice(0, 50);
  const vals = await getDocs(okDocs);
  okDocs.forEach((p, i) => { out.docs[p] = vals[i]; });
  for (const p of docs) if (!(p in out.docs)) out.docs[p] = null; // hidden = does not exist
  for (const c of cols.slice(0, 30)) {
    if (!validPath(c, false)) { out.cols[c] = []; continue; }
    const items = await listCol(c);
    out.cols[c] = items.filter((d) => allowed(d.path, 'read', user)).map((d) => ({ id: d.id, data: d.data }));
  }
  return out;
}

// History (ev arrays) in wapps / eapps may only grow: no edits, no deletions.
function historyKept(oldDoc, newDoc) {
  const oa = (oldDoc && oldDoc.apps) || {}, na = (newDoc && newDoc.apps) || {};
  for (const [id, o] of Object.entries(oa)) {
    const n = na[id];
    if (!n) return false;
    const oe = o.ev || [], ne = n.ev || [];
    if (ne.length < oe.length) return false;
    for (let i = 0; i < oe.length; i++) if (JSON.stringify(oe[i]) !== JSON.stringify(ne[i])) return false;
    if (o.env && JSON.stringify(o.env) !== JSON.stringify(n.env)) return false;
    if (o.at && o.at !== n.at) return false;
    // who the application is for can't be switched: it decides who may join the interview and manage recordings
    if (o.pid !== n.pid || o.job !== n.job || o.w !== n.w) return false;
  }
  return true;
}

async function validateWrite(user, path, data, op) {
  const segs = path.split('/');
  if (op === 'set') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Object.assign(new Error('Document must be an object'), { status: 400 });
    if (JSON.stringify(data).length > MAX_DOC) throw Object.assign(new Error('Document too large'), { status: 413 });
  }
  if ((segs[0] === 'wapps' || segs[0] === 'eapps') && segs.length === 2 && !user.owner) {
    if (op === 'delete') throw Object.assign(new Error('Application history cannot be deleted'), { status: 403 });
    const old = await getDoc(path);
    if (!historyKept(old, data)) throw Object.assign(new Error('Application history cannot be changed, only added to'), { status: 403 });
  }
  if (segs[0] === 'accounts' && segs.length === 2 && op === 'set') {
    const old = await getDoc(path);
    if (!user.owner) {
      // only the board owner approves board team members (not members themselves, nor other board team members)
      if (old && old.founderOk) data.founderOk = true; else delete data.founderOk;
    }
    if (data.role === 'admin' && !(user.owner && segs[1] === user.uid)) throw Object.assign(new Error('Only the board owner can hold the Admin account'), { status: 403 });
  }
}

// "Verified" belongs to the details the board team checked. If an employer changes the registered name,
// TIN or registry, they go back in the queue. A rejected employer goes back as soon as any detail is corrected.
const IDENTITY = ['org', 'tin', 'reg'];
const DETAILS = [...IDENTITY, 'activity', 'district', 'contact'];
async function recheckBusiness(user, path, data, op) {
  const segs = path.split('/');
  if (segs[0] !== 'posters' || segs.length !== 2 || segs[1] !== user.uid || op !== 'set') return;
  const ver = await getDoc('verify/' + user.uid);
  if (!ver || !['approved', 'rejected'].includes(ver.status)) return;
  const old = (await getDoc(path)) || {};
  const keys = ver.status === 'approved' ? IDENTITY : DETAILS;
  if (keys.every((k) => String(old[k] ?? '') === String(data[k] ?? ''))) return;
  await setDoc('verify/' + user.uid, { status: 'pending', note: '', at: Date.now() });
}

export async function GET(req) {
  try {
    await ensureSeed();
    const user = await currentUser(req);
    const u = new URL(req.url);
    const docs = u.searchParams.getAll('doc'), cols = u.searchParams.getAll('col');
    return json(await readBatch(user, docs, cols));
  } catch (e) { return fail(e); }
}

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const user = await currentUser(req);
    const b = await body(req);
    if (b.op === 'batch') { await ensureSeed(); return json(await readBatch(user, b.docs || [], b.cols || [])); }
    const { op, path, data } = b;
    if (!['set', 'delete'].includes(op) || !validPath(path, true)) return json({ error: 'Bad request' }, 400);
    if (!allowed(path, 'write', user)) return json({ error: 'Not allowed', code: 'invalid_argument' }, 403);
    await validateWrite(user, path, data, op);
    await recheckBusiness(user, path, data, op);
    if (op === 'set') await setDoc(path, data); else await delDoc(path);
    return json({ ok: true });
  } catch (e) { return fail(e); }
}
