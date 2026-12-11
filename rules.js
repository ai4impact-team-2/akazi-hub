// Access rules: the same rules the board used on claude.ai, enforced on the server.
// Levels: view < interact < admin < owner; 'self' is a level nobody holds.
const L = { view: 1, interact: 2, admin: 3, owner: 4, self: 99 };
const RULES = [
  { path: '', read: 'view', write: 'admin' },
  { path: 'data/users/{self}', write: 'interact' },
  { path: 'posters', read: 'view', write: 'admin' }, { path: 'posters/{self}', write: 'interact' },
  { path: 'apps', read: 'view', write: 'admin' }, { path: 'apps/{self}', write: 'interact' },
  { path: 'reports', read: 'admin', write: 'admin' }, { path: 'reports/{self}', read: 'interact', write: 'interact' },
  { path: 'contact', read: 'admin', write: 'admin' }, { path: 'contact/{self}', read: 'interact', write: 'interact' },
  { path: 'accounts', read: 'admin', write: 'admin' }, { path: 'accounts/{self}', read: 'interact', write: 'interact' },
  { path: 'blocked', read: 'view', write: 'admin' },
  { path: 'verify', read: 'view', write: 'admin' },
  { path: 'notices', read: 'view', write: 'admin' },
  { path: 'keys', read: 'view', write: 'self' }, { path: 'keys/{self}', read: 'view', write: 'interact' },
  { path: 'wapps', read: 'view', write: 'owner' }, { path: 'wapps/{self}', read: 'view', write: 'interact' },
  { path: 'eapps', read: 'view', write: 'owner' }, { path: 'eapps/{self}', read: 'view', write: 'interact' },
  { path: 'cvs', read: 'view', write: 'owner' }, { path: 'cvs/{self}', read: 'view', write: 'interact' },
  // Live interview recordings: details are encrypted for the employer and the applicant only.
  { path: 'ivrec', read: 'view', write: 'owner' }, { path: 'ivrec/{self}', read: 'view', write: 'interact' },
];
// What people who are not signed in may read on the public website.
const PUBLIC = ['posters', 'verify', 'notices', 'blocked'];

const SEG = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
export function validPath(p, wantDoc) {
  if (typeof p !== 'string' || p.length > 1000) return false;
  const s = p.split('/');
  if (s.length > 16 || s.some((x) => !SEG.test(x) || x === '.' || x === '..')) return false;
  return wantDoc ? s.length % 2 === 0 : s.length % 2 === 1;
}

function resolve(segs, act, skipSelf) {
  // nearest rule (longest matching prefix, excluding {self} rules) that sets this action
  let best = null, bestLen = -1;
  for (const r of RULES) {
    if (r.path.endsWith('{self}') || r[act] === undefined) continue;
    const rs = r.path ? r.path.split('/') : [];
    if (rs.length > segs.length || rs.length <= bestLen) continue;
    if (rs.every((x, i) => x === segs[i])) { best = r[act]; bestLen = rs.length; }
  }
  return L[best || 'view'];
}

export function allowed(path, act, user) {
  const segs = path.split('/');
  if (user.level === 0 && act === 'read') return PUBLIC.includes(segs[0]);
  if (user.level === 0) return false;
  // data/users/<id>: private to that person, always
  if (segs[0] === 'data' && segs[1] === 'users') {
    if (segs[2] !== user.uid) return false;
    return act === 'read' ? user.level >= 1 : user.level >= L.interact;
  }
  let need = resolve(segs, act);
  for (const r of RULES) {
    if (!r.path.endsWith('{self}')) continue;
    const pre = r.path.split('/').slice(0, -1);
    if (segs.length > pre.length && pre.every((x, i) => x === segs[i]) && segs[pre.length] === user.uid) {
      const own = L[r[act] || (act === 'read' ? 'view' : 'interact')];
      need = Math.min(need, own);
    }
  }
  return user.level >= need;
}
