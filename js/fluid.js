/* A small real-time fluid solver (Navier-Stokes on the GPU, WebGL2).
   Each frame: move the velocity along itself, add swirl, work out where it
   piles up, solve for pressure, subtract it, then carry the coloured dye.
   Falls back to the CSS background if the device can't run it. */
window.CD = window.CD || {};
CD.fluid = (() => {
  const canvas = document.getElementById('fluid');
  const none = { splat() {}, burst() {}, palette() {}, run() {}, ok: false };
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) { canvas.hidden = true; return none; }
  gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');

  const VS = `#version 300 es
  in vec2 p; out vec2 v; void main(){ v = p*.5+.5; gl_Position = vec4(p,0,1); }`;
  const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D; in vec2 v; out vec4 o; uniform vec2 px;`;
  const FS = {
    splat: `uniform sampler2D a; uniform float ratio, size; uniform vec2 at; uniform vec3 col;
      void main(){ vec2 d = v-at; d.x *= ratio; o = vec4(texture(a,v).rgb + exp(-dot(d,d)/size)*col, 1); }`,
    advect: `uniform sampler2D vel, a; uniform float dt, fade;
      void main(){ o = texture(a, v - dt*texture(vel,v).xy*px)/(1.+fade*dt); }`,
    curl: `uniform sampler2D vel;
      void main(){ float l=texture(vel,v-vec2(px.x,0)).y, r=texture(vel,v+vec2(px.x,0)).y,
        b=texture(vel,v-vec2(0,px.y)).x, t=texture(vel,v+vec2(0,px.y)).x; o=vec4(.5*(r-l-t+b),0,0,1); }`,
    swirl: `uniform sampler2D vel, a; uniform float dt, amount;
      void main(){ float l=texture(a,v-vec2(px.x,0)).x, r=texture(a,v+vec2(px.x,0)).x,
        b=texture(a,v-vec2(0,px.y)).x, t=texture(a,v+vec2(0,px.y)).x, c=texture(a,v).x;
        vec2 f=.5*vec2(abs(t)-abs(b), abs(r)-abs(l)); f/=length(f)+1e-4; f*=amount*c; f.y*=-1.;
        o=vec4(clamp(texture(vel,v).xy+f*dt,-900.,900.),0,1); }`,
    div: `uniform sampler2D vel;
      void main(){ float l=texture(vel,v-vec2(px.x,0)).x, r=texture(vel,v+vec2(px.x,0)).x,
        b=texture(vel,v-vec2(0,px.y)).y, t=texture(vel,v+vec2(0,px.y)).y; vec2 c=texture(vel,v).xy;
        if(v.x-px.x<0.)l=-c.x; if(v.x+px.x>1.)r=-c.x; if(v.y-px.y<0.)b=-c.y; if(v.y+px.y>1.)t=-c.y;
        o=vec4(.5*(r-l+t-b),0,0,1); }`,
    press: `uniform sampler2D a, dv; uniform float keep;
      void main(){ o=vec4((texture(a,v-vec2(px.x,0)).x+texture(a,v+vec2(px.x,0)).x
        +texture(a,v-vec2(0,px.y)).x+texture(a,v+vec2(0,px.y)).x)*keep*.25-texture(dv,v).x*.25,0,0,1); }`,
    grad: `uniform sampler2D a, vel;
      void main(){ float l=texture(a,v-vec2(px.x,0)).x, r=texture(a,v+vec2(px.x,0)).x,
        b=texture(a,v-vec2(0,px.y)).x, t=texture(a,v+vec2(0,px.y)).x;
        o=vec4(texture(vel,v).xy-.5*vec2(r-l,t-b),0,1); }`,
    show: `uniform sampler2D a;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec3 c=texture(a,v).rgb;
        float dx=length(texture(a,v+vec2(px.x,0)).rgb)-length(texture(a,v-vec2(px.x,0)).rgb);
        float dy=length(texture(a,v+vec2(0,px.y)).rgb)-length(texture(a,v-vec2(0,px.y)).rgb);
        vec3 n=normalize(vec3(-dx,-dy,.22)); float lit=clamp(dot(n,normalize(vec3(-.5,.7,.8))),0.,1.);
        float gloss=pow(lit,22.)*min(1.,length(c)*1.6);
        vec3 bg=mix(vec3(.17,.025,.14),vec3(.085,.015,.15),v.y);
        vec3 dye=(1.-exp(-c*1.5))*(.45+.6*lit);
        o=vec4(bg+dye*.84+gloss*vec3(.22,.13,.17)+(h(v*917.)-.5)/160.,1); }`
  };
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
  const P = {};
  try {
    const vs = sh(gl.VERTEX_SHADER, VS);
    for (const k in FS) {
      const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + FS[k]));
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const m = gl.getActiveUniform(p, i).name; u[m] = gl.getUniformLocation(p, m); }
      P[k] = { p, u };
    }
  } catch (e) { console.warn('Fluid background is off:', e.message); canvas.hidden = true; return none; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const target = (w, h) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, val] of [['MIN_FILTER', gl.LINEAR], ['MAG_FILTER', gl.LINEAR], ['WRAP_S', gl.CLAMP_TO_EDGE], ['WRAP_T', gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], val);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb, w, h, ok, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); } };
  };
  const pair = (w, h) => { let a = target(w, h), b = target(w, h); return { get r() { return a; }, get w() { return b; }, flip() { [a, b] = [b, a]; }, free() { a.free(); b.free(); }, ok: a.ok }; };

  const small = matchMedia('(max-width:820px),(pointer:coarse)').matches;
  let level = small ? 1 : 2;                         // 2 = full, 0 = lightest
  const DYE = [256, 400, 640], SIM = [72, 96, 128], ITER = [8, 12, 18];
  let vel, dye, prs, dv, cu, ratio = 1;
  function size() {
    const w = innerWidth, h = innerHeight; ratio = w / h;
    const k = level === 2 ? 1 : level === 1 ? .8 : .55;
    canvas.width = Math.max(2, w * k | 0); canvas.height = Math.max(2, h * k | 0);
    const d = n => ratio > 1 ? [Math.round(n * ratio), n] : [n, Math.round(n / ratio)];
    [vel, dye, prs, dv, cu].forEach(x => x?.free());
    vel = pair(...d(SIM[level])); prs = pair(...d(SIM[level])); dye = pair(...d(DYE[level]));
    dv = target(...d(SIM[level])); cu = target(...d(SIM[level]));
    return vel.ok && dye.ok;
  }
  if (!size()) { canvas.hidden = true; return none; }

  let U;
  const use = (k, w, h) => { gl.useProgram(P[k].p); U = P[k].u; if (U.px) gl.uniform2f(U.px, 1 / w, 1 / h); };
  const tex = (name, t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(U[name], i); };
  const draw = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  let colours = [[1, .2, .5], [.62, .2, 1], [1, .45, .62]];
  const pick = () => colours[Math.random() * colours.length | 0];
  /* x,y in 0..1 from the top left; dx,dy are the push */
  function splat(x, y, dx, dy, c = pick(), r = .0022, power = .3) {
    use('splat', 1, 1); gl.uniform1f(U.ratio, ratio); gl.uniform2f(U.at, x, 1 - y);
    gl.uniform1f(U.size, r); tex('a', vel.r, 0); gl.uniform3f(U.col, dx, -dy, 0); draw(vel.w); vel.flip();
    gl.uniform1f(U.size, r * 1.3); tex('a', dye.r, 0); gl.uniform3f(U.col, c[0] * power, c[1] * power, c[2] * power); draw(dye.w); dye.flip();
  }
  function burst(x, y, n = 10) { if (!on) return; for (let i = 0; i < n; i++) { const a = i / n * 6.283; splat(x, y, Math.cos(a) * 700, Math.sin(a) * 700, pick(), .003, .35); } }

  function step(dt) {
    const s = vel.r;
    gl.disable(gl.BLEND);
    use('curl', s.w, s.h); tex('vel', vel.r, 0); draw(cu);
    use('swirl', s.w, s.h); tex('vel', vel.r, 0); tex('a', cu, 1); gl.uniform1f(U.dt, dt); gl.uniform1f(U.amount, 22); draw(vel.w); vel.flip();
    use('div', s.w, s.h); tex('vel', vel.r, 0); draw(dv);
    use('press', s.w, s.h); tex('dv', dv, 1);
    for (let i = 0; i < ITER[level]; i++) { gl.uniform1f(U.keep, i ? 1 : .8); tex('a', prs.r, 0); draw(prs.w); prs.flip(); }
    use('grad', s.w, s.h); tex('a', prs.r, 0); tex('vel', vel.r, 1); draw(vel.w); vel.flip();
    use('advect', s.w, s.h); gl.uniform1f(U.dt, dt); gl.uniform1f(U.fade, .35); tex('vel', vel.r, 0); tex('a', vel.r, 1); draw(vel.w); vel.flip();
    use('advect', s.w, s.h); gl.uniform1f(U.dt, dt); gl.uniform1f(U.fade, .5); tex('vel', vel.r, 0); tex('a', dye.r, 1); draw(dye.w); dye.flip();
  }

  /* two invisible brushes keep drawing a heart in the liquid */
  const heart = t => [.5 + Math.pow(Math.sin(t), 3) * Math.min(.34, .3 / ratio + .06), .47 - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 * .33];
  let on = false, last = 0, clock = 0, avg = 16, seen = 0, raf = 0, skip = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const gap = now - last; last = now; if (gap > 400) return;
    avg += (gap - avg) * .04;
    if (++seen > 90 && avg > 27) { if (level > 0) { level--; size(); seed(); } else skip = true; seen = 0; avg = 16; }
    if (skip && seen % 2) return;
    const dt = Math.min(gap * (skip ? 2 : 1) / 1000, .033); clock += dt * .75;
    for (const [off, i] of [[0, 0], [Math.PI, 1]]) {
      const [x, y] = heart(clock + off), [a, b] = heart(clock + off + .02);
      splat(x, y, (a - x) * 9000, (b - y) * 9000, colours[i % colours.length], .0011, .085);
    }
    step(dt);
    use('show', dye.r.w, dye.r.h); tex('a', dye.r, 0); draw(null);
  }
  function seed() { for (let i = 0; i < 7; i++) splat(Math.random(), Math.random(), (Math.random() - .5) * 900, (Math.random() - .5) * 900, pick(), .006, .3); }
  function run(v) {
    if (v === on) return; on = v; canvas.hidden = !v; cancelAnimationFrame(raf);
    if (v) { last = performance.now(); seed(); raf = requestAnimationFrame(frame); }
  }
  let px, py;
  addEventListener('pointermove', e => {
    if (!on) return; const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
    if (px != null) { const dx = x - px, dy = y - py; if (Math.abs(dx) + Math.abs(dy) > .0005) splat(x, y, dx * 5200, dy * 5200, pick(), .0016, .16); }
    px = x; py = y;
  }, { passive: true });
  addEventListener('pointerdown', e => { px = e.clientX / innerWidth; py = e.clientY / innerHeight; burst(px, py, 6); }, { passive: true });
  let sy = scrollY;
  addEventListener('scroll', () => { const d = scrollY - sy; sy = scrollY; if (on && Math.abs(d) > 2) splat(Math.random(), .5, 0, Math.max(-700, Math.min(700, -d * 14)), pick(), .008, .05); }, { passive: true });
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (Math.abs(innerWidth / innerHeight - ratio) > .12 || innerWidth > canvas.width * 2.2) { size(); if (on) seed(); } }, 250); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); run(false); });
  return { splat, burst, run, palette(c) { colours = c; }, ok: true };
})();
