/* RACE AS ONE — shared UI: broadcast renderer, HUD, consoles, mini-games, results, sound.
   Used by the solo app, the host/projector screen and the player phone screen. */
(function (root) {
  'use strict';
  const I = root.RAO_I18N; const t = I.t;
  const DIVS = ['rc', 'rider', 'eng', 'pit', 'data'];
  const DIVC = { rc: '#4f8bff', rider: '#35d2ff', eng: '#a4b9ff', pit: '#e9efff', data: '#6fe3c8', team: '#ffffff' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtT = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const $ = (sel, el) => (el || document).querySelector(sel);
  root.RAO_CONTROL_OWNER = { pace: 'rc.director', stance: 'rc.strategist', box: 'rc.pitwall', map: 'eng.mapping', mix: 'eng.fuel', susp: 'eng.suspension', cooling: 'eng.thermal', boost: 'eng.boost', prep: 'pit.tyres' };

  // ---------------------------------------------------------------- icons (stroke, 24px grid)
  const P = {
    rc: '<circle cx="12" cy="13" r="8"/><path d="M12 13l4-3M9 2h6M12 2v3"/><circle cx="12" cy="13" r="1.2"/>',
    rider: '<path d="M4 15a8 8 0 0 1 16-3l-1 5H8a4 4 0 0 1-4-2z"/><path d="M13 12h7M6 17l-1 3h13"/>',
    eng: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="7"/>',
    pit: '<path d="M14.5 5.5a4 4 0 0 0 4.9 5L21 12l-9 9-2-2 8.6-8.6a4 4 0 0 1-4.1-4.9z"/><path d="M3 3l7 7M5 9l4-4M2 22l6-6"/>',
    data: '<path d="M4 20V12M10 20V6M16 20v-9M22 20H2"/><path d="M19 20V3"/>',
    hub: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    flag: '<path d="M5 21V4M5 4h12l-2 4 2 4H5"/><path d="M9 4v8M13 4v8M5 8h12"/>',
    report: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>',
    sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 8a5 5 0 0 1 0 8M19.5 5.5a9 9 0 0 1 0 13"/>',
    mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 18z"/>',
    rain: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
    team: '<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9" r="2.6"/><path d="M3 20a6 6 0 0 1 12 0M14 20a5 5 0 0 1 8-3.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    motion: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    track: '<path d="M4 17c0-6 4-4 6-8s6-5 9-2-2 7 1 9-5 4-9 2-7 2-7-1z"/>',
  };
  const icon = (n, c, w) => `<svg viewBox="0 0 24 24" fill="none" stroke="${c || 'currentColor'}" stroke-width="${w || 1.7}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
  const mark = () => `<svg class="mark" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="none" stroke="#fff" stroke-width="2"/><path d="M9 26l9-14h5l-9 14zM17 26l9-14h5l-9 14z" fill="#4f89ff"/><circle cx="20" cy="20" r="13" fill="none" stroke="#4f89ff" stroke-width="1" stroke-dasharray="2 3"/></svg>`;

  // ---------------------------------------------------------------- text helpers
  function taskTitle(T) {
    const p = T.p || {};
    if (T.kind === 'decision') return T.request ? t('tt.decision') : t('ev.' + p.ev) + ' — ' + t('kind.decision');
    if (T.kind === 'ack') return p.intel ? t('ack.intel') : t('ack.' + p.msg);
    if (T.kind === 'config') return t('cond.' + p.cond);
    if (T.kind === 'sync') return t('sync.' + p.label);
    if (T.title === 'validate_set') return t('tt.balance.pressure') + ' — ' + t('v.' + (p.c || 'medium'));
    return t('tt.' + T.kind + '.' + p.theme);
  }
  function fxText(T) {
    if (T.pitStop) return t('fx.pitstop');
    if (T.title === 'validate_set') return t('fx.validate');
    if (T.kind === 'ack') return t('fx.ack');
    if (T.kind === 'sync') return t('fx.sync');
    if (T.kind === 'config') return t('fx.config');
    if (T.p && T.p.step === 'detect') return t('fx.detect');
    if (T.request) return t('fx.approve');
    return T.fx ? t('fx.' + T.fx) : '';
  }
  const roleName = tag => t('role.' + tag);
  const divName = d => t('div.' + d);
  const divShort = d => t('divshort.' + d);
  function logText(l) {
    const p = Object.assign({}, l.p || {});
    if (p.ev) p.ev = t('ev.' + p.ev);
    if (p.div) p.div = divName(p.div);
    if (p.from && DIVS.includes(p.from)) p.from = divName(p.from);
    if (p.to && DIVS.includes(p.to)) p.to = divName(p.to);
    if (p.code) p.code = t('sig.' + p.code);
    if (p.label) p.label = t('sync.' + p.label);
    if (p.c) p.c = t('v.' + p.c);
    if (p.k) p.k = t('req.' + p.k).split('.')[0];
    let k = l.key;
    if (k.startsWith('ev_start_')) return t('ev.' + k.slice(9));
    if (k.startsWith('err_')) return '⚠ ' + t('err.' + k.slice(4));
    if (k.startsWith('intel_')) return t('intel.' + k.slice(6), Object.assign({}, p, { ev: p.ev }));
    if (k.startsWith('choice_')) return t('log.choice', { c: t('opt.' + k.slice(7)) });
    if (k.startsWith('ctl_')) return t('log.ctl', { k: t('ctl.' + k.slice(4)), v: ctlVal(k.slice(4), p.v) });
    return t('log.' + k, p);
  }
  function ctlVal(k, v) { if (v === true) return t('v.on'); if (v === false) return t('v.off'); if (k === 'map') return v; return t('v.' + v); }
  function comText(c, v) { const p = Object.assign({ team: v.cfg.teamName }, c.p); if (p.ev) p.ev = t('ev.' + p.ev); return t('com.' + c.key, p); }

  // ---------------------------------------------------------------- broadcast renderer (isometric brick circuit)
  const TRACK_PTS = [[0.18, 0.84], [0.5, 0.86], [0.8, 0.84], [0.93, 0.76], [0.9, 0.6], [0.76, 0.54], [0.68, 0.43], [0.74, 0.31], [0.88, 0.25], [0.93, 0.13], [0.8, 0.06], [0.6, 0.1], [0.47, 0.21], [0.41, 0.35], [0.28, 0.4], [0.16, 0.32], [0.07, 0.44], [0.08, 0.66]];
  function buildTrack() {
    const n = TRACK_PTS.length, out = [];
    for (let i = 0; i < n; i++) {
      const p0 = TRACK_PTS[(i - 1 + n) % n], p1 = TRACK_PTS[i], p2 = TRACK_PTS[(i + 1) % n], p3 = TRACK_PTS[(i + 2) % n];
      for (let k = 0; k < 40; k++) {
        const s = k / 40, s2 = s * s, s3 = s2 * s;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s2 + (-a + 3 * b - 3 * c + d) * s3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    const len = [0];
    for (let i = 1; i <= out.length; i++) { const a = out[i - 1], b = out[i % out.length]; len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const L = len[len.length - 1];
    // start line: point on main straight nearest x=0.42
    let best = 0, bd = 9; out.forEach((p, i) => { const d = Math.abs(p[0] - 0.42) + Math.abs(p[1] - 0.855) * 3; if (d < bd) { bd = d; best = i; } });
    // curvature for kerbs
    const curv = out.map((p, i) => { const a = out[(i - 3 + out.length) % out.length], b = out[(i + 3) % out.length]; const v1 = [p[0] - a[0], p[1] - a[1]], v2 = [b[0] - p[0], b[1] - p[1]]; const ang = Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]); return Math.abs(ang); });
    return { pts: out, len, L, s0: len[best] / L, curv };
  }
  function trackAt(tr, frac) {
    const target = (((frac + tr.s0) % 1) + 1) % 1 * tr.L;
    let lo = 0, hi = tr.len.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tr.len[m] <= target) lo = m; else hi = m; }
    const a = tr.pts[lo % tr.pts.length], b = tr.pts[(lo + 1) % tr.pts.length];
    const k = (target - tr.len[lo]) / Math.max(1e-9, tr.len[lo + 1] - tr.len[lo]);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], b[0] - a[0])];
  }

  class Broadcast {
    constructor(canvas, opts) {
      this.c = canvas; this.ctx = canvas.getContext('2d'); this.opts = opts || {};
      this.tr = buildTrack(); this.disp = {}; this.view = null; this.drops = []; this.time = 0; this.rm = false;
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
      this.resize();
    }
    destroy() { this.ro.disconnect(); this.dead = true; }
    resize() {
      const r = this.c.getBoundingClientRect(); if (!r.width) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.W = r.width; this.H = r.height; this.c.width = Math.round(r.width * dpr); this.c.height = Math.round(r.height * dpr); this.dpr = dpr;
      // isometric fit: X = x + y, Y = (y - x) / 2
      const corners = [[-0.06, -0.04], [1.06, -0.04], [1.06, 1.06], [-0.06, 1.06]].map(([x, y]) => [x + y, (y - x) / 2]);
      const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const padT = this.opts.padTop || 0.06, padB = this.opts.padBottom || 0.08;
      const sc = Math.min(this.W * 0.96 / (maxX - minX), this.H * (1 - padT - padB) / (maxY - minY + 0.06));
      this.sc = sc; this.ox = (this.W - (maxX - minX) * sc) / 2 - minX * sc + (this.opts.shiftX || 0) * this.W; this.oy = this.H * padT - minY * sc;
      this.depth = sc * 0.035;
      this.buildStatic();
    }
    P(x, y, z) { return [this.ox + (x + y) * this.sc, this.oy + (y - x) / 2 * this.sc - (z || 0) * this.sc]; }
    buildStatic() {
      const off = document.createElement('canvas'); off.width = this.c.width; off.height = this.c.height;
      const g = off.getContext('2d'); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const P = (x, y, z) => this.P(x, y, z), D = this.depth;
      const poly = (pts, fill, stroke) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
      // baseplate with brick sides
      const a = P(-0.05, -0.03), b = P(1.05, -0.03), c = P(1.05, 1.05), d = P(-0.05, 1.05);
      poly([d, c, [c[0], c[1] + D], [d[0], d[1] + D]], '#0a1530');
      poly([c, b, [b[0], b[1] + D], [c[0], c[1] + D]], '#0d1b3c');
      const grd = g.createLinearGradient(a[0], a[1], c[0], c[1]); grd.addColorStop(0, '#13244d'); grd.addColorStop(1, '#0f1d40');
      poly([a, b, c, d], grd, 'rgba(120,160,255,.18)');
      // studs
      g.fillStyle = 'rgba(140,175,255,.07)';
      const step = 0.035, rw = this.sc * 0.0085;
      for (let x = -0.03; x < 1.04; x += step) for (let y = -0.01; y < 1.04; y += step) { const p = P(x, y); g.beginPath(); g.ellipse(p[0], p[1], rw, rw * 0.5, 0, 0, 7); g.fill(); }
      // grandstand outside main straight
      this.box(g, 0.26, 0.9, 0.62, 0.96, 0.05, '#e8eef9', '#c4d0e6', '#244fc0', true);
      // track: shadow, border, asphalt, kerbs
      const pts = this.tr.pts.map(p => P(p[0], p[1]));
      const W = this.sc * 0.036;
      const path = (o) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1] + (o || 0)) : g.moveTo(p[0], p[1] + (o || 0))); g.closePath(); };
      g.lineJoin = 'round'; g.lineCap = 'round';
      path(D * 0.55); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = W + 6; g.stroke();
      path(); g.strokeStyle = '#dfe6f4'; g.lineWidth = W + 5; g.stroke();
      path(); g.strokeStyle = '#283146'; g.lineWidth = W; g.stroke();
      // kerbs at corners
      g.lineWidth = W + 5; g.setLineDash([this.sc * 0.012, this.sc * 0.012]);
      const curv = this.tr.curv;
      for (let i = 0; i < pts.length; i++) {
        if (curv[i] < 0.06) continue;
        const p = pts[i], q = pts[(i + 1) % pts.length];
        g.strokeStyle = (i % 6 < 3) ? '#3366ff' : '#f3f6ff';
        g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
      }
      g.setLineDash([]);
      path(); g.strokeStyle = '#283146'; g.lineWidth = W - 3; g.stroke();
      path(); g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; g.setLineDash([6, 8]); g.stroke(); g.setLineDash([]);
      // pit lane strip inside the main straight
      const pl = [P(0.22, 0.79), P(0.7, 0.79)];
      g.strokeStyle = '#1f2638'; g.lineWidth = W * 0.6; g.beginPath(); g.moveTo(pl[0][0], pl[0][1]); g.lineTo(pl[1][0], pl[1][1]); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(pl[0][0], pl[0][1] + W * 0.3); g.lineTo(pl[1][0], pl[1][1] + W * 0.3); g.stroke(); g.setLineDash([]);
      // pit building (two storeys with glass control room)
      this.box(g, 0.24, 0.66, 0.7, 0.76, 0.07, '#eef3fb', '#c9d4e8', '#2853c9', false, true);
      this.box(g, 0.34, 0.67, 0.62, 0.73, 0.055, '#dfe7f6', '#b9c6df', '#1f46b4', false, false, 0.07, true);
      // start gantry
      const s = trackAt(this.tr, 0);
      const nx = -Math.sin(s[2]) * 0.035, ny = Math.cos(s[2]) * 0.035;
      const g1 = P(s[0] + nx, s[1] + ny), g2 = P(s[0] - nx, s[1] - ny), h = this.sc * 0.06;
      g.strokeStyle = '#f3f6ff'; g.lineWidth = this.sc * 0.006;
      g.beginPath(); g.moveTo(g1[0], g1[1]); g.lineTo(g1[0], g1[1] - h); g.lineTo(g2[0], g2[1] - h); g.lineTo(g2[0], g2[1]); g.stroke();
      g.fillStyle = '#2b5cff'; g.beginPath(); g.moveTo(g1[0], g1[1] - h); g.lineTo(g2[0], g2[1] - h); g.lineTo(g2[0], g2[1] - h * 0.8); g.lineTo(g1[0], g1[1] - h * 0.8); g.closePath(); g.fill();
      // chequered line
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(g1[0], g1[1]); g.lineTo(g2[0], g2[1]); g.stroke(); g.setLineDash([]);
      this.gantry = [g1, g2, h];
      this.stat = off;
    }
    box(g, x0, y0, x1, y1, hgt, south, west, roof, stripes, garages, zBase, glass) {
      const z0 = zBase || 0, z1 = z0 + hgt;
      const P = (x, y, z) => this.P(x, y, z);
      const poly = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = fill; g.fill(); };
      // south face (y1), west face (x0), roof
      poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], south);
      poly([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], west);
      poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], roof);
      if (stripes) { for (let k = 0; k < 6; k++) { const xa = x0 + (x1 - x0) * (k / 6 + 0.02), xb = xa + (x1 - x0) * 0.06; poly([P(xa, y1, z0), P(xb, y1, z0), P(xb + 0.02, y1, z1), P(xa + 0.02, y1, z1)], '#2a56d4'); } }
      if (garages) {
        const n = 6;
        for (let k = 0; k < n; k++) {
          const xa = x0 + (x1 - x0) * (k + 0.12) / n, xb = x0 + (x1 - x0) * (k + 0.88) / n;
          poly([P(xa, y1, z0), P(xb, y1, z0), P(xb, y1, z0 + hgt * 0.62), P(xa, y1, z0 + hgt * 0.62)], '#0d1734');
          poly([P(xa, y1, z0 + hgt * 0.5), P(xb, y1, z0 + hgt * 0.5), P(xb, y1, z0 + hgt * 0.62), P(xa, y1, z0 + hgt * 0.62)], 'rgba(255,230,170,.55)');
          const lp = P((xa + xb) / 2, y1, z0 + hgt * 0.8); g.fillStyle = '#1e3a8a'; g.font = `700 ${Math.max(8, this.sc * 0.016)}px Saira, sans-serif`; g.textAlign = 'center'; g.fillText('0' + (k + 1), lp[0], lp[1]);
        }
        // blue band
        poly([P(x0, y1, z1 - hgt * 0.12), P(x1, y1, z1 - hgt * 0.12), P(x1, y1, z1), P(x0, y1, z1)], '#2853c9');
      }
      if (glass) {
        const n = 7;
        for (let k = 0; k < n; k++) {
          const xa = x0 + (x1 - x0) * (k + 0.1) / n, xb = x0 + (x1 - x0) * (k + 0.9) / n;
          const grd = g.createLinearGradient(0, P(xa, y1, z0)[1], 0, P(xa, y1, z1)[1]); grd.addColorStop(0, '#3e7dff'); grd.addColorStop(1, '#9cc6ff');
          poly([P(xa, y1, z0 + hgt * 0.15), P(xb, y1, z0 + hgt * 0.15), P(xb, y1, z0 + hgt * 0.85), P(xa, y1, z0 + hgt * 0.85)], grd);
        }
        // antennas
        g.strokeStyle = '#d7deec'; g.lineWidth = 1.5;
        [0.2, 0.5, 0.8].forEach(f => { const p = P(x0 + (x1 - x0) * f, (y0 + y1) / 2, z1); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0], p[1] - this.sc * 0.05); g.stroke(); });
      }
    }
    set(view) { this.view = view; }
    frame(dt) {
      if (this.dead || !this.W) return;
      const g = this.ctx, v = this.view; this.time += dt;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height);
      g.drawImage(this.stat, 0, 0);
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (!v) return;
      const wet = v.wet || 0;
      // yellow flag sector / safety car tint
      if (v.flag === 'yellow' || v.flag === 'sc') {
        const blink = this.rm ? 1 : (0.5 + 0.5 * Math.sin(this.time * 6));
        g.strokeStyle = v.flag === 'sc' ? `rgba(255,255,255,${0.25 + 0.35 * blink})` : `rgba(255,204,51,${0.35 + 0.45 * blink})`;
        g.lineWidth = this.sc * 0.02; g.lineCap = 'round';
        g.beginPath();
        for (let f = (v.flag === 'sc' ? 0 : 0.33); f <= (v.flag === 'sc' ? 1 : 0.47); f += 0.004) { const p = trackAt(this.tr, f); const q = this.P(p[0], p[1]); f === 0 || f === 0.33 ? g.moveTo(q[0], q[1]) : g.lineTo(q[0], q[1]); }
        g.stroke();
      }
      // start lights on the gantry
      if (this.gantry && (v.phase === 'grid' || v.phase === 'race')) {
        const [g1, g2, h] = this.gantry;
        for (let i = 0; i < 5; i++) {
          const k = (i + 0.5) / 5, x = g1[0] + (g2[0] - g1[0]) * k, y = g1[1] + (g2[1] - g1[1]) * k - h * 0.9;
          const on = v.phase === 'grid' && v.lights > i; const go = v.phase === 'race' && v.raceT < 3;
          g.fillStyle = go ? '#2bff8a' : on ? '#ff2a3a' : '#10151f';
          g.beginPath(); g.arc(x, y, Math.max(2, this.sc * 0.005), 0, 7); g.fill();
        }
      }
      // bikes
      const teams = (v.teams || []).slice();
      const ease = 1 - Math.pow(0.0015, dt);
      teams.forEach(tm => {
        const D = this.disp[tm.id] || (this.disp[tm.id] = { d: tm.d, pit: 0 });
        if (Math.abs(tm.d - D.d) > 0.5) D.d = tm.d; else D.d += (tm.d - D.d) * ease;
        D.pit += ((tm.pit ? 1 : 0) - D.pit) * Math.min(1, dt * 3);
      });
      const order = teams.slice().sort((a, b) => (a.us ? 1 : 0) - (b.us ? 1 : 0));
      order.forEach(tm => {
        const D = this.disp[tm.id];
        let frac = D.d - Math.floor(D.d); if (D.d < 0) frac = 1 + (D.d % 1);
        const p = trackAt(this.tr, frac);
        let x = p[0], y = p[1];
        if (D.pit > 0.01) { y -= 0.06 * D.pit; if (tm.pit === 'stop') { const slot = { us: 0.36 }[tm.id] || 0.24 + (tm.code.charCodeAt(0) % 6) * 0.075; x = x + (slot - x) * D.pit; } }
        const [sx, sy] = this.P(x, y, 0.004);
        const ang = Math.atan2(Math.cos(p[2]) * 0 + (Math.sin(p[2]) - Math.cos(p[2])) / 2, Math.cos(p[2]) + Math.sin(p[2]));
        const big = tm.us; const r = this.sc * (big ? 0.012 : 0.0085);
        // shadow
        g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(sx + 2, sy + 2, r * 1.6, r * 0.8, ang, 0, 7); g.fill();
        if (big) { g.strokeStyle = 'rgba(79,137,255,.55)'; g.lineWidth = 2; g.beginPath(); g.ellipse(sx, sy, r * 2.6, r * 1.5, 0, 0, 7); g.stroke(); }
        // body: rounded capsule along travel direction
        g.save(); g.translate(sx, sy); g.rotate(ang);
        g.fillStyle = tm.color; g.beginPath(); g.ellipse(0, 0, r * 1.7, r * 0.75, 0, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(r * 0.35, -r * 0.15, r * 0.48, 0, 7); g.fill();
        g.fillStyle = tm.color; g.beginPath(); g.arc(r * 0.35, -r * 0.15, r * 0.3, 0, 7); g.fill();
        g.restore();
        if (big || this.W > 700) {
          g.font = `${big ? 800 : 600} ${big ? Math.max(11, this.sc * 0.022) : Math.max(9, this.sc * 0.016)}px Saira, sans-serif`;
          g.textAlign = 'center';
          const label = tm.code; const ty = sy - r * (big ? 3.4 : 2.6);
          const w = g.measureText(label).width + 10;
          g.fillStyle = big ? '#2f63ff' : 'rgba(6,14,36,.75)'; g.fillRect(sx - w / 2, ty - (big ? 13 : 10), w, big ? 17 : 13);
          g.fillStyle = '#fff'; g.fillText(label, sx, ty);
        }
      });
      // safety car marker ahead of leader
      if (v.flag === 'sc' && teams[0]) { const D = this.disp[teams[0].id]; const p = trackAt(this.tr, (D.d + 0.02) % 1); const [sx, sy] = this.P(p[0], p[1], 0.004); g.fillStyle = '#fff'; g.fillRect(sx - 7, sy - 4, 14, 8); g.fillStyle = '#ffb800'; g.fillRect(sx - 3, sy - 7, 6, 3); }
      // rain
      if (wet > 0.03) {
        g.fillStyle = `rgba(10,24,60,${wet * 0.35})`; g.fillRect(0, 0, this.W, this.H);
        const want = Math.round(wet * (this.rm ? 60 : 260));
        while (this.drops.length < want) this.drops.push({ x: Math.random() * this.W, y: Math.random() * this.H, s: 0.6 + Math.random() * 0.8 });
        this.drops.length = Math.min(this.drops.length, want);
        g.strokeStyle = 'rgba(180,210,255,.45)'; g.lineWidth = 1; g.beginPath();
        this.drops.forEach(d => { if (!this.rm) { d.y += 520 * d.s * dt; d.x -= 120 * d.s * dt; } if (d.y > this.H) { d.y = -10; d.x = Math.random() * this.W * 1.2; } g.moveTo(d.x, d.y); g.lineTo(d.x + 4 * d.s, d.y - 14 * d.s); });
        g.stroke();
      }
    }
  }

  // Demo view so the hub hero shows a living circuit
  function demoView(time) {
    const teams = [{ id: 'us', code: 'BLU', color: '#3d7bff', us: true }].concat([['RFR', '#e5484d'], ['APX', '#f5a524'], ['NDV', '#2fd0a0'], ['SKR', '#ff7ab8'], ['GRD', '#d9b84a'], ['IRC', '#a7b0bd'], ['VLC', '#9b7bff']].map(([c, col]) => ({ id: c, code: c, color: col })));
    teams.forEach((tm, i) => { tm.d = time / 40 + i * 0.045 + Math.sin(time / 7 + i) * 0.01; tm.pit = null; });
    return { teams, wet: 0, phase: 'demo', cfg: {} };
  }

  // ---------------------------------------------------------------- HUD over the broadcast
  function renderHUD(el, v, opts) {
    opts = opts || {};
    const us = (v.teams || []).find(x => x.us);
    const phaseLabel = t('phase.' + v.phase);
    let timeTxt = '';
    if (v.phase === 'prep' || v.phase === 'quali') timeTxt = fmtT(v.phaseLeft);
    else if (v.phase === 'race') timeTxt = fmtT(v.raceT);
    const tower = (v.teams || []).map((tm, i) => `<div class="row${tm.us ? ' us' : ''}"><span>${i + 1}</span><i style="background:${esc(tm.color)}"></i><span>${esc(tm.code)}${tm.pit ? ' <small>PIT</small>' : ''}</span><span class="g">${i === 0 ? (v.phase === 'race' ? t('lbl.lap') + ' ' + v.lap : '') : '+' + tm.gap.toFixed(1)}</span></div>`).join('');
    const wIcon = v.raining ? 'rain' : v.weather === 'cloudy' ? 'cloud' : 'sun';
    const banners = [];
    (v.banners || []).forEach(b => { banners.push(`<span class="b${b === 'yellow' ? ' flag' : b === 'safety_car' ? ' sc' : ''}">${esc(t('ev.' + b))}</span>`); });
    if (v.finalLap && v.phase === 'race') banners.unshift(`<span class="b final">${esc(t('com.final_lap').split('!')[0])}!</span>`);
    if (v.paused) banners.unshift(`<span class="b">${esc(t('lbl.paused'))}</span>`);
    const com = (v.comm || []).slice(-1)[0];
    const T = v.team || {};
    const ind = (k, val) => `<div class="box"><small>${esc(t(k))}</small><b>${val == null ? '—' : val + '%'}</b></div>`;
    const lights = v.phase === 'grid' ? `<div class="lights">${[0, 1, 2, 3, 4].map(i => `<i class="${v.lights > i ? 'on' : ''}"></i>`).join('')}</div>` : (v.phase === 'race' && v.raceT < 2.5 ? `<div class="lights go">${'<i></i>'.repeat(5)}</div>` : '');
    el.innerHTML = `
      <div class="tl"><div class="box phase"><small>${esc(t('app.tag'))}</small><b>${esc(phaseLabel)}</b></div>
        ${v.phase === 'race' || v.phase === 'finished' ? `<div class="box"><small>${esc(t('lbl.lap'))}</small><b>${Math.min(v.lap, v.laps)}/${v.laps}</b></div>` : ''}
        ${timeTxt ? `<div class="box time"><small>${esc(t('lbl.time'))}${v.phase !== 'race' ? ' ' + esc(t('lbl.left')) : ''}</small><b>${timeTxt}</b></div>` : ''}
        ${us && v.phase === 'race' ? `<div class="box"><small>${esc(t('lbl.pos'))}</small><b>P${v.pos}</b></div>` : ''}</div>
      ${v.phase === 'race' || v.phase === 'grid' || v.phase === 'finished' ? `<div class="tower">${tower}</div>` : ''}
      <div class="tr">${opts.code ? `<div class="box"><small>${esc(t('lbl.code'))}</small><b>${esc(opts.code)}</b></div>` : ''}<div class="box weather">${icon(wIcon)}<b style="font-size:15px">${esc(v.raining ? t('lbl.raining') : t('lbl.dry'))}</b></div>${opts.extraTR || ''}</div>
      <div class="banner">${banners.join('<br>')}</div>
      ${lights}
      ${opts.noInd ? '' : `<div class="teamind">${ind('lbl.teamsync', T.sync)}${ind('lbl.handover', T.handover)}${ind('lbl.taskrate', T.tasks)}</div>`}
      <div class="ticker"><b>LIVE</b><span>${com ? esc(comText(com, v)) : esc(t('stage.' + (v.phase === 'grid' ? 'grid' : v.phase === 'quali' ? 'quali' : 'prep')))}</span></div>`;
  }

  // ---------------------------------------------------------------- console (per-division player screen)
  function seg(key, values, cur, labelFn, disabled) {
    return `<div class="seg" data-seg="${key}">${values.map(v => `<button data-ctl="${key}" data-val="${esc(JSON.stringify(v))}" class="${v === cur ? 'on' : ''}" ${disabled ? 'disabled' : ''}>${esc(labelFn ? labelFn(v) : t('v.' + v))}</button>`).join('')}</div>`;
  }
  const barCls = (v, lo, hi, invert) => { const bad = invert ? v > hi : v < lo, warn = invert ? v > lo : v < hi; return bad ? 'bad' : warn ? 'warn' : 'good'; };
  function stat(label, val, unit, barPct, cls, wide) { return `<div class="stat${wide ? ' wide' : ''}"><small>${esc(label)}</small><b>${val}${unit ? `<em>${esc(unit)}</em>` : ''}</b>${barPct != null ? `<div class="bar ${cls || ''}"><i style="width:${clamp(barPct, 0, 100)}%"></i></div>` : ''}</div>`; }
  const gapTxt = g => g == null ? '—' : (g > 0 ? '+' : '') + Number(g).toFixed(1);

  function gaugeSVG(val, min, max, red, label, unit) {
    const k = clamp((val - min) / (max - min), 0, 1), a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, a = a0 + (a1 - a0) * k;
    const arc = (from, to, r) => { const x0 = 100 + r * Math.cos(from), y0 = 100 + r * Math.sin(from), x1 = 100 + r * Math.cos(to), y1 = 100 + r * Math.sin(to); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    const rk = red != null ? a0 + (a1 - a0) * clamp((red - min) / (max - min), 0, 1) : null;
    const hot = red != null && val >= red;
    return `<svg class="gauge" viewBox="0 0 200 150"><path d="${arc(a0, a1, 80)}" stroke="rgba(120,150,230,.18)" stroke-width="12" fill="none" stroke-linecap="round"/>${rk ? `<path d="${arc(rk, a1, 80)}" stroke="rgba(255,90,106,.5)" stroke-width="12" fill="none"/>` : ''}<path d="${arc(a0, Math.max(a0 + 0.01, a), 80)}" stroke="${hot ? '#ff5a6a' : '#4f89ff'}" stroke-width="12" fill="none" stroke-linecap="round"/><line x1="100" y1="100" x2="${(100 + 64 * Math.cos(a)).toFixed(1)}" y2="${(100 + 64 * Math.sin(a)).toFixed(1)}" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="100" r="6" fill="#fff"/><text x="100" y="138" text-anchor="middle" fill="#fff" font-size="28" font-weight="800" font-style="italic" font-family="Saira,sans-serif">${Math.round(val)}${unit || ''}</text><text x="100" y="62" text-anchor="middle" fill="#a3b3d8" font-size="12" font-family="Saira,sans-serif">${esc(label)}</text></svg>`;
  }

  // division panel builders: key numbers + controls first, everything else folded under "Detail"
  const more = (ctx, html) => `<details class="more" data-more ${ctx.moreOpen ? 'open' : ''}><summary>${esc(t('lbl.more'))}</summary><div class="cgrid">${html}</div></details>`;
  const PANELS = {
    rc(v, ctx) {
      const D = v.D.rc || {}, C = v.controls, mine = k => ctx.owns(k);
      const prep = v.phase === 'prep' ? `<div class="stat wide"><small>${esc(t('lbl.ready'))}</small><div class="readyrow">${DIVS.map(d => `<div class="${v.divReady[d] ? 'ok' : ''}">${esc(divShort(d))}</div>`).join('')}</div>
        ${v.locked ? `<span class="pill good">${esc(t('lbl.locked'))}</span>` : `<button class="btn pri" style="width:100%" data-act="lock" ${mine('pace') && DIVS.filter(d => d !== 'rc').every(d => v.divReady[d]) ? '' : 'disabled'}>${esc(t('btn.lock'))}</button>`}</div>` : '';
      const stale = v.phase === 'race' && (D.fresh == null || D.fresh >= 40);
      const gaps = stale ? '?' : gapTxt(D.gapAhead) + ' / ' + gapTxt(D.gapBehind != null ? -D.gapBehind : null);
      return `<div class="cgrid">${prep}
        ${stat(t('lbl.pos'), 'P' + v.pos, '/ ' + (v.nTeams || (v.teams || []).length))}${stat(t('lbl.readiness'), (D.readiness || 0) + '%', '', D.readiness, barCls(D.readiness, 35, 60))}
        ${stat(t('lbl.gaps'), gaps, 's', null, null, true)}</div>
        ${stale ? `<p class="hint">${esc(t('lbl.stale'))}</p>` : ''}
        ${ctlBlock('pace', ctx, seg('pace', ['conserve', 'normal', 'push'], C.pace, null, !mine('pace')))}
        ${ctlBlock('stance', ctx, seg('stance', ['defend', 'balanced', 'attack'], C.stance, null, !mine('stance')))}
        ${ctlBlock('box', ctx, `<button class="btn big boxbtn${C.box ? ' on' : ''}" data-ctl="box" data-val="${C.box ? 'false' : 'true'}" ${!mine('box') || v.phase !== 'race' || v.inPit ? 'disabled' : ''}>${esc(v.inPit ? t('lbl.inpit') : C.box ? t('v.cancel') : t('v.box'))}</button>`)}
        ${more(ctx, `${stat(t('lbl.lapsleft'), D.lapsLeft != null ? Number(D.lapsLeft).toFixed(1) : '—', '')}${stat(t('lbl.set'), t('v.' + (D.setCompound || 'medium')), D.setReady ? '✓' : '')}${stat(t('lbl.tyrelife'), D.tyre != null ? D.tyre : '—', t('lbl.laps'))}${stat(t('lbl.fuellaps'), D.fuelLaps != null ? D.fuelLaps : '—', t('lbl.laps'))}`)}`;
    },
    rider(v, ctx) {
      const D = v.D.rider || {};
      return `<div class="cgrid">${stat(t('lbl.grip'), (D.grip || 0) + '%', '', D.grip, barCls(D.grip, 80, 92))}${stat(t('lbl.form'), (D.form || 0) + '%', '', D.form, barCls(D.form, 40, 60))}
        ${stat(t('lbl.tyres'), t('fe.' + (D.tyreFeel || 'good')), '')}${stat(t('lbl.brakes'), t('fe.' + (D.brakesFeel || 'good')), '')}</div>
        <p class="hint">${esc(t('rider.hint'))}</p>
        ${more(ctx, `<div class="stat wide">${gaugeSVG(D.speed || 0, 0, 220, null, t('lbl.speed'), '')}</div>${stat(t('lbl.ahead'), gapTxt(D.ahead), 's')}${stat(t('lbl.behind'), gapTxt(D.behind), 's')}`)}`;
    },
    eng(v, ctx) {
      const D = v.D.eng || {}, C = v.controls, mine = k => ctx.owns(k);
      const hot = (D.temp || 0) >= 116;
      return `<div class="cgrid">${stat(t('lbl.temp'), (D.temp || 0) + '°', '', clamp(((D.temp || 70) - 70) / 65 * 100, 0, 100), hot ? 'bad' : (D.temp || 0) > 108 ? 'warn' : 'good')}${stat(t('lbl.fuel'), Math.round(D.fuel || 0) + '%', '', D.fuel, barCls(D.fuel, 15, 30))}
        ${D.limp ? `<div class="stat wide"><span class="pill bad">${esc(t('err.limp'))}</span></div>` : ''}</div>
        ${ctlBlock('map', ctx, seg('map', [1, 2, 3, 4, 5], C.map, x => String(x), !mine('map')))}
        ${ctlBlock('mix', ctx, seg('mix', ['lean', 'std', 'rich'], C.mix, null, !mine('mix')))}
        ${ctlBlock('susp', ctx, seg('susp', ['soft', 'std', 'firm'], C.susp, null, !mine('susp')))}
        ${ctlBlock('cooling', ctx, seg('cooling', [false, true], C.cooling, x => x ? t('v.on') : t('v.off'), !mine('cooling')))}
        ${ctlBlock('boost', ctx, `<button class="btn" style="width:100%" data-ctl="boost" data-val="true" ${!mine('boost') || D.boostCharge < 0.99 || v.phase !== 'race' ? 'disabled' : ''}>${D.boostOn ? '⚡ ON' : D.boostCharge >= 0.99 ? esc(t('v.fire')) : esc(t('v.charging')) + ' ' + Math.round((D.boostCharge || 0) * 100) + '%'}</button>`)}
        ${more(ctx, `${stat(t('lbl.rel'), (D.reliability || 0) + '%', '', D.reliability, barCls(D.reliability, 40, 70))}${stat(t('lbl.elec'), (D.electrical || 0) + '%', '', D.electrical, barCls(D.electrical, 50, 80))}${stat(t('lbl.brakes'), (D.brakes || 0) + '%', '', D.brakes, barCls(D.brakes, 55, 80))}${stat(t('lbl.perlap'), D.fuelPerLap || 0, '%')}`)}`;
    },
    pit(v, ctx) {
      const D = v.D.pit || {}, C = v.controls, mine = k => ctx.owns(k), st = D.set || {};
      const setState = st.progress >= 1 ? (st.validated ? '✓' : '…') : Math.round((st.progress || 0) * 100) + '%';
      return `<div class="cgrid">${stat(t('lbl.readiness'), (D.readiness || 0) + '%', '', D.readiness, barCls(D.readiness, 35, 60))}
        ${stat(t('lbl.set'), t('v.' + (st.compound || 'medium')), setState, (st.progress || 0) * 100, st.progress >= 1 && st.validated ? 'good' : 'warn')}
        ${D.inPit || D.box || D.equipmentOk === false ? `<div class="stat wide">${D.inPit ? `<span class="pill warn">${esc(t('lbl.inpit'))}</span> ` : D.box ? `<span class="pill warn">${esc(t('lbl.boxcalled'))}</span> ` : ''}${D.equipmentOk === false ? `<span class="pill bad">${esc(t('lbl.equip'))}: ${esc(t('lbl.fault'))}</span>` : ''}</div>` : ''}</div>
        ${ctlBlock('prep', ctx, seg('prep', ['soft', 'medium', 'wet'], C.prep, null, !mine('prep')))}
        ${more(ctx, `${stat(t('lbl.stops'), (D.stops || []).map(s => s.stationary + 's').join(' · ') || '—', '')}${D.tyre ? stat(t('lbl.tyres'), D.tyre.r + '%', '', D.tyre.r, barCls(D.tyre.r, 25, 45)) : stat(t('lbl.tyres'), '—', '')}`)}`;
    },
    data(v, ctx) {
      const D = v.D.data || {};
      const f = (D.forecast || [])[0];
      const rows = (D.rivals || []).map((r, i) => `<tr class="${r.code === 'BLU' ? 'us' : ''}"><td>${i + 1}</td><td>${esc(r.code)}</td><td>${esc(t('v.' + r.comp))}</td><td style="text-align:right">${r.tire}%</td><td>${r.pitted ? '✓' : ''}</td></tr>`).join('');
      return `<div class="cgrid"><div class="stat wide"><small>${esc(t('lbl.forecast'))}: ${esc(f ? t('lbl.rainin', { s: Math.max(0, f.in) }) : (D.wet > 0.25 ? t('lbl.raining') : t('lbl.none')))}</small><canvas class="radar" data-radar="1"></canvas></div>
        ${stat(t('lbl.tyres'), (D.tireR || 0) + '%', D.tyreLaps + ' ' + t('lbl.laps'), D.tireR, barCls(D.tireR, 25, 45))}${stat(t('lbl.fuellaps'), D.fuelLaps, '/ ' + D.lapsLeft)}
        ${(D.warnings || []).length ? `<div class="stat wide"><small>${esc(t('lbl.warnings'))}</small>${D.warnings.map(w => `<span class="pill warn">${esc(t('ev.' + w))}</span>`).join(' ')}</div>` : ''}</div>
        ${more(ctx, `${stat(t('lbl.grip'), (D.grip || 0) + '%', D.trackTemp + '°C')}${stat(t('lbl.gaps'), gapTxt(D.gapAhead) + ' / ' + gapTxt(D.gapBehind != null ? -D.gapBehind : null), 's')}<div class="stat wide"><small>${esc(t('lbl.rivals'))}</small><table class="rtable">${rows}</table></div>`)}`;
    },
  };
  function ctlBlock(key, ctx, inner) {
    const auto = ctx.solo && ctx.view.auto && key in ctx.view.auto && key !== 'boost';
    return `<div class="ctl" data-ctlblock="${key}"><div class="lab"><b>${esc(t('ctl.' + key))}</b>${auto ? `<button class="autobtn${ctx.view.auto[key] ? ' on' : ''}" data-auto="${key}" title="AI">${esc(t('lbl.auto'))}${ctx.view.auto[key] ? ' ✓' : ''}</button>` : ''}</div>${inner}<small class="trd">${esc(t('tr.' + key))}</small></div>`;
  }
  function drawRadar(cv, v, time) {
    const D = v.D.data; if (!cv || !D) return;
    const r = cv.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r.width, H = r.height, cx = W * 0.5, cy = H * 0.55, R = Math.min(W, H) * 0.48;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(111,227,200,.18)'; g.lineWidth = 1;
    [0.33, 0.66, 1].forEach(k => { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); });
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    const f = (D.forecast || [])[0];
    if (f || D.wet > 0.05) {
      const dist = f ? clamp(f.in / 120, 0, 1) : 0;
      const bx = cx + R * dist * 0.9, by = cy - R * dist * 0.35;
      const grd = g.createRadialGradient(bx, by, 2, bx, by, R * 0.45); grd.addColorStop(0, 'rgba(80,160,255,.85)'); grd.addColorStop(0.5, 'rgba(60,220,140,.45)'); grd.addColorStop(1, 'rgba(60,220,140,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(bx, by, R * 0.45, 0, 7); g.fill();
    }
    const a = (time * 1.6) % (Math.PI * 2);
    const sw = g.createLinearGradient(cx, cy, cx + R * Math.cos(a), cy + R * Math.sin(a)); sw.addColorStop(0, 'rgba(111,227,200,.5)'); sw.addColorStop(1, 'rgba(111,227,200,0)');
    g.strokeStyle = sw; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a)); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 3, 0, 7); g.fill();
    g.fillStyle = 'rgba(163,179,216,.9)'; g.font = '11px Saira,sans-serif'; g.fillText('SENTUL', cx + 6, cy - 6);
  }

  class Console {
    constructor(el, ctx) {
      this.el = el; this.ctx = ctx; this.tab = null; this.cache = '';
      el.classList.add('console');
      el.innerHTML = `<div class="tabs" role="tablist"></div><div class="cpanel"></div>`;
      this.tabsEl = el.firstChild; this.panel = el.lastChild;
      el.addEventListener('click', e => this.onClick(e));
      this.moreOpen = {};
      el.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details[data-more]')) this.moreOpen[this.tab] = e.target.open; }, true);
    }
    owns(key) { const v = this.view; if (!v || !v.me) return false; const owner = root.RAO_CONTROL_OWNER[key]; return v.me.roles.includes(owner); }
    onClick(e) {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.tab) { this.tab = b.dataset.tab; this.cache = ''; this.update(this.view, true); return; }
      if (b.dataset.ctl) { this.ctx.send({ type: 'control', key: b.dataset.ctl, value: JSON.parse(b.dataset.val) }); this.ctx.sound && this.ctx.sound.click(); return; }
      if (b.dataset.auto) { this.ctx.send({ type: 'auto', key: b.dataset.auto, on: !this.view.auto[b.dataset.auto] }); return; }
      if (b.dataset.act === 'lock') { this.ctx.send({ type: 'lock' }); return; }
      if (b.dataset.act === 'ready') { this.ctx.send({ type: 'ready', div: b.dataset.div }); return; }
    }
    focusControl(key) {
      const div = root.RAO_CONTROL_OWNER[key].split('.')[0];
      this.tab = div; this.cache = ''; this.update(this.view, true);
      const blk = this.panel.querySelector(`[data-ctlblock="${key}"]`);
      if (blk) { blk.classList.remove('hl'); void blk.offsetWidth; blk.classList.add('hl'); blk.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
    update(v, force) {
      this.view = v; if (!v || !v.me) return;
      const divs = v.me.divs.length ? v.me.divs : DIVS;
      if (!this.tab || !divs.includes(this.tab)) this.tab = divs[0];
      const counts = {}; (v.tasks || []).forEach(T => { counts[T.div] = (counts[T.div] || 0) + 1; });
      const tabsHtml = divs.map(d => `<button role="tab" data-tab="${d}" class="${d === this.tab ? 'on' : ''}">${icon(d, DIVC[d])}<span>${esc(divShort(d))}</span>${counts[d] ? `<span class="n">${counts[d]}</span>` : ''}</button>`).join('');
      if (tabsHtml !== this.tabsCache) { this.tabsEl.innerHTML = tabsHtml; this.tabsCache = tabsHtml; }
      const prepBtn = v.phase === 'prep' && this.tab !== 'rc' && !v.divReady[this.tab] ? `<button class="btn pri" style="width:100%;margin-bottom:10px" data-act="ready" data-div="${this.tab}">${esc(t('btn.ready'))}</button>` : '';
      const html = `<div class="phd"><b>${esc(divName(this.tab))}</b><span>${esc(t('divs.' + this.tab))}</span></div>${prepBtn}` + PANELS[this.tab](v, { owns: k => this.owns(k), solo: this.ctx.solo, view: v, moreOpen: !!this.moreOpen[this.tab] });
      if (html !== this.cache || force) {
        // don't rebuild under a pressed pointer (keeps clicks reliable)
        if (this.pressing && !force) return;
        this.panel.innerHTML = html; this.cache = html;
      }
    }
    frame(time) { if (this.tab === 'data' && this.view) drawRadar(this.panel.querySelector('[data-radar]'), this.view, time); }
  }

  // ---------------------------------------------------------------- task list
  class TaskList {
    constructor(el, ctx) { this.el = el; this.ctx = ctx; this.items = {}; el.addEventListener('click', e => { const b = e.target.closest('[data-task]'); if (!b) return; const T = this.tasks.find(x => x.id === b.dataset.task); if (!T) return; if (T.kind === 'config') { const key = condControl(T.p.cond); ctx.focusControl && ctx.focusControl(key); } else ctx.openTask(T); }); this.tasks = []; }
    update(v) {
      const now = this.ctx.now();
      const tasks = (v.tasks || []).slice().sort((a, b) => (b.pitStop - a.pitStop) || (b.kind === 'sync') - (a.kind === 'sync') || (a.deadline - b.deadline));
      this.tasks = tasks;
      const ids = new Set(tasks.map(x => x.id));
      Object.keys(this.items).forEach(id => { if (!ids.has(id)) { this.items[id].remove(); delete this.items[id]; } });
      if (!tasks.length) { if (!this.el.querySelector('.empty')) this.el.innerHTML = `<div class="empty">${esc(t('lbl.notasks'))}</div>`; return; }
      const em = this.el.querySelector('.empty'); if (em) em.remove();
      tasks.forEach((T, i) => {
        let el = this.items[T.id];
        if (!el) {
          el = document.createElement('button'); el.className = 'task' + (T.ev ? ' ev' : '') + (T.kind === 'config' ? ' cfg' : ''); el.dataset.task = T.id;
          el.innerHTML = `<span class="ico">${icon(T.div, DIVC[T.div])}</span><span><b>${esc(taskTitle(T))}</b><small>${esc(roleName(T.tag))}${T.kind === 'config' ? ' · <span class="go">' + esc(t('lbl.goto')) + '</span>' : ''}</small></span><span class="tm num"></span><i class="life"></i>`;
          this.items[T.id] = el;
          this.ctx.sound && this.ctx.sound.blip(T.ev || T.pitStop);
        }
        if (this.el.children[i] !== el) this.el.insertBefore(el, this.el.children[i] || null);
        const left = T.deadline - now, span = Math.max(1, T.deadline - T.created);
        el.querySelector('.tm').textContent = Math.max(0, Math.ceil(left));
        el.querySelector('.life').style.width = clamp(100 * left / span, 0, 100) + '%';
        el.classList.toggle('urgent', left < 5);
      });
    }
  }
  function condControl(c) { return { rain_setup: 'susp', boxed: 'box', cool_pace: 'pace', lean: 'mix', defend: 'stance', yellow: 'pace' }[c] || 'pace'; }

  // ---------------------------------------------------------------- mini-games
  const GAMES = {};
  function rand(a, b) { return a + Math.random() * (b - a); }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  GAMES.timing = (A, T, done) => {
    const p = T.p, hits = p.hits || 1, res = [];
    A.innerHTML = `<div class="tbar"><div class="zone"></div><div class="needle"></div></div><button class="btn pri big tapzone">TAP</button><div class="hits">${'<i></i>'.repeat(hits)}</div>`;
    const zone = A.querySelector('.zone'), needle = A.querySelector('.needle'), dots = A.querySelectorAll('.hits i');
    let center, zw = clamp(p.zone || 0.15, 0.06, 0.4), x = 0, dir = 1, last = performance.now(), raf, speed = (p.speed || 1) * 1.15;
    const place = () => { center = rand(0.2 + zw / 2, 0.8 - zw / 2); zone.style.left = (center - zw / 2) * 100 + '%'; zone.style.width = zw * 100 + '%'; };
    place();
    const loop = now => { const dt = (now - last) / 1000; last = now; x += dir * speed * dt; if (x > 1) { x = 1; dir = -1; } if (x < 0) { x = 0; dir = 1; } needle.style.left = x * 100 + '%'; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const tap = () => {
      const d = Math.abs(x - center), half = zw / 2;
      const q = d <= half ? 0.62 + 0.38 * (1 - d / half) : Math.max(0, 0.45 - (d - half) * 3);
      dots[res.length].className = q >= 0.6 ? 'ok' : 'no'; res.push(q);
      if (res.length >= hits) { cancelAnimationFrame(raf); done(res.reduce((a, b) => a + b, 0) / res.length); } else { place(); speed *= 1.08; }
    };
    A.querySelector('.tapzone').addEventListener('pointerdown', e => { e.preventDefault(); tap(); });
    const key = e => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); tap(); } };
    window.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); };
  };
  GAMES.hold = (A, T, done) => {
    const target = T.p.target || 0.8, band = T.p.band || 0.1;
    A.innerHTML = `<div style="display:flex;gap:18px;align-items:center;justify-content:center"><div class="hold"><div class="band" style="bottom:${(target - band / 2) * 100}%;height:${band * 100}%"></div><div class="fill" style="height:0"></div></div><button class="btn pri big" style="min-height:120px;min-width:150px">HOLD</button></div>`;
    const fill = A.querySelector('.fill'), btn = A.querySelector('button');
    let v = 0, holding = false, last, raf, ended = false;
    const loop = now => { const dt = (now - last) / 1000; last = now; if (holding) { v += (0.38 + v * 0.45) * dt; if (v >= 1) { v = 1; release(); } } fill.style.height = v * 100 + '%'; raf = requestAnimationFrame(loop); };
    const press = e => { e.preventDefault(); if (ended) return; holding = true; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
    const release = () => { if (!holding || ended) return; holding = false; ended = true; cancelAnimationFrame(raf); const d = Math.abs(v - target); done(d <= band / 2 ? 0.65 + 0.35 * (1 - d / (band / 2)) : Math.max(0.05, 0.5 - (d - band / 2) * 2.5)); };
    btn.addEventListener('pointerdown', press); window.addEventListener('pointerup', release); btn.addEventListener('pointercancel', release);
    const kd = e => { if (e.code === 'Space' && !holding) press(e); }, ku = e => { if (e.code === 'Space') release(); };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointerup', release); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  };
  GAMES.balance = (A, T, done) => {
    const dur = T.p.duration || 3.5, band = clamp(T.p.band || 0.2, 0.08, 0.4), drift = T.p.drift || 0.5;
    A.innerHTML = `<div class="balance"><div class="band"></div><div class="mk"></div></div><div class="prog"><i style="width:0"></i></div><p class="dim" style="font-size:12.5px;margin:8px 0 0">${esc(t('mg.balance'))}</p>`;
    const area = A.querySelector('.balance'), bandEl = A.querySelector('.band'), mk = A.querySelector('.mk'), prog = A.querySelector('.prog i');
    let c = 0.5, vel = 0, x = 0.5, inside = 0, el = 0, last = performance.now(), raf, started = false, ph = Math.random() * 10;
    const setX = cx => { const r = area.getBoundingClientRect(); x = clamp((cx - r.left) / r.width, 0, 1); started = true; };
    area.addEventListener('pointerdown', e => { area.setPointerCapture(e.pointerId); setX(e.clientX); });
    area.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'mouse') setX(e.clientX); });
    const key = e => { if (e.code === 'ArrowLeft') { x = clamp(x - 0.04, 0, 1); started = true; } if (e.code === 'ArrowRight') { x = clamp(x + 0.04, 0, 1); started = true; } };
    window.addEventListener('keydown', key);
    const loop = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; ph += dt;
      if (started) {
        el += dt;
        c += (Math.sin(ph * (0.9 + drift)) * 0.5 + Math.sin(ph * 2.3 + 1) * 0.3) * drift * dt * 0.9;
        c = clamp(c, band / 2 + 0.02, 1 - band / 2 - 0.02);
        const inn = Math.abs(x - c) <= band / 2; if (inn) inside += dt;
        mk.classList.toggle('in', inn);
        prog.style.width = clamp(el / dur, 0, 1) * 100 + '%';
        if (el >= dur) { cancelAnimationFrame(raf); done(clamp(inside / dur, 0, 1)); return; }
      }
      bandEl.style.left = (c - band / 2) * 100 + '%'; bandEl.style.width = band * 100 + '%'; mk.style.left = x * 100 + '%';
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); };
  };
  GAMES.spot = (A, T, done) => {
    const n = clamp(T.p.channels || 3, 2, 4);
    A.innerHTML = `<div class="spot"><canvas></canvas></div><p class="dim" style="font-size:12.5px;margin:8px 0 0">${esc(t('mg.spot'))}</p>`;
    const cv = A.querySelector('canvas'), g = cv.getContext('2d');
    const target = Math.floor(Math.random() * n), appearAt = rand(1.2, 3.2), kind = ['spike', 'flat', 'fast'][Math.floor(Math.random() * 3)];
    let t0 = performance.now(), raf, penalty = 0, ended = false;
    const labels = ['CH-A', 'CH-B', 'CH-C', 'CH-D'];
    const draw = now => {
      const el = (now - t0) / 1000;
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); const W = r.width, H = r.height, h = H / n;
      g.clearRect(0, 0, W, H);
      for (let c = 0; c < n; c++) {
        const y0 = h * c + h / 2;
        g.strokeStyle = 'rgba(132,166,255,.12)'; g.beginPath(); g.moveTo(0, h * (c + 1)); g.lineTo(W, h * (c + 1)); g.stroke();
        g.fillStyle = 'rgba(163,179,216,.8)'; g.font = '11px Saira,sans-serif'; g.fillText(labels[c], 6, h * c + 14);
        g.strokeStyle = c === target && el > appearAt ? '#6fe3c8' : '#4f89ff'; g.lineWidth = 2; g.beginPath();
        for (let px = 0; px <= W; px += 3) {
          const tt = el * 2 + px / 60 + c * 3;
          let y = Math.sin(tt * 2.1) * 0.22 + Math.sin(tt * 5.3 + c) * 0.08;
          const age = el - appearAt - (W - px) / 200;
          if (c === target && age > 0 && age < 2.6) { if (kind === 'spike') y += (Math.sin(tt * 20) > 0.7 ? 0.7 : 0); else if (kind === 'flat') y = 0.02 * Math.sin(tt * 40); else y = Math.sin(tt * 11) * 0.38; }
          const yy = y0 - y * h * 0.8; px ? g.lineTo(px, yy) : g.moveTo(px, yy);
        }
        g.stroke();
      }
      if (el > appearAt + 4.5 && !ended) { ended = true; done(0.15); return; }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    cv.addEventListener('pointerdown', e => {
      if (ended) return;
      const r = cv.getBoundingClientRect(); const c = Math.floor((e.clientY - r.top) / (r.height / n));
      const el = (performance.now() - t0) / 1000;
      if (c === target && el > appearAt + 0.15) { ended = true; cancelAnimationFrame(raf); done(clamp(1 - (el - appearAt - 0.3) / 3 - penalty, 0.3, 1)); }
      else { penalty += 0.25; A.classList.remove('shake'); void A.offsetWidth; A.firstChild.querySelector('canvas').style.outline = '2px solid #ff5a6a'; setTimeout(() => { cv.style.outline = ''; }, 250); }
    });
    return () => cancelAnimationFrame(raf);
  };
  GAMES.sequence = (A, T, done) => {
    const steps = T.p.steps || []; let i = 0, err = 0; const t0 = performance.now();
    const order = shuffle(steps.map((s, k) => k));
    A.innerHTML = `<div class="nextstep"></div><div class="seqgrid">${order.map(k => `<button data-k="${k}">${esc(t('step.' + steps[k]))}</button>`).join('')}</div>`;
    const nx = A.querySelector('.nextstep');
    const show = () => { nx.textContent = (i < steps.length ? '→ ' + t('step.' + steps[i]) : ''); };
    show();
    A.querySelector('.seqgrid').addEventListener('pointerdown', e => {
      const b = e.target.closest('button'); if (!b || b.classList.contains('done')) return;
      const k = +b.dataset.k;
      if (steps[k] === steps[i]) { b.classList.add('done'); i++; show(); if (i >= steps.length) { const el = (performance.now() - t0) / 1000; done(clamp(1 - Math.max(0, el - steps.length * 0.55) / (steps.length * 1.3) - err * 0.12, 0.1, 1)); } }
      else { err++; b.classList.remove('bad'); void b.offsetWidth; b.classList.add('bad'); }
    });
    return () => {};
  };
  GAMES.grid = (A, T, done) => {
    const n = T.p.size || 3, N = n * n, odd = Math.floor(Math.random() * N), t0 = performance.now(); let err = 0;
    const oddDur = Math.random() < 0.5 ? (n === 3 ? 0.68 : 0.76) : (n === 3 ? 1.45 : 1.32);
    A.innerHTML = `<div class="nodegrid" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${Array.from({ length: N }, (_, k) => `<button data-k="${k}" class="${k === odd ? 'odd' : ''}" style="${k === odd ? `--odd:${oddDur}s` : ''}" aria-label="node ${k + 1}"></button>`).join('')}</div>`;
    A.querySelector('.nodegrid').addEventListener('pointerdown', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (+b.dataset.k === odd) { const el = (performance.now() - t0) / 1000; done(clamp(1 - Math.max(0, el - 1.5) / 7 - err * 0.22, 0.15, 1)); }
      else { err++; b.style.borderColor = '#ff5a6a'; }
    });
    return () => {};
  };
  GAMES.drag = (A, T, done) => {
    const items = T.p.items || []; const slots = shuffle(items.slice()); let placed = 0, err = 0, sel = null; const t0 = performance.now();
    A.innerHTML = `<div class="dragwrap"><div class="ditems">${items.map(it => `<button class="ditem" data-it="${it}">${esc(t('item.' + it))}</button>`).join('')}</div><div class="dslots">${slots.map(s => `<div class="dslot" data-slot="${s}">${esc(t('item.' + s))}</div>`).join('')}</div></div>`;
    const finish = () => { const el = (performance.now() - t0) / 1000; done(clamp(1 - Math.max(0, el - items.length * 1.1) / (items.length * 2) - err * 0.12, 0.15, 1)); };
    const drop = (it, slotEl, btn) => {
      if (!slotEl || slotEl.classList.contains('full')) return false;
      if (slotEl.dataset.slot === it) { slotEl.classList.add('full'); slotEl.textContent = '✓ ' + t('item.' + it); btn.classList.add('used'); placed++; if (placed >= items.length) finish(); return true; }
      err++; slotEl.style.borderColor = '#ff5a6a'; setTimeout(() => { slotEl.style.borderColor = ''; }, 300); return false;
    };
    let ghost = null, dragBtn = null, moved = false, sx = 0, sy = 0;
    A.querySelectorAll('.ditem').forEach(btn => {
      btn.addEventListener('pointerdown', e => { e.preventDefault(); dragBtn = btn; moved = false; sx = e.clientX; sy = e.clientY; btn.setPointerCapture(e.pointerId); });
      btn.addEventListener('pointermove', e => {
        if (dragBtn !== btn) return;
        if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) { moved = true; ghost = btn.cloneNode(true); ghost.classList.add('ghost'); ghost.style.width = btn.offsetWidth + 'px'; document.body.appendChild(ghost); }
        if (ghost) { ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; A.querySelectorAll('.dslot').forEach(s => s.classList.remove('hot')); const over = document.elementFromPoint(e.clientX, e.clientY); const sl = over && over.closest('.dslot'); if (sl) sl.classList.add('hot'); }
      });
      btn.addEventListener('pointerup', e => {
        if (dragBtn !== btn) return; dragBtn = null;
        if (ghost) { ghost.remove(); ghost = null; const over = document.elementFromPoint(e.clientX, e.clientY); A.querySelectorAll('.dslot').forEach(s => s.classList.remove('hot')); drop(btn.dataset.it, over && over.closest('.dslot'), btn); }
        else { A.querySelectorAll('.ditem').forEach(b => b.classList.remove('sel')); sel = btn; btn.classList.add('sel'); }
      });
    });
    A.querySelectorAll('.dslot').forEach(s => s.addEventListener('click', () => { if (sel) { if (drop(sel.dataset.it, s, sel)) sel = null; } }));
    return () => { if (ghost) ghost.remove(); };
  };
  GAMES.decision = (A, T, done) => {
    const t0 = performance.now();
    let req = '', opts = T.opts || ['approve', 'hold'];
    if (T.request) req = `<b>${esc(divName(T.request.from))}:</b> ${esc(t('req.' + T.request.k))}`;
    else req = `<b>${esc(t('ev.' + T.p.ev))}</b>`;
    const desc = o => T.request ? (o === 'approve' ? reqChange(T.request) : t('optd.hold')) : t('optd.' + o);
    A.innerHTML = `<div class="decision"><div class="req">${req}</div><div class="opts">${opts.map((o, i) => `<button class="btn ${i === 0 ? 'pri' : ''}" data-o="${o}">${esc(t('opt.' + o))}<small>${esc(desc(o))}</small></button>`).join('')}</div></div>`;
    A.querySelector('.opts').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const el = (performance.now() - t0) / 1000; done(clamp(1 - Math.max(0, el - 2) / 12, 0.4, 1), b.dataset.o); });
    return () => {};
  };
  function reqChange(r) { const s = Object.entries(r.set || {}); if (!s.length) return t('optd.keep'); return s.map(([k, v]) => t('ctl.' + k) + ' → ' + ctlVal(k, v)).join(', '); }
  GAMES.ack = (A, T, done) => {
    const msg = T.p.intel ? (T.p.msg ? t('intel.' + T.p.msg.replace('intel_', ''), { ev: '', team: '' }) : '') : t('ack.' + T.p.msg);
    A.innerHTML = `<div class="decision"><div class="req">${esc(msg)}</div><button class="btn pri big" style="min-height:70px">${esc(t('sig.copy'))} ✓</button></div>`;
    A.querySelector('button').addEventListener('click', () => done(1));
    return () => {};
  };
  GAMES.sync = (A, T, done, ctx) => {
    const t0 = T.p.t0, win = T.p.win;
    A.innerHTML = `<div class="syncring"><svg viewBox="0 0 220 220"><circle cx="110" cy="110" r="66" fill="none" stroke="rgba(61,220,151,.35)" stroke-width="${Math.max(6, win * 26)}"/><circle class="rg" cx="110" cy="110" r="100" fill="none" stroke="#fff" stroke-width="4"/></svg><button>${esc(t('mg.press'))}</button></div><p class="dim" style="text-align:center;margin:10px 0 0">${esc(t('mg.syncn', { n: T.p.n }))}</p>`;
    const rg = A.querySelector('.rg'), btn = A.querySelector('button'); let raf, pressed = false;
    const loop = () => { const left = t0 - ctx.now(); const r = 66 + clamp(left / 4.5, -0.4, 1) * 40; rg.setAttribute('r', Math.max(20, r)); rg.setAttribute('stroke', Math.abs(left) < win / 2 ? '#3ddc97' : '#fff'); if (left < -win - 0.4 && !pressed) { pressed = true; done(0, null, true); return; } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const press = e => { e && e.preventDefault(); if (pressed) return; pressed = true; btn.classList.add('done'); const off = ctx.now() - t0; ctx.send({ type: 'sync', id: T.p.sync, off: Math.round(off * 100) / 100 }); done(Math.abs(off) <= win / 2 ? 1 : 0.2, null, true, (off >= 0 ? '+' : '') + off.toFixed(2) + 's'); };
    btn.addEventListener('pointerdown', press);
    const key = e => { if (e.code === 'Space') press(e); }; window.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); };
  };

  class MiniGame {
    constructor(ctx) { this.ctx = ctx; this.cur = null; }
    get openId() { return this.cur ? this.cur.T.id : null; }
    open(T) {
      if (this.cur) { if (this.cur.T.id === T.id) return; if (!T.pitStop && T.kind !== 'sync') return; this.close(); }
      const ctx = this.ctx;
      const wrap = document.createElement('div'); wrap.className = 'modal';
      wrap.innerHTML = `<div class="mg" role="dialog" aria-modal="true"><button class="iconbtn x" aria-label="${esc(t('btn.close'))}">${icon('close')}</button>
        <div class="hdr">${icon(T.div, DIVC[T.div])}<div><div class="spaced">${esc(divName(T.div))} · ${esc(roleName(T.tag))}</div><h2>${esc(taskTitle(T))}</h2></div></div>
        <div class="instr">${esc(t('kind.' + T.kind))}</div><div class="tleft"><i></i></div><div class="arena"></div><div class="fx">${esc(fxText(T))}</div></div>`;
      document.body.appendChild(wrap);
      const arena = wrap.querySelector('.arena'), tl = wrap.querySelector('.tleft i');
      let finished = false;
      const finish = (q, option, local, extra) => {
        if (finished) return; finished = true; cleanup && cleanup();
        if (!local) ctx.send({ type: 'task', id: T.id, q, option });
        const cls = q >= 0.85 ? 'great' : q >= 0.5 ? '' : 'miss';
        const lab = T.kind === 'decision' || T.kind === 'ack' ? t('fb.sent') : q >= 0.85 ? t('fb.great') : q >= 0.6 ? t('fb.good') : q >= 0.3 ? t('fb.ok') : t('fb.miss');
        const r = document.createElement('div'); r.className = 'result ' + cls; r.innerHTML = `<div><b>${esc(lab)}</b><p>${esc(extra || fxText(T))}</p></div>`;
        wrap.querySelector('.mg').appendChild(r);
        ctx.sound && (q >= 0.5 ? ctx.sound.good() : ctx.sound.bad());
        setTimeout(() => this.close(), 850);
      };
      const cleanup = GAMES[T.kind] ? GAMES[T.kind](arena, T, finish, ctx) : null;
      wrap.querySelector('.x').addEventListener('click', () => { if (!finished) { finished = true; cleanup && cleanup(); } this.close(); });
      const tick = () => { if (!this.cur || this.cur.wrap !== wrap) return; const left = T.deadline - ctx.now(), span = Math.max(1, T.deadline - T.created); tl.style.width = clamp(100 * left / span, 0, 100) + '%'; if (left <= 0 && !finished && T.kind !== 'sync') { finished = true; cleanup && cleanup(); const r = document.createElement('div'); r.className = 'result miss'; r.innerHTML = `<div><b>${esc(t('fb.miss'))}</b><p>${esc(t('fb.expired'))}</p></div>`; wrap.querySelector('.mg').appendChild(r); setTimeout(() => this.close(), 900); return; } requestAnimationFrame(tick); };
      this.cur = { T, wrap, cleanup, finishedRef: () => finished };
      requestAnimationFrame(tick);
    }
    // close if the task was taken over (AI assist / expiry) while open
    sync(v) { if (!this.cur) return; const still = (v.tasks || []).some(x => x.id === this.cur.T.id); if (!still && !this.cur.finishedRef()) { this.cur.cleanup && this.cur.cleanup(); this.close(); } }
    close() { if (!this.cur) return; this.cur.wrap.remove(); this.cur = null; }
  }

  // ---------------------------------------------------------------- results / post-game report
  function findingText(f) {
    const p = Object.assign({}, f.p);
    if (p.cat) p.cat = t('cat.' + p.cat);
    if (p.ev) p.ev = t('ev.' + p.ev).toLowerCase();
    if (p.div) p.div = divName(p.div);
    if (p.code) p.code = t('err.' + p.code);
    if (f.k === 'slow_stop') p.prep = p.prepared ? '' : t('f.unprep');
    return t('f.' + f.k, p);
  }
  function summaryParas(r) {
    const s1 = t('sum.open', { pos: r.pos, grid: r.grid, total: r.total });
    const main = r.findings.filter(f => ['strength', 'weakness', 'gained'].includes(f.k)).map(findingText).join(' ');
    const detail = r.findings.filter(f => ['late_intel', 'slow_stop', 'fast_stop', 'low_ack', 'low_sync', 'slow_div'].includes(f.k)).map(findingText).join(' ');
    const errs = r.findings.filter(f => f.k === 'error');
    const errTxt = errs.length ? t('res.errors') + ': ' + errs.map(findingText).join(' ') : '';
    const collab = r.collab.length ? t('sum.collab', { n: r.collab.length, m: r.events.length }) : '';
    return [s1 + ' ' + main, [collab, detail].filter(Boolean).join(' '), errTxt].filter(Boolean);
  }
  function dialSVG(v) {
    const r = 54, c = 2 * Math.PI * r, k = clamp(v / 100, 0, 1);
    return `<svg viewBox="0 0 130 130"><circle cx="65" cy="65" r="${r}" fill="none" stroke="rgba(120,150,230,.18)" stroke-width="12"/><circle cx="65" cy="65" r="${r}" fill="none" stroke="#4f89ff" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * k).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 65 65)"/><text x="65" y="74" text-anchor="middle" fill="#fff" font-size="34" font-weight="800" font-style="italic" font-family="Saira,sans-serif">${v}</text></svg>`;
  }
  function posChart(r) {
    const pts = r.positions || []; if (pts.length < 2) return '';
    const N = r.N, W = 600, H = 150, maxT = pts[pts.length - 1].t || 1;
    const x = tt => 30 + (W - 40) * tt / maxT, y = p => 12 + (H - 30) * (p - 1) / (N - 1);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.pos).toFixed(1)).join('');
    const grid = Array.from({ length: N }, (_, i) => `<line x1="30" x2="${W - 10}" y1="${y(i + 1)}" y2="${y(i + 1)}" stroke="rgba(132,166,255,.08)"/><text x="4" y="${y(i + 1) + 4}" fill="#6d7ea8" font-size="11" font-family="Saira">P${i + 1}</text>`).join('');
    const evs = (r.events || []).map(e => `<line x1="${x(Math.max(0, e.t0 - (r.raceStart || 0)))}" x2="${x(Math.max(0, e.t0 - (r.raceStart || 0)))}" y1="8" y2="${H - 16}" stroke="${e.ok ? 'rgba(61,220,151,.35)' : 'rgba(255,90,106,.45)'}" stroke-dasharray="3 3"/>`).join('');
    return `<svg class="poschart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${evs}<path d="${d}" fill="none" stroke="#4f89ff" stroke-width="3" stroke-linejoin="round"/></svg>`;
  }
  function reportText(r) {
    const L = [];
    L.push(`RACE AS ONE — ${t('res.title')}`, `${r.meta.team} · ${r.meta.duration} ${t('setup.min')} · ${t('diff.' + r.meta.difficulty)} · ${r.meta.players} ${t('lbl.players').toLowerCase()}`, '');
    L.push(`${t('res.pos')}: P${r.pos} (${t('res.grid')} P${r.grid})`, `${t('cat.total')}: ${r.total}/100`);
    ['race', 'teamwork', 'coordination', 'integration', 'crisis'].forEach(k => L.push(`- ${t('cat.' + k)}: ${r.sc[k] == null ? '—' : r.sc[k]}  (${t('catf.' + k)})`));
    L.push('', t('res.summary') + ':'); summaryParas(r).forEach(p => L.push(p));
    L.push('', t('res.divs') + ':'); DIVS.forEach(d => { const x = r.divs[d]; L.push(`- ${divName(d)}: ${x.done}/${x.assigned} ${t('res.done')}, ${t('res.quality')} ${x.q == null ? '—' : x.q + '%'}, ${t('res.rt')} ${x.rt == null ? '—' : x.rt + 's'}`); });
    L.push('', t('res.collab') + ':'); r.collab.forEach(c => L.push(`- ${t('ev.' + c.ev)} (${t('lbl.lap')} ${c.lap}, ${c.secs}s): ${c.chain.map(s => divName(s.div) + ' ' + s.dt + 's').join(' → ')}`)); if (!r.collab.length) L.push('- ' + t('res.none'));
    L.push('', t('res.missed') + ':'); r.missed.forEach(m => L.push(`- ${t('ev.' + m.ev)} (${t('lbl.lap')} ${m.lap}): ${m.divs.map(divName).join(', ')}`)); if (!r.missed.length) L.push('- ' + t('res.none'));
    L.push('', `${t('res.avgrt')}: ${r.avgRT == null ? '—' : r.avgRT + 's'} · ${t('res.handover')}: ${r.handoverRate == null ? '—' : r.handoverRate + '%'} · ${t('res.stops')}: ${r.stops.map(s => s.stationary + 's').join(', ') || '—'}`);
    L.push('', t('res.discuss') + ':'); r.discussion.forEach((d, i) => L.push(`${i + 1}. ${t('d.' + d)}`));
    L.push('', t('res.timeline') + ':'); r.timeline.forEach(l => L.push(`[${fmtT(l.t)}] ${logText(l)}`));
    return L.join('\n');
  }
  function renderResults(el, r, opts) {
    opts = opts || {};
    const cats = ['race', 'teamwork', 'coordination', 'integration', 'crisis'];
    const w = { race: 20, teamwork: 20, coordination: 20, integration: 25, crisis: 15 };
    const catHtml = cats.map(k => `<div class="cat"><span>${esc(t('cat.' + k))} <span class="dim">· ${w[k]}%</span></span><b>${r.sc[k] == null ? '—' : r.sc[k]}</b><div class="bar ${r.sc[k] >= 70 ? 'good' : r.sc[k] >= 45 ? '' : 'bad'}"><i style="width:${r.sc[k] || 0}%"></i></div><small>${esc(t('catf.' + k))}</small></div>`).join('');
    const divHtml = DIVS.map(d => { const x = r.divs[d]; return `<div class="divrow"><span style="display:flex;gap:8px;align-items:center">${icon(d, DIVC[d]).replace('<svg', '<svg width="18" height="18"')}${esc(divName(d))}</span><div><div class="bar"><i style="width:${x.rate || 0}%"></i></div><small class="dim">${x.done}/${x.assigned} ${esc(t('res.done'))} · ${esc(t('res.quality'))} ${x.q == null ? '—' : x.q + '%'} · ${esc(t('res.rt'))} ${x.rt == null ? '—' : x.rt + 's'}${x.ai > 0 ? ' · ' + esc(t('res.aishare')) + ' ' + Math.round(x.ai * 100) + '%' : ''}</small></div><b class="num">${x.rate == null ? '—' : x.rate + '%'}</b></div>`; }).join('');
    const collab = r.collab.map(c => `<div class="mom"><span class="tag">${esc(c.secs)}s</span><div><b>${esc(t('ev.' + c.ev))}</b> <span class="dim">· ${esc(t('lbl.lap'))} ${c.lap}${c.pre ? ' · ' + esc(t('lbl.warnings')) : ''}</span><div class="chain">${c.chain.map(s => `<span style="border-color:${DIVC[s.div]}">${esc(divName(s.div))} ${s.dt}s</span>`).join('→')}</div></div></div>`).join('') || `<div class="empty">${esc(t('res.none'))}</div>`;
    const missed = r.missed.map(m => `<div class="mom"><span class="tag no">${esc(t('lbl.lap'))} ${m.lap}</span><div><b>${esc(t('ev.' + m.ev))}</b><div class="chain">${m.divs.map(d => `<span style="border-color:${DIVC[d] || '#fff'}">${esc(divName(d))}</span>`).join('')}</div>${m.detected === false ? `<small class="dim">${esc(t('res.undetected'))}</small>` : ''}</div></div>`).join('') || `<div class="empty">${esc(t('res.none'))}</div>`;
    const tl = r.timeline.map(l => `<div class="it ${/ev_fail|err_|pos_loss/.test(l.key) ? 'bad' : /ev_ok|pos_gain|strategy_locked/.test(l.key) ? 'good' : ''}"><span class="dim num">${fmtT(l.t)}</span> ${l.lap ? `<span class="dim">L${l.lap}</span> ` : ''}${esc(logText(l))}</div>`).join('');
    const classif = r.order.map(o => `<tr class="${o.us ? 'us' : ''}"><td>${o.pos}</td><td><span class="divdot" style="background:${esc(o.color)}"></span> ${esc(o.us ? r.meta.team : o.name)}</td><td style="text-align:right" class="num">${o.pos === 1 ? '' : '+' + o.gap.toFixed(1) + 's'}</td></tr>`).join('');
    const kv = [[t('res.avgrt'), r.avgRT == null ? '—' : r.avgRT + 's'], [t('res.handover'), r.handoverRate == null ? '—' : r.handoverRate + '%'], [t('res.stops'), r.stops.map(s => s.stationary + 's').join(' · ') || '—'], [t('res.errors'), r.counts.errors], [t('res.acks'), r.counts.acks.need ? Math.round(100 * r.counts.acks.done / r.counts.acks.need) + '%' : '—'], [t('res.syncs'), r.counts.syncs], [t('lbl.handover'), r.counts.handovers.total], [t('res.signals'), r.counts.signals]];
    el.innerHTML = `<div class="results">
      <div class="reshero">
        <div class="panel posbig"><div class="flagbg"></div><div><span class="slash"><h2 style="font-size:20px">${esc(t('res.title'))}</h2></span><div class="spaced" style="margin:6px 0 0 38px">${esc(r.meta.team)} · ${esc(t('top.circuit'))}</div></div>
          <div><div class="p">P${r.pos}</div><div class="mute" style="font-size:16px;margin-top:6px">${esc(t('res.pos'))} · ${esc(t('res.grid'))} P${r.grid} · ${r.meta.laps} ${esc(t('lbl.laps'))}</div></div>
          <table class="classif">${classif}</table></div>
        <div class="panel scorecard"><div class="dial">${dialSVG(r.total)}<div><div class="spaced">${esc(t('cat.total'))}</div><h2 style="font-size:28px;margin-top:6px">${esc(scoreWord(r.total))}</h2><p class="mute" style="margin:6px 0 0;font-size:13px">${esc(t('catn'))}</p></div></div><div class="cats">${catHtml}</div></div>
      </div>
      <div class="res2">
        <div class="panel summary"><div class="hd"><span class="slash sm"><h3>${esc(t('res.summary'))}</h3></span></div><div class="bd">${summaryParas(r).map(p => `<p>${esc(p)}</p>`).join('')}<div class="spaced" style="margin:12px 0 4px">${esc(t('res.positions'))}</div>${posChart(r)}</div></div>
        <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('res.discuss'))}</h3></span></div><div class="bd"><ol class="disc">${r.discussion.map(d => `<li>${esc(t('d.' + d))}</li>`).join('')}</ol></div></div>
        <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('res.divs'))}</h3></span></div><div class="bd">${divHtml}</div></div>
        <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('res.stats'))}</h3></span></div><div class="bd"><div class="kv">${kv.map(([a, b]) => `<div class="stat"><small>${esc(a)}</small><b style="font-size:18px">${esc(b)}</b></div>`).join('')}</div></div></div>
        <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('res.collab'))}</h3></span></div><div class="bd momlist">${collab}</div></div>
        <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('res.missed'))}</h3></span></div><div class="bd momlist">${missed}</div></div>
        <div class="panel" style="grid-column:1/-1"><div class="hd"><span class="slash sm"><h3>${esc(t('res.timeline'))}</h3></span></div><div class="bd"><div class="tl">${tl}</div></div></div>
      </div>
      <div class="resbtns">${opts.buttons || ''}</div></div>`;
  }
  function scoreWord(v) { return t(v >= 85 ? 'sw.elite' : v >= 70 ? 'sw.strong' : v >= 50 ? 'sw.solid' : v >= 30 ? 'sw.building' : 'sw.start'); }

  // ---------------------------------------------------------------- sound (WebAudio, synthesised; no files)
  class Sound {
    constructor() { this.on = true; this.vol = 0.5; this.ctx = null; }
    init() { if (this.ctx) return; try { const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.on ? this.vol : 0; this.master.connect(this.ctx.destination); this.engineOsc(); } catch (e) { this.ctx = null; } }
    setOn(on) { this.on = on; if (this.master) this.master.gain.value = on ? this.vol : 0; }
    setVol(v) { this.vol = v; if (this.master && this.on) this.master.gain.value = v; }
    engineOsc() {
      const c = this.ctx; this.eo = c.createOscillator(); this.eo.type = 'sawtooth'; this.eo2 = c.createOscillator(); this.eo2.type = 'square';
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; this.eg = c.createGain(); this.eg.gain.value = 0;
      this.eo.connect(f); this.eo2.connect(f); f.connect(this.eg); this.eg.connect(this.master); this.eo.start(); this.eo2.start();
    }
    engine(speed, active) { if (!this.ctx) return; const f = 60 + speed * 1.1; this.eo.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.2); this.eo2.frequency.setTargetAtTime(f * 1.5, this.ctx.currentTime, 0.2); this.eg.gain.setTargetAtTime(active ? 0.05 : 0, this.ctx.currentTime, 0.3); }
    tone(freq, dur, type, gain, delay) { if (!this.ctx) return; const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type || 'sine'; o.frequency.value = freq; const t0 = c.currentTime + (delay || 0); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain || 0.2, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05); }
    click() { this.tone(900, 0.05, 'square', 0.05); }
    blip(urgent) { this.tone(urgent ? 1180 : 760, 0.09, 'triangle', 0.12); if (urgent) this.tone(1480, 0.1, 'triangle', 0.1, 0.11); }
    good() { this.tone(660, 0.1, 'triangle', 0.14); this.tone(990, 0.16, 'triangle', 0.14, 0.09); }
    bad() { this.tone(220, 0.22, 'sawtooth', 0.08); }
    light(go) { this.tone(go ? 1200 : 600, go ? 0.5 : 0.25, 'square', 0.12); }
    alert() { [0, 0.25, 0.5].forEach(d => this.tone(880, 0.16, 'square', 0.1, d)); }
    radio() { this.tone(1600, 0.04, 'square', 0.05); this.tone(1200, 0.04, 'square', 0.05, 0.06); }
    win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.16, i * 0.14)); }
  }

  // ---------------------------------------------------------------- full screen (with Safari prefix and iPhone hint)
  function toggleFullscreen() {
    const d = document, el = d.documentElement;
    const fsEl = d.fullscreenElement || d.webkitFullscreenElement;
    try {
      if (fsEl) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) { toast(t('fs.ios')); return; }
      const r = req.call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => toast(t('fs.denied')));
    } catch (e) { toast(t('fs.denied')); }
  }
  const syncFsClass = () => document.body.classList.toggle('fs', !!(document.fullscreenElement || document.webkitFullscreenElement));
  document.addEventListener('fullscreenchange', syncFsClass); document.addEventListener('webkitfullscreenchange', syncFsClass);
  document.addEventListener('keydown', e => { if ((e.key === 'f' || e.key === 'F') && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) toggleFullscreen(); });

  // ---------------------------------------------------------------- toasts
  function toast(msg, cls) {
    let box = $('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const el = document.createElement('div'); el.className = 'toast ' + (cls || ''); el.textContent = msg; box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 3800);
  }

  root.RAOUI = { toggleFullscreen, divShort, DIVS, DIVC, esc, fmtT, icon, mark, t, Broadcast, demoView, renderHUD, Console, TaskList, MiniGame, renderResults, reportText, Sound, toast, logText, comText, taskTitle, roleName, divName, condControl };
})(typeof self !== 'undefined' ? self : this);
