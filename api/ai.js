// AI for Job Check and CV tailoring.
// Uses Google Gemini when GEMINI_API_KEY is set; otherwise Vercel AI Gateway
// (on Vercel it signs in with the deployment's OIDC token; elsewhere set AI_GATEWAY_API_KEY).
import { currentUser } from './_lib/session.js';
import { pipe } from './_lib/kv.js';
import { json, fail, body, sameOrigin } from './_lib/http.js';
import { gemini, geminiConfigured } from './_lib/gemini.js';

const MODEL = () => process.env.AI_GATEWAY_MODEL || 'anthropic/claude-sonnet-5.5';
const PER_HOUR = () => Number(process.env.AI_REQUESTS_PER_HOUR || 30);

export async function POST(req) {
  try {
    if (!sameOrigin(req)) return json({ error: 'Bad origin' }, 403);
    const user = await currentUser(req);
    if (!user.uid) return json({ error: 'Log in to use the AI assistant.', code: 'login' }, 401);
    if (user.level < 2) return json({ error: 'Your account is suspended.', code: 'not_granted' }, 403);
    const hourKey = `rl:ai:${user.uid}:${Math.floor(Date.now() / 36e5)}`;
    const [n] = await pipe([['INCR', hourKey], ['EXPIRE', hourKey, 3700]]);
    if (n > PER_HOUR()) return json({ error: 'You have used the AI assistant a lot this hour. Try again later.', code: 'rate_limited' }, 429);

    const b = await body(req, 6 * 1024 * 1024);
    const msgs = Array.isArray(b.messages) ? b.messages : [];
    if (!msgs.length || msgs.length > 40 || msgs[0].role !== 'user' || msgs[msgs.length - 1].role !== 'user') return json({ error: 'Bad request', code: 'invalid_request' }, 400);
    const total = msgs.reduce((s, m) => s + String(m.content || '').length, 0);
    if (total > 260000) return json({ error: 'Too much text', code: 'prompt_too_large' }, 413);
    const messages = msgs.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') }));
    const imgs = (Array.isArray(b.images) ? b.images : []).filter((u) => /^data:image\/(png|jpeg|webp|gif);base64,/.test(u)).slice(0, 1);
    if (imgs.length) {
      const last = messages[messages.length - 1];
      last.content = [{ type: 'text', text: last.content }, ...imgs.map((u) => ({ type: 'image_url', image_url: { url: u } }))];
    }
    if (b.json) messages.unshift({ role: 'system', content: 'Reply with only the JSON value asked for: no Markdown fences, no other text.' });

    const maxTokens = Math.min(Math.max(Number(b.maxTokens) || 2000, 256), 4000);
    if (geminiConfigured()) {
      try {
        const r = await gemini(messages, { maxTokens, json: !!b.json });
        return json({ text: r.text, truncated: r.truncated });
      } catch (e) {
        if (!e || !e.code) throw e;
        // A rejected key or Google outage falls back to AI Gateway below, so CV Coach keeps working.
        if (e.code === 'rate_limited' || e.code === 'blocked' || e.code === 'empty_completion') return json({ error: 'The AI service could not answer right now.', code: e.code }, e.status || 502);
        console.error('Gemini failed, falling back to AI Gateway', e.code);
      }
    }

    const token = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || req.headers.get('x-vercel-oidc-token');
    if (!token) return json({ error: 'AI is not set up on this server yet.', code: 'sampling_disabled' }, 503);
    const r = await fetch((process.env.AI_GATEWAY_URL || 'https://ai-gateway.vercel.sh/v1') + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL(), messages, max_tokens: maxTokens, user: user.uid }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error('AI Gateway error', r.status, JSON.stringify(j).slice(0, 500));
      const code = r.status === 429 ? 'rate_limited' : r.status === 401 || r.status === 403 ? 'sampling_disabled' : 'upstream_error';
      return json({ error: 'The AI service could not answer right now.', code }, r.status === 429 ? 429 : 502);
    }
    const text = j.choices?.[0]?.message?.content || '';
    if (!text.trim()) return json({ error: 'Empty answer', code: 'empty_completion' }, 502);
    return json({ text, truncated: j.choices?.[0]?.finish_reason === 'length' });
  } catch (e) { return fail(e); }
}
