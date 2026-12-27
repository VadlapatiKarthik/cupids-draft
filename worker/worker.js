/* Optional. A tiny Cloudflare Worker that keeps your AI key secret, so friends
   can use the site without a key of their own.

   Secrets to set (never write them in this file):
     APP_CODE           a password you give your friends
     ANTHROPIC_API_KEY  or  GEMINI_API_KEY
   Plain variables:
     ALLOWED_ORIGIN     https://yourname.github.io
     MODEL              optional, to change the model

   The code stops strangers. It does not cap your bill, so also set a spending
   limit with your AI provider. */
export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    const allowed = !!env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN;
    const headers = { 'content-type': 'application/json', 'vary': 'origin', ...(allowed && { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type,x-app-code', 'access-control-allow-methods': 'POST' }) };
    const reply = (status, body) => new Response(body ? JSON.stringify(body) : null, { status, headers });

    if (req.method === 'OPTIONS') return reply(204);
    if (!allowed) return reply(403, { error: 'This site is not allowed' });
    if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
    if (!env.APP_CODE || req.headers.get('x-app-code') !== env.APP_CODE) return reply(401, { error: 'Wrong access code' });

    const raw = await req.text();
    if (raw.length > 8e6) return reply(413, { error: 'Too large' });
    let prompt, images;
    try { ({ prompt, images = [] } = JSON.parse(raw)); } catch { return reply(400, { error: 'Bad request' }); }
    if (typeof prompt !== 'string' || !prompt || prompt.length > 60000 || !Array.isArray(images) || images.length > 4) return reply(400, { error: 'Bad request' });

    const claude = !!env.ANTHROPIC_API_KEY;
    const r = claude
      ? await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model: env.MODEL || 'claude-sonnet-5-6', max_tokens: 6000, messages: [{ role: 'user', content: [...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), { type: 'text', text: prompt }] }] })
        })
      : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.MODEL || 'gemini-3.8-flash'}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [...images.map(i => ({ inlineData: { mimeType: i.type, data: i.data } })), { text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } })
        });
    if (!r.ok) return reply(r.status === 429 ? 429 : 502, { error: 'The AI service returned ' + r.status });
    const j = await r.json();
    const text = claude ? (j.content || []).filter(p => p.type === 'text').map(p => p.text).join('') : (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
    return reply(200, { text });
  }
};
