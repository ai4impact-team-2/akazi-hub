// Google Gemini client (no dependencies). Reads GEMINI_API_KEY from the server's environment;
// the key never reaches the browser.
// Works with Google AI Studio keys (generativelanguage.googleapis.com) and falls back to
// Vertex AI express-mode keys (aiplatform.googleapis.com), which share the same request format.

const KEY = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
export const geminiConfigured = () => !!KEY();

// First model that works is remembered for the life of the function instance.
const MODELS = () => (process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : [])
  .concat(['gemini-3.7-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.1-flash-lite'])
  .filter((m, i, a) => m && a.indexOf(m) === i);
const HOSTS = [
  { name: 'aistudio', url: (m) => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent` },
  { name: 'vertex', url: (m) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${m}:generateContent` },
];
let good = null; // { host, model }

// messages: [{ role: 'user'|'assistant'|'system', content: string | [{type:'text',text}|{type:'image_url',image_url:{url}}] }]
function toGemini(messages) {
  const sys = [], contents = [];
  for (const m of messages) {
    const parts = [];
    const items = Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content ?? '') }];
    for (const it of items) {
      if (it.type === 'text' && it.text) parts.push({ text: it.text });
      else if (it.type === 'image_url') {
        const mm = /^data:(image\/[a-z]+);base64,(.+)$/s.exec(it.image_url?.url || '');
        if (mm) parts.push({ inlineData: { mimeType: mm[1], data: mm[2] } });
      }
    }
    if (!parts.length) continue;
    if (m.role === 'system') { sys.push(...parts); continue; }
    const role = m.role === 'assistant' ? 'model' : 'user';
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts); else contents.push({ role, parts });
  }
  return { sys, contents };
}

async function call(host, model, payload, ms) {
  try {
    const r = await fetch(host.url(model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY() },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(ms),
    });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  } catch (e) {
    return { ok: false, status: 504, j: { error: String(e && e.name || e) } };
  }
}

// Returns { text, truncated }. Throws { status, code } on failure.
export async function gemini(messages, { maxTokens = 2000, json = false, system = '' } = {}) {
  if (!KEY()) throw { status: 503, code: 'sampling_disabled' };
  const { sys, contents } = toGemini(messages);
  if (system) sys.unshift({ text: system });
  if (!contents.length || contents[0].role !== 'user') contents.unshift({ role: 'user', parts: [{ text: '(start)' }] });

  const base = {
    contents,
    ...(sys.length ? { systemInstruction: { parts: sys } } : {}),
    generationConfig: {
      // Thinking tokens count toward the limit, so leave room above the visible answer.
      maxOutputTokens: Math.min(maxTokens + 4096, 16384),
      temperature: 0.6,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
    safetySettings: ['HARASSMENT', 'HATE_SPEECH', 'SEXUALLY_EXPLICIT', 'DANGEROUS_CONTENT']
      .map((c) => ({ category: 'HARM_CATEGORY_' + c, threshold: 'BLOCK_MEDIUM_AND_ABOVE' })),
  };
  const withThinking = (model) => /^gemini-3/.test(model)
    ? { ...base, generationConfig: { ...base.generationConfig, thinkingConfig: { thinkingLevel: 'low' } } } : base;

  // Known-good host/model first, then every other combination.
  const all = HOSTS.flatMap((host) => MODELS().map((model) => ({ host, model })));
  // The Vertex endpoint is only tried when AI Studio rejects the key itself (401/403 or API_KEY_INVALID).
  const tries = good ? [good, ...all.filter((t) => t.host === good.host && t.model !== good.model)] : all;
  let keyRejected = false;
  const started = Date.now();
  let lastErr = null;
  for (const t of tries) {
    if (t.host.name === 'vertex' && !keyRejected && !good) continue;
    const left = 55000 - (Date.now() - started);
    if (left < 4000) break;
    const ms = Math.min(tries.indexOf(t) === 0 ? 30000 : 20000, left);
    let r = await call(t.host, t.model, withThinking(t.model), ms);
    if (r.status === 400 && /thinking/i.test(JSON.stringify(r.j))) r = await call(t.host, t.model, base, ms);
    if (r.ok) {
      const c = r.j.candidates?.[0];
      const text = (c?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
      if (!text.trim()) {
        const blocked = r.j.promptFeedback?.blockReason || c?.finishReason === 'SAFETY';
        throw { status: 502, code: blocked ? 'blocked' : 'empty_completion' };
      }
      good = t;
      return { text, truncated: c?.finishReason === 'MAX_TOKENS', model: t.model };
    }
    lastErr = r;
    if (t.host.name === 'aistudio' && (r.status === 401 || r.status === 403 || /API_KEY_INVALID|API key not valid/i.test(JSON.stringify(r.j)))) keyRejected = true;
    console.error('Gemini error', t.host.name, t.model, r.status, JSON.stringify(r.j).slice(0, 300));
    // 429 = quota used up for this key: other models share it on the free tier, but try once more on a different model.
    // 404 = model not on this host; 5xx/timeout = busy; 400/401/403 = key not for this host. Move on in each case.
  }
  const s = lastErr?.status;
  throw { status: s === 429 ? 429 : 502, code: s === 429 ? 'rate_limited' : s === 401 || s === 403 ? 'sampling_disabled' : 'upstream_error' };
}
