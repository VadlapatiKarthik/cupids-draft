/* Cupid, his arrow, the liquid heart, falling petals and heart bursts. */
window.CD = window.CD || {};
CD.stage = (() => {
  const $ = i => document.getElementById(i);
  let calm = false;
  const tween = (ms, f, ease = t => 1 - Math.pow(1 - t, 3)) => new Promise(done => {
    if (calm) { f(1); return done(); }
    const s = performance.now(); (function go(n) { const t = Math.min(1, (n - s) / ms); f(ease(t)); t < 1 ? requestAnimationFrame(go) : done(); })(s);
  });

  /* --- the bow --- */
  let pull = 0, shaking = false;
  function setPull(p) {
    pull = p; const x = 214 - 46 * p;
    $('string').setAttribute('d', `M222 58L${x} 130L222 202`);
    $('armBack').setAttribute('d', `M146 138Q${118 - 16 * p} ${150 - 4 * p} ${x - 2} 131`);
    $('handBack').setAttribute('cx', x - 1);
    $('bolt').setAttribute('transform', `translate(${x} 130)`);
  }
  function shake() { if (!shaking || calm) return; setPull(1 + Math.sin(performance.now() / 28) * .025); requestAnimationFrame(shake); }
  async function aim() { $('bolt').style.opacity = 1; await tween(520, t => setPull(t)); shaking = true; shake(); }
  async function relax() { shaking = false; const f = pull; await tween(400, t => setPull(f * (1 - t))); }
  const centre = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  async function fire() {
    if (pull < .5) await aim();
    shaking = false;
    const [hx, hy] = centre($('heart')), b = $('bolt').getBoundingClientRect(), fly = $('fly');
    if (!calm && b.bottom > 0 && b.top < innerHeight) {
      const x = b.left, y = b.top + b.height / 2;
      $('bolt').style.opacity = 0; tween(160, t => setPull(1 - t), t => t * t);
      fly.style.display = 'block'; let lx = x, ly = y;
      await tween(430, t => {
        const nx = x + (hx - x - b.width * .8) * t, ny = y + (hy - y) * t - Math.sin(t * Math.PI) * 34;
        fly.style.transform = `translate(${nx}px,${ny - 14}px) rotate(${Math.atan2(ny - ly, nx - lx + .01)}rad)`;
        CD.fluid.splat((nx + 60) / innerWidth, ny / innerHeight, 700, 0, undefined, .0012, .18); lx = nx; ly = ny;
      }, t => t);
      fly.style.display = 'none';
    } else setPull(0);
    kick(26); burst(hx, hy, 34); CD.fluid.burst(hx / innerWidth, hy / innerHeight, 14);
    setTimeout(() => { $('bolt').style.opacity = 1; }, 500);
  }

  /* --- the liquid heart: a row of springs makes the surface --- */
  const hc = $('heart'), h = hc.getContext('2d'), N = 48, Y = new Float32Array(N), V = new Float32Array(N);
  let level = .12, want = .12, shown = null, bubbles = [], asleep = false;
  function trace(c, s) { c.beginPath(); c.moveTo(.5 * s, .9 * s); c.bezierCurveTo(.12 * s, .64 * s, .02 * s, .44 * s, .06 * s, .28 * s); c.bezierCurveTo(.11 * s, .08 * s, .38 * s, .06 * s, .5 * s, .26 * s); c.bezierCurveTo(.62 * s, .06 * s, .89 * s, .08 * s, .94 * s, .28 * s); c.bezierCurveTo(.98 * s, .44 * s, .88 * s, .64 * s, .5 * s, .9 * s); c.closePath(); }
  function kick(f, at = N / 2 | 0) { if (calm) return; for (let i = -4; i <= 4; i++) if (V[at + i] !== undefined) V[at + i] -= f * (1 - Math.abs(i) / 5); }
  hc.addEventListener('pointermove', e => { const r = hc.getBoundingClientRect(); kick(Math.min(6, Math.abs(e.movementY) * .6 + 1), (e.clientX - r.left) / r.width * N | 0); });
  hc.addEventListener('pointerdown', e => { kick(20); burst(e.clientX, e.clientY, 10); });
  function drawHeart(now) {
    const d = Math.min(2, devicePixelRatio || 1), s = Math.round(hc.clientWidth * d); if (!s) return;
    if (hc.width !== s) hc.width = hc.height = s;
    if (calm) { level = want; Y.fill(0); } else {
      level += (want - level) * .03;
      for (let i = 0; i < N; i++) { V[i] += -.022 * Y[i] - .022 * V[i]; Y[i] += V[i] * .5; }
      for (let k = 0; k < 3; k++) for (let i = 1; i < N - 1; i++) V[i] += ((Y[i - 1] + Y[i + 1]) / 2 - Y[i]) * .16;
      if (Math.random() < .04) bubbles.push({ x: .25 + Math.random() * .5, y: .86, r: .006 + Math.random() * .014 });
    }
    h.clearRect(0, 0, s, s); h.save(); trace(h, s); h.fillStyle = '#3d0f45'; h.fill(); h.clip();
    const top = (.88 - level * .74) * s;
    for (const [lag, col, amp] of [[1.8, '#a02fd6', .02], [0, '#ff3f86', .016]]) {
      h.beginPath(); h.moveTo(0, s);
      for (let i = 0; i < N; i++) h.lineTo(i / (N - 1) * s, top + Y[i] * s / 300 + (calm ? 0 : Math.sin(i / 6 + now / 520 + lag) * amp * s) - (lag ? .025 * s : 0));
      h.lineTo(s, s); h.closePath(); h.fillStyle = col; h.fill();
    }
    h.fillStyle = '#ffffff55';
    bubbles = bubbles.filter(b => { b.y -= .003 + b.r * .12; h.beginPath(); h.arc((b.x + Math.sin(b.y * 30) * .008) * s, b.y * s, b.r * s, 0, 7); if (b.y * s > top + 4) h.fill(); return b.y * s > top; });
    h.fillStyle = '#ffffff40'; h.beginPath(); h.ellipse(.24 * s, .27 * s, .055 * s, .11 * s, .6, 0, 7); h.fill();
    h.fillStyle = '#1a052430'; h.beginPath(); h.ellipse(.86 * s, .62 * s, .3 * s, .12 * s, -.9, 0, 7); h.fill();
    h.restore(); trace(h, s); h.lineWidth = .018 * s; h.strokeStyle = '#ffc1da'; h.stroke();
    if (shown != null) { h.fillStyle = '#fff'; h.strokeStyle = '#3a0a30'; h.lineWidth = .03 * s; h.lineJoin = 'round'; h.textAlign = 'center'; h.font = `${.27 * s}px "Yeseva One",Georgia,serif`; h.strokeText(Math.round(level * 100), .5 * s, .57 * s); h.fillText(Math.round(level * 100), .5 * s, .57 * s); }
  }
  function score(n) { shown = n; want = n == null ? .12 : Math.max(.02, n / 100); if (calm) drawHeart(0); }

  /* --- petals behind the page, bursts in front of it --- */
  const back = $('petals'), pc = back.getContext('2d'), front = $('bursts'), fc = front.getContext('2d');
  let petals = [], sparks = [];
  const COL = ['#ff4f93', '#ff8fb8', '#c46bff', '#ffd18c', '#ffb3cf'];
  function fit() { const d = Math.min(1.5, devicePixelRatio || 1); for (const c of [back, front]) { c.width = innerWidth * d; c.height = innerHeight * d; c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); } petals = Array.from({ length: innerWidth < 820 ? 10 : 22 }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, s: 6 + Math.random() * 9, a: Math.random() * 6, f: .3 + Math.random() * .7, c: COL[Math.random() * 2 | 0] })); }
  const mini = (c, s) => { c.beginPath(); c.moveTo(0, s * .8); c.bezierCurveTo(-s * 1.3, -s * .1, -s * .6, -s, 0, -s * .3); c.bezierCurveTo(s * .6, -s, s * 1.3, -s * .1, 0, s * .8); c.fill(); };
  function burst(x, y, n = 20) { if (calm) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 9; sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, s: 4 + Math.random() * 11, r: Math.random() * 6, vr: (Math.random() - .5) * .3, life: 1, c: COL[Math.random() * COL.length | 0] }); } }
  let dirty = false;
  function loop(now) {
    if (asleep) return; requestAnimationFrame(loop);
    if (hc.getBoundingClientRect().bottom > 0) drawHeart(now);
    pc.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of petals) { p.y += p.f; p.x += Math.sin(now / 1400 + p.a) * .5; if (p.y > innerHeight + 20) { p.y = -20; p.x = Math.random() * innerWidth; } pc.save(); pc.translate(p.x, p.y); pc.rotate(p.a + now / 2600 * p.f); pc.scale(1, .45 + .55 * Math.abs(Math.sin(now / 900 + p.a))); pc.globalAlpha = .55; pc.fillStyle = p.c; pc.beginPath(); pc.moveTo(0, -p.s); pc.quadraticCurveTo(p.s, -p.s * .2, 0, p.s); pc.quadraticCurveTo(-p.s, -p.s * .2, 0, -p.s); pc.fill(); pc.restore(); }
    if (sparks.length || dirty) {
      fc.clearRect(0, 0, innerWidth, innerHeight); dirty = sparks.length > 0;
      sparks = sparks.filter(p => { p.x += p.vx; p.y += p.vy; p.vy += .22; p.vx *= .985; p.r += p.vr; p.life -= .016; if (p.life <= 0) return false; fc.save(); fc.translate(p.x, p.y); fc.rotate(p.r); fc.globalAlpha = Math.min(1, p.life * 1.6); fc.fillStyle = p.c; mini(fc, p.s); fc.restore(); return true; });
    }
  }
  function setCalm(v) {
    calm = v; asleep = v; document.documentElement.classList.toggle('calm', v); CD.fluid.run(!v);
    if (v) { sparks = []; pc.clearRect(0, 0, innerWidth, innerHeight); fc.clearRect(0, 0, innerWidth, innerHeight); setPull(0); requestAnimationFrame(() => drawHeart(0)); }
    else requestAnimationFrame(loop);
  }
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { fit(); if (calm) drawHeart(0); }, 150); });
  fit(); setPull(0);

  /* cards fly out of the heart into place, and tilt under the mouse */
  function deal(cards) {
    if (calm) return; const [x, y] = centre(hc);
    cards.forEach((c, i) => { const [a, b] = centre(c); c.animate([{ transform: `translate(${x - a}px,${Math.max(-900, y - b)}px) rotate(${(i % 2 ? 1 : -1) * 50}deg) scale(.1)`, opacity: 0 }, { opacity: 1, offset: .35 }, { transform: `rotate(${(i % 2 ? -1 : 1) * 3}deg) scale(1.03)`, offset: .82 }, { transform: 'none' }], { duration: 820, delay: i * 75, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }); });
  }
  function tilt(c) {
    if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    c.addEventListener('pointermove', e => { if (calm) return; const r = c.getBoundingClientRect(); c.style.transform = `perspective(700px) rotateX(${((e.clientY - r.top) / r.height - .5) * -9}deg) rotateY(${((e.clientX - r.left) / r.width - .5) * 11}deg)`; });
    c.addEventListener('pointerleave', () => { c.style.transform = ''; });
  }
  return { aim, relax, fire, score, burst, setCalm, deal, tilt, get calm() { return calm; } };
})();
