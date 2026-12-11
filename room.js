// Live interview rooms: one room per application, open only to the applicant and the employer.
import { getDoc, pipe } from './kv.js';

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const err = (status, message) => Object.assign(new Error(message), { status });

// Who is in this room? Throws unless the signed-in user is the applicant (w) or the employer (pid).
export async function roomAccess(user, app, w) {
  if (!user.uid || user.level < 2) throw err(401, 'Log in to join the interview.');
  if (!ID.test(String(app || '')) || !ID.test(String(w || ''))) throw err(400, 'Bad request');
  const doc = await getDoc('wapps/' + w);
  const a = doc && doc.apps && doc.apps[app];
  if (!a || !a.pid) throw err(404, 'This application no longer exists.');
  if (user.uid !== w && user.uid !== a.pid) throw err(403, 'Only the applicant and the employer can join this interview.');
  const role = user.uid === w ? 'w' : 'e';
  return { app, w, pid: a.pid, role, me: user.uid, peer: role === 'w' ? a.pid : w };
}

// Simple per-user rate limit (requests per minute).
export async function rateLimit(user, name, perMin) {
  const k = `rl:${name}:${user.uid}`;
  const [n] = await pipe([['INCR', k], ['EXPIRE', k, 60]]);
  if (n > perMin) throw err(429, 'Too many requests. Wait a moment and try again.');
}

export function envVar(...names) {
  for (const n of names) if (process.env[n]) return process.env[n];
  const k = Object.keys(process.env).find((key) => names.some((n) => key.endsWith('_' + n)));
  return k ? process.env[k] : undefined;
}
