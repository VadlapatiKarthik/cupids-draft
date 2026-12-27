/* Reads a pasted chat or a WhatsApp export and works out the plain numbers. No AI here. */
window.CD = window.CD || {};
CD.chat = (() => {
  const D = String.raw`(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})`, T = String.raw`(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?\s?m\.?)?`;
  const A = RegExp(String.raw`^\[${D},?\s+${T}\]\s*([^:]{1,60}):\s?(.*)$`, 'i'), B = RegExp(String.raw`^${D},?\s+${T}\s+[-–]\s+([^:]{1,60}):\s?(.*)$`, 'i');
  const SYS = RegExp(String.raw`^\[?${D},?\s+${T}(\]|\s+[-–])`, 'i');
  const JUNK = /^<?(media|image|video|audio|sticker|gif|document|contact card) omitted>?$|^(this message was deleted|you deleted this message|null)\.?$|end-to-end encrypted|<attached:/i;

  function parse(raw) {
    const lines = raw.replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '').split(/\r?\n/), found = [];
    let whatsapp = false, last = null;
    for (const line of lines) {
      const m = line.match(A) || line.match(B);
      if (m) { whatsapp = true; last = { d: [+m[1], +m[2], +m[3]], hh: +m[4], mm: +m[5], ap: (m[6] || '')[0]?.toLowerCase(), who: m[7].trim(), text: m[8].trim() }; found.push(last); continue; }
      if (SYS.test(line)) { last = null; continue; }
      const s = !whatsapp && line.match(/^\s*([^\s:][^:]{0,29}):\s+(.*)$/);
      if (s && !/https?$/i.test(s[1])) { last = { who: s[1].trim(), text: s[2].trim() }; found.push(last); }
      else if (last && line.trim()) last.text += '\n' + line.trim();
    }
    const us = found.some(m => m.d && m.d[1] > 12);   // day first, unless that can't be right
    const msgs = found.filter(m => m.text && !JUNK.test(m.text)).map(m => {
      if (!m.d) return { who: m.who, text: m.text };
      let [d, mo, y] = us ? [m.d[1], m.d[0], m.d[2]] : m.d, h = m.hh; if (y < 100) y += 2000;
      if (m.ap === 'p' && h < 12) h += 12; if (m.ap === 'a' && h === 12) h = 0;
      return { who: m.who, text: m.text, t: new Date(y, mo - 1, d, h, m.mm).getTime() };
    });
    return { msgs, names: [...new Set(msgs.map(m => m.who))], whatsapp };
  }
  const ME = /^(me|i|you|myself)$/i, HER = /^(her|she|them|they|him|he)$/i;
  const guessMe = (names, known) => names.find(n => ME.test(n)) || names.find(n => known.some(k => k.toLowerCase() === n.toLowerCase())) || (names.length === 2 && names.find(n => HER.test(n)) ? names.find(n => !HER.test(n)) : null);

  const words = t => (t.match(/\S+/g) || []).length, mid = a => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : null;
  const EMO = /\p{Extended_Pictographic}/u, clamp = n => Math.max(0, Math.min(100, Math.round(n)));
  function stats(msgs, me) {
    const m = msgs.slice(-400), side = f => m.filter(x => (x.who === me) === f), mine = side(true), hers = side(false);
    if (mine.length < 3 || hers.length < 3) return null;
    const sum = a => a.reduce((n, x) => n + words(x.text), 0), q = a => a.filter(x => x.text.includes('?')).length, em = a => a.filter(x => EMO.test(x.text)).length;
    const r = { count: m.length, mine: mine.length, hers: hers.length, myWords: sum(mine) / mine.length, herWords: sum(hers) / hers.length, myQ: q(mine), herQ: q(hers), herEmoji: em(hers) / hers.length };
    const gaps = []; let starts = 0, herStarts = 0;
    m.forEach((x, i) => { const p = m[i - 1]; if (!x.t) return; const g = p?.t ? (x.t - p.t) / 6e4 : Infinity;
      if (g > 360) { starts++; if (x.who !== me) herStarts++; } else if (p.who === me && x.who !== me) gaps.push(g); });
    if (gaps.length > 3) r.reply = mid(gaps);
    if (starts > 2) r.starts = herStarts / starts;
    const mw = sum(mine), hw = sum(hers), parts = [clamp(Math.min(1, hw / mw * 1.15) * 100), clamp(35 + r.herQ / hers.length * 260)];
    if (r.reply != null) parts.push(clamp(100 - 16 * Math.log2(1 + r.reply / 4)));
    if (r.starts != null) parts.push(clamp(30 + r.starts * 130));
    r.effort = parts[0]; r.quick = Math.round(12 + parts.reduce((a, b) => a + b, 0) / parts.length * .68);   // numbers alone never earn a top score
    return r;
  }
  const mins = n => n < 1.5 ? 'about a minute' : n < 60 ? Math.round(n) + ' min' : (n / 60).toFixed(n < 600 ? 1 : 0).replace('.0', '') + ' h';
  function facts(r) {
    const f = [['Messages', `You ${r.mine}, her ${r.hers}`], ['Words per message', `You ${r.myWords.toFixed(0)}, her ${r.herWords.toFixed(0)}`], ['Questions asked', `You ${r.myQ}, her ${r.herQ}`]];
    if (r.reply != null) f.push(['Her usual reply time', mins(r.reply)]);
    if (r.starts != null) f.push(['Chats she starts', Math.round(r.starts * 100) + '%']);
    return f;
  }
  const forAI = (msgs, me) => { let s = msgs.slice(-160).map(m => (m.who === me ? 'ME: ' : 'HER: ') + m.text.slice(0, 600)).join('\n'); return s.slice(-14000); };
  const label = n => n < 35 ? 'Cooling off' : n < 55 ? 'Lukewarm' : n < 75 ? 'Warming up' : n < 90 ? 'Real sparks' : 'On fire';
  return { parse, guessMe, stats, facts, forAI, label, clamp, isGeneric: n => ME.test(n) || HER.test(n) };
})();
