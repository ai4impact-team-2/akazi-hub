export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

export function fail(e) {
  const status = e && e.status ? e.status : 500;
  if (status >= 500) console.error(e);
  return json({ error: status >= 500 && status !== 503 ? 'Server error. Please try again.' : String(e.message || e) }, status);
}

export async function body(req, max = 300 * 1024) {
  const t = await req.text();
  if (t.length > max) throw Object.assign(new Error('Request too large'), { status: 413 });
  try { return t ? JSON.parse(t) : {}; } catch { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}

// Same-origin check for state-changing requests (cookie sessions + CSRF safety).
export function sameOrigin(req) {
  const o = req.headers.get('origin');
  if (!o) return true;
  try { return new URL(o).host === new URL(req.url).host; } catch { return false; }
}
