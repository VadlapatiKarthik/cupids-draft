/* One function, CD.ai.ask(prompt, {images, signal}), and four ways to answer it:
   - "claude"    inside claude.ai the page asks Claude directly, no key needed
   - "gemini"    your own Google AI Studio key
   - "anthropic" your own Claude API key
   - "server"    your own small server (see worker/worker.js), so friends need no key
   Never write a key into these files: everything on GitHub Pages is public. */
window.CD = window.CD || {};
CD.ai = (() => {
  const KEY = 'cupids-draft-ai', inClaude = !!window.claude?.use;
  const blank = { mode: 'gemini', gemini: { key: '', model: 'gemini-3.8-flash' }, anthropic: { key: '', model: 'claude-sonnet-5-6' }, server: { url: '', code: '' }, keep: true };
  let cfg = structuredClone(blank);
  for (const s of ['localStorage', 'sessionStorage']) try { const c = JSON.parse(window[s].getItem(KEY)); if (c) { cfg = { ...blank, ...c }; break; } } catch {}
  function save(c) {
    cfg = c;
    try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); (c.keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(c)); } catch {}
  }
  const forget = () => { cfg = structuredClone(blank); try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch {} };
  const ready = () => inClaude || (cfg.mode === 'server' ? !!cfg.server.url : !!cfg[cfg.mode].key);
  const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
  const err = (code, detail) => Object.assign(Error(detail || code), { code });

  async function post(url, headers, body, signal) {
    let r; try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal }); }
    catch (e) { throw e.name === 'AbortError' ? e : err('network'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const m = j.error?.message || j.error || '';
    throw err(r.status === 401 || r.status === 403 || /api key/i.test(m) ? 'key' : r.status === 429 ? 'rate_limited' : r.status === 404 ? 'model' : r.status >= 500 ? 'busy' : 'failed', String(m).slice(0, 200));
  }
  const G = 'https://generativelanguage.googleapis.com/v1beta/';
  async function newestFlash(signal) {
    const r = await fetch(G + 'models?pageSize=200', { headers: { 'x-goog-api-key': cfg.gemini.key }, signal }); if (!r.ok) throw err('model');
    const names = (await r.json()).models.filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', '')).filter(n => /^gemini-[\d.]+-flash$/.test(n));
    if (!names.length) throw err('model'); return names.sort((a, b) => parseFloat(b.slice(7)) - parseFloat(a.slice(7)))[0];
  }
  async function gemini(prompt, imgs, signal, again) {
    try {
      const j = await post(`${G}models/${encodeURIComponent(cfg.gemini.model)}:generateContent`, { 'x-goog-api-key': cfg.gemini.key }, {
        contents: [{ role: 'user', parts: [...imgs.map(i => ({ inlineData: { mimeType: i.type, data: i.data } })), { text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      }, signal);
      const t = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (!t) throw err('blocked'); return t;
    } catch (e) {
      if (e.code !== 'model' || again) throw e;
      cfg.gemini.model = await newestFlash(signal); save(cfg); return gemini(prompt, imgs, signal, true);
    }
  }
  async function anthropic(prompt, imgs, signal) {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': cfg.anthropic.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, {
      model: cfg.anthropic.model, max_tokens: 6000,
      messages: [{ role: 'user', content: [...imgs.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })), { type: 'text', text: prompt }] }]
    }, signal);
    const t = (j.content || []).filter(p => p.type === 'text').map(p => p.text).join(''); if (!t) throw err('blocked'); return t;
  }
  const parse = t => { const a = t.indexOf('{'), b = t.lastIndexOf('}'); try { return JSON.parse(t.slice(a, b + 1)); } catch { throw err('shape'); } };

  async function ask(prompt, { images = [], signal } = {}) {
    if (inClaude) {
      const s = await window.claude.use('sample'); if (!s) throw err('none');
      const o = { signal, modelTier: 'default', cache: false };
      if (images.length) { if (!(await s.limits()).images) throw err('noimg'); o.images = images; }
      return s.json(prompt, o);
    }
    if (!ready()) throw err('setup');
    const imgs = await Promise.all(images.map(async b => ({ type: b.type, data: await b64(b) })));
    if (cfg.mode === 'server') return parse((await post(cfg.server.url, { 'x-app-code': cfg.server.code }, { prompt, images: imgs }, signal)).text || '');
    return parse(await (cfg.mode === 'gemini' ? gemini : anthropic)(prompt, imgs, signal));
  }
  const say = e => ({
    none: "The page can't reach Claude here. Open it on claude.ai while signed in.", not_granted: 'The page needs your permission to use Claude. Try again and allow it.',
    setup: 'Connect an AI first, in Settings.', key: "That key or code wasn't accepted. Check it in Settings.", rate_limited: "You've hit the limit for now. Wait a minute and try again.",
    model: "That model isn't available on your key. Pick another in Settings.", network: "Couldn't connect. Check your internet, or the server address in Settings.",
    busy: 'The AI is overloaded right now. Try again in a moment.', blocked: "The AI wouldn't answer that one. Try wording it differently.", noimg: "Screenshots don't work in this view. Paste the chat as text."
  })[e?.code] || "That didn't work, but nothing you typed is lost. Try again.";
  return { ask, say, ready, save, forget, inClaude, get cfg() { return structuredClone(cfg); } };
})();
