// Tiny Upstash Redis REST client (no dependencies).
// Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN
// (or UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).
// Also accepts a custom prefix chosen when connecting the store (e.g. AKAZI_HUB_KV_REST_API_URL).
const findEnv = (...names) => {
  for (const n of names) if (process.env[n]) return process.env[n];
  const k = Object.keys(process.env).find((key) => names.some((n) => key.endsWith('_' + n)) && !key.includes('READ_ONLY'));
  return k ? process.env[k] : undefined;
};
const URL_ = () => findEnv('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL');
const TOKEN = () => findEnv('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN');

export function kvConfigured() { return !!(URL_() && TOKEN()); }

async function call(path, body) {
  if (!kvConfigured()) throw Object.assign(new Error('Database not connected'), { status: 503 });
  const r = await fetch(URL_().replace(/\/$/, '') + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Object.assign(new Error('Database error ' + r.status), { status: 502 });
  return r.json();
}

export async function cmd(...args) {
  const j = await call('', args);
  if (j.error) throw Object.assign(new Error(j.error), { status: 502 });
  return j.result;
}

export async function pipe(cmds) {
  if (!cmds.length) return [];
  const j = await call('/pipeline', cmds);
  return j.map((x) => {
    if (x.error) throw Object.assign(new Error(x.error), { status: 502 });
    return x.result;
  });
}

// ---- document store: d:<path> holds JSON, c:<collection> is a set of doc ids ----
const parentOf = (p) => p.split('/').slice(0, -1).join('/');
const idOf = (p) => p.split('/').pop();

export async function getDoc(path) {
  const v = await cmd('GET', 'd:' + path);
  return v == null ? null : JSON.parse(v);
}
export async function getDocs(paths) {
  if (!paths.length) return [];
  const vs = await cmd('MGET', ...paths.map((p) => 'd:' + p));
  return vs.map((v) => (v == null ? null : JSON.parse(v)));
}
export async function setDoc(path, data) {
  await pipe([['SET', 'd:' + path, JSON.stringify(data)], ['SADD', 'c:' + parentOf(path), idOf(path)]]);
}
export async function delDoc(path) {
  await pipe([['DEL', 'd:' + path], ['SREM', 'c:' + parentOf(path), idOf(path)]]);
}
export async function listCol(col) {
  const ids = (await cmd('SMEMBERS', 'c:' + col)) || [];
  ids.sort();
  const paths = ids.map((id) => col + '/' + id);
  const vals = await getDocs(paths);
  return paths.map((p, i) => ({ path: p, id: ids[i], data: vals[i] })).filter((d) => d.data != null);
}
