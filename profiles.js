// Display names for user ids (names only, never emails), for signed-in members.
import { currentUser, displayNames } from './_lib/session.js';
import { json, fail, body } from './_lib/http.js';

export async function POST(req) {
  try {
    const user = await currentUser(req);
    if (!user.uid) return json({ profiles: {} });
    const b = await body(req, 20 * 1024);
    return json({ profiles: await displayNames(b.ids) });
  } catch (e) { return fail(e); }
}
