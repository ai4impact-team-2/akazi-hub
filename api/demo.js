// Demo day helper (board owner only): turns the sample listings into real, open jobs owned by two
// demo employer accounts that the team can log in as. Job seekers can then apply, and the demo
// employer can shortlist and hold live interviews.
import { cmd, getDoc, setDoc, delDoc } from './_lib/kv.js';
import { currentUser, createUser, hashPassword } from './_lib/session.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';
import { seedDocs } from './_lib/seed.js';

const D = 24 * 3600e3;
const DEMOS = [
  { email: 'cafe@demo.akazi-hub.rw', name: 'Umucyo Café (demo employer)', sample: 'sample-1', org: 'Umucyo Café & Bakery', extra: [
    { id: 'd1c', title: 'Waiter / waitress', cat: 'Hospitality & tourism', type: 'Full-time', mode: 'On-site', location: 'Kigali, Kimihurura', desc: 'Welcome guests, take orders, serve food and drinks and handle mobile money payments. Training is provided.', skills: 'Friendly, good Kinyarwanda and English, basic French is a plus', applyUrl: '' },
  ] },
  { email: 'tech@demo.akazi-hub.rw', name: 'Inzira Tech Hub (demo employer)', sample: 'sample-2', org: 'Inzira Tech Hub', extra: [
    { id: 'd2c', title: 'IT support intern', cat: 'Technology', type: 'Internship', mode: 'On-site', location: 'Huye', desc: 'Help staff and clients with computers, printers and Wi-Fi. Six-month paid internship with mentoring.', skills: 'Basic networking, Windows and Android, patience with users', applyUrl: '' },
  ] },
];

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const user = await currentUser(req);
    if (!user.owner) return json({ error: 'Only the board owner (Admin) can set up demo employers.' }, 403);
    const b = await body(req, 4096);
    const password = String(b.password || '');
    if (password.length < 8) return json({ error: 'Use a password of at least 8 characters.' }, 400);
    const now = Date.now(), seeds = seedDocs(), out = [];
    for (const d of DEMOS) {
      let uid = await cmd('GET', 'ue:' + d.email);
      if (!uid) uid = await createUser({ email: d.email, password, name: d.name });
      else {
        const u = JSON.parse(await cmd('GET', 'u:' + uid));
        u.hash = await hashPassword(password);
        await cmd('SET', 'u:' + uid, JSON.stringify(u));
      }
      const mine = (await getDoc('posters/' + uid)) || {};
      const base = (await getDoc('posters/' + d.sample)) || seeds['posters/' + d.sample] || {};
      const jobs = [...(mine.jobs || [])];
      for (const j of [...(base.jobs || []), ...d.extra]) if (!jobs.some((x) => x.id === j.id)) jobs.push({ ...j });
      // Open every demo job for the coming days so it can be applied for.
      jobs.forEach((j, i) => { if (!(Number(j.deadline) > now + 2 * D)) { j.deadline = now + (5 + 2 * i) * D; j.posted = now - (i + 1) * D; } });
      const { sample, ...rest } = { ...base, ...mine };
      await setDoc('posters/' + uid, { ...rest, org: d.org, tin: rest.tin || '000000000', reg: rest.reg || 'RDB', contact: d.email, demo: true, jobs });
      await setDoc('verify/' + uid, { status: 'approved', note: 'Demo employer', at: now });
      const acc = (await getDoc('accounts/' + uid)) || {};
      await setDoc('accounts/' + uid, { ...acc, role: 'poster', name: d.name, email: d.email, phone: acc.phone || '', created: acc.created || now, updated: now });
      await delDoc('posters/' + d.sample);
      await delDoc('verify/' + d.sample);
      out.push({ email: d.email, org: d.org, jobs: jobs.length });
    }
    return json({ ok: true, employers: out });
  } catch (e) { return fail(e); }
}
