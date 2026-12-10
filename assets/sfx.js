/* Trail Summit: musik latar dan efek suara.
   Semua suara disintesis dengan WebAudio (tanpa file audio), jadi ringan, bebas lisensi, dan jalan offline.
   API: SND.song(nama, {lp, duck, delay, restart}) · SND.fx(nama, opsi) · SND.inten(0..1) · SND.set(k, v) · SND.toggle()
   Lagu: lobby, build, action, warehouse, quiz, victory. */
(function (root) {
  'use strict';
  const AC = root.AudioContext || root.webkitAudioContext;
  const N = n => 440 * Math.pow(2, (n - 69) / 12);
  const KEY = 'trail_audio';
  const pref = Object.assign({ on: true, music: 0.7, sfx: 0.9 }, (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch (e) { return {} } })());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)) } catch (e) { /* ignore */ } };

  let ctx = null, B = null, noiseBuf = null; // B = buses of the current context
  const listeners = [];
  const notify = () => listeners.forEach(f => { try { f() } catch (e) { /* ignore */ } });

  function build(c) {
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.18;
    const master = c.createGain(); master.gain.value = pref.on ? 1 : 0;
    const mIn = c.createGain();            // ducking (shout rounds)
    const mF = c.createBiquadFilter(); mF.type = 'lowpass'; mF.frequency.value = 18000; mF.Q.value = 0.8;
    const mV = c.createGain(); mV.gain.value = pref.music * 0.62;
    const xV = c.createGain(); xV.gain.value = pref.sfx;
    mIn.connect(mF); mF.connect(mV); mV.connect(master); xV.connect(master); master.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return { c, master, mIn, mF, mV, xV, nb };
  }
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().then(after, () => {}); return true }
    if (!AC) return false;
    try { ctx = new AC({ latencyHint: 'interactive' }) } catch (e) { try { ctx = new AC() } catch (e2) { return false } }
    B = build(ctx); noiseBuf = B.nb;
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0) } catch (e) { /* iOS unlock */ }
    ctx.onstatechange = () => { after(); };
    if (ctx.state === 'suspended') ctx.resume().then(after, () => {});
    setInterval(pump, 25);
    after();
    return true;
  }
  const running = () => !!ctx && ctx.state === 'running';
  function after() { if (running() && (S.wantName !== S.name || S.pendingOpt)) { const o = S.wantOpt; S.pendingOpt = false; setSong(S.wantName, Object.assign({}, o, { restart: 1 })) } notify() }
  function unlock() { init(); }
  ['pointerdown', 'keydown', 'touchend'].forEach(ev => root.addEventListener(ev, unlock, { capture: true, passive: true }));

  /* ---------------- voices ---------------- */
  function tone(d, t, o) {
    const c = B.c, os = c.createOscillator(); os.type = o.type || 'sine';
    os.frequency.setValueAtTime(o.f, t);
    if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.d || 0.1));
    if (o.det) os.detune.setValueAtTime(o.det, t);
    const a = o.a || 0.004, h = o.hold || 0, dd = o.d || 0.2, v = o.v || 0.2, end = t + a + h + dd;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a);
    if (h) g.gain.setValueAtTime(v, t + a + h);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    let n = os;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lp2) f.frequency.exponentialRampToValueAtTime(o.lp2, t + (o.lpT || a + h + dd)); f.Q.value = o.q || 1; os.connect(f); n = f }
    if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibD || o.f * 0.02; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(end + 0.05) }
    n.connect(g); g.connect(d); os.start(t); os.stop(end + 0.05);
  }
  function noise(d, t, o) {
    const c = B.c, s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; if (o.rate) s.playbackRate.value = o.rate;
    const f = c.createBiquadFilter(); f.type = o.type || 'highpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q || 0.8;
    const a = o.a || 0.001, h = o.hold || 0, dd = o.d || 0.1, v = o.v || 0.2, end = t + a + h + dd;
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.fT || a + h + dd));
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a);
    if (h) g.gain.setValueAtTime(v, t + a + h);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    s.connect(f); f.connect(g); g.connect(d); s.start(t, Math.random() * 1.5); s.stop(end + 0.05);
  }
  // drums
  const kick = (d, t, v = 1) => { tone(d, t, { f: 165, f2: 42, glide: 0.11, d: 0.38, v: 0.95 * v }); tone(d, t, { f: 2600, f2: 180, glide: 0.012, type: 'triangle', d: 0.018, v: 0.22 * v }) };
  const snare = (d, t, v = 1) => { noise(d, t, { type: 'bandpass', f: 2400, q: 0.7, d: 0.17, v: 0.42 * v }); tone(d, t, { f: 230, f2: 165, type: 'triangle', d: 0.09, v: 0.32 * v }) };
  const clap = (d, t, v = 1) => { for (let k = 0; k < 3; k++) noise(d, t + k * 0.012, { type: 'bandpass', f: 1250, q: 1.1, d: k < 2 ? 0.025 : 0.2, v: 0.42 * v }) };
  const hat = (d, t, v = 1, open) => noise(d, t, { type: 'highpass', f: 7800, d: open ? 0.2 : 0.035, v: 0.16 * v });
  const shaker = (d, t, v = 1) => noise(d, t, { type: 'bandpass', f: 6500, q: 1.4, a: 0.008, d: 0.04, v: 0.12 * v });
  const crash = (d, t, v = 1) => { noise(d, t, { type: 'highpass', f: 4200, d: 1.8, v: 0.26 * v }); noise(d, t, { type: 'bandpass', f: 9000, q: 0.6, d: 1.1, v: 0.12 * v }) };
  const wood = (d, t, hi, v = 1) => { tone(d, t, { f: hi ? 1750 : 1250, d: 0.045, v: 0.28 * v }); noise(d, t, { type: 'bandpass', f: hi ? 3600 : 2600, q: 5, d: 0.018, v: 0.22 * v }) };
  const cowbell = (d, t, v = 1) => { tone(d, t, { f: 545, type: 'square', d: 0.16, v: 0.05 * v, lp: 2600 }); tone(d, t, { f: 815, type: 'square', d: 0.16, v: 0.05 * v, lp: 2600 }) };
  // melodic
  const bass = (d, t, n, len, v = 1, br = 0.5) => { tone(d, t, { f: N(n), type: 'sawtooth', d: len, v: 0.2 * v, lp: 260 + 1400 * br, lp2: 110 + 240 * br, q: 7 }); tone(d, t, { f: N(n - 12), d: len * 1.1, v: 0.32 * v }) };
  const pluck = (d, t, n, len = 0.18, v = 1, type = 'square') => { tone(d, t, { f: N(n), type, d: len, v: 0.075 * v, lp: 5200, lp2: 900, q: 2 }); tone(d, t, { f: N(n), type: 'sawtooth', det: 11, d: len, v: 0.045 * v, lp: 4200, lp2: 800 }) };
  const stab = (d, t, ns, len = 0.22, v = 1) => ns.forEach(n => { tone(d, t, { f: N(n), type: 'sawtooth', det: -9, d: len, v: 0.042 * v, lp: 3800, lp2: 650, q: 1.4 }); tone(d, t, { f: N(n), type: 'sawtooth', det: 9, d: len, v: 0.042 * v, lp: 3800, lp2: 650, q: 1.4 }) });
  const pad = (d, t, ns, len, v = 1) => ns.forEach(n => { tone(d, t, { f: N(n), type: 'sawtooth', det: -7, a: 0.25, hold: len * 0.5, d: len * 0.5, v: 0.022 * v, lp: 1400, q: 0.7 }); tone(d, t, { f: N(n), type: 'triangle', det: 7, a: 0.25, hold: len * 0.5, d: len * 0.5, v: 0.03 * v }) });
  const brass = (d, t, n, len, v = 1) => { tone(d, t, { f: N(n), type: 'sawtooth', a: 0.03, hold: len, d: 0.18, v: 0.07 * v, lp: 700, lp2: 3400, lpT: 0.07, q: 1.2, vib: 5.5, vibD: N(n) * 0.006 }); tone(d, t, { f: N(n), type: 'sawtooth', det: 14, a: 0.03, hold: len, d: 0.18, v: 0.05 * v, lp: 3000 }) };
  function riser(d, t, dur, v = 1) {
    noise(d, t, { type: 'bandpass', f: 350, f2: 7000, fT: dur, q: 2.5, a: dur * 0.85, d: dur * 0.15, v: 0.3 * v });
    tone(d, t, { f: 110, f2: 880, glide: dur, type: 'sawtooth', a: dur * 0.85, d: dur * 0.15, v: 0.05 * v, lp: 3000 });
  }
  function horn(d, t, len, v = 1) { [370, 392, 466].forEach(f => tone(d, t, { f: f * 0.9, f2: f, glide: 0.04, type: 'sawtooth', a: 0.01, hold: len, d: 0.08, v: 0.075 * v, lp: 3200, q: 1.5 })) }

  /* ---------------- songs ---------------- */
  const MEL_L = [76, 0, 74, 76, 0, 72, 74, 0, 72, 0, 69, 72, 0, 74, 72, 69, 67, 0, 72, 0, 76, 0, 79, 76, 74, 0, 71, 74, 0, 79, 74, 0];
  const MEL_W = [70, 0, 67, 70, 0, 72, 70, 0, 67, 0, 70, 0, 74, 72, 70, 0, 69, 0, 65, 69, 0, 72, 69, 65, 66, 0, 69, 0, 74, 0, 72, 69];
  const MEL_V = [79, 0, 79, 76, 0, 72, 74, 76, 74, 0, 74, 71, 0, 67, 71, 74, 76, 0, 76, 72, 0, 69, 72, 76, 77, 0, 76, 74, 0, 72, 74, 0];
  const SONGS = {
    // groovy house: heboh, ramah untuk menunggu pemain masuk
    lobby: { bpm: 122, step(i, t, s, M) {
      const st = i % 16, bar = i >> 4, b4 = bar % 4, cyc = (bar >> 2) % 4;
      const P = [[45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]]][b4];
      if (st % 4 === 0) kick(M, t);
      if (st === 4 || st === 12) clap(M, t, 0.9);
      if (st % 4 === 2) hat(M, t, 0.9, true); else if (st % 2) hat(M, t, 0.45);
      if (bar >= 2) { if (st % 4 === 2) bass(M, t, P[0], 0.14, 1, 0.55); if (st === 15) bass(M, t, P[0] + 12, 0.1, 0.7, 0.8) }
      if (bar >= 2 && (st === 3 || st === 10)) stab(M, t, P[1], 0.18, 0.9);
      if (cyc % 2 === 1 && st % 2 === 0) { const n = MEL_L[b4 * 8 + (st >> 1)]; if (n) pluck(M, t, n, 0.2, 0.95) }
      if (bar % 8 === 7 && st >= 8) snare(M, t, 0.22 + 0.07 * (st - 8));
      if (bar % 8 === 0 && st === 0 && bar) crash(M, t, 0.6);
    } },
    // countdown 5 detik: riser + drum roll makin rapat
    build: { bpm: 120, start(t, M) { riser(M, t, 4.85, 1); bass(M, t, 38, 4.8, 0.5, 0.2) }, step(i, t, s, M) {
      if (i >= 40) return;
      if (i % 4 === 0) kick(M, t, 0.6 + i / 80);
      const every = i < 16 ? 4 : i < 28 ? 2 : 1;
      if (i % every === 0) snare(M, t, 0.3 + 0.7 * i / 40);
      if (i % 8 === 0) stab(M, t, i < 24 ? [62, 65, 69] : [61, 64, 69], 0.2, 0.5 + i / 60);
    } },
    // pendakian: cepat, minor, tegang
    action: { bpm: 148, step(i, t, s, M) {
      const st = i % 16, bar = i >> 4, b4 = bar % 4, x = s.inten;
      const P = [[38, [62, 65, 69]], [34, [62, 65, 70]], [36, [60, 64, 67]], [33, [61, 64, 69]]][b4];
      if (st % 4 === 0) kick(M, t); if (x > 0.5 && st === 14) kick(M, t, 0.7); if (b4 === 3 && st === 10) kick(M, t, 0.8);
      if (st === 4 || st === 12) snare(M, t);
      if (b4 === 3 && st >= 12) snare(M, t, 0.4 + 0.15 * (st - 12));
      if (x > 0.6 && b4 % 2 === 0 && st >= 8) snare(M, t, 0.25 + 0.07 * (st - 8));
      if (st % 2 === 0) hat(M, t, st % 4 === 2 ? 0.9 : 0.5); else if (x > 0.2 || bar >= 4) hat(M, t, 0.32);
      bass(M, t, P[0] + (st % 4 === 2 ? 12 : 0), 0.1, st % 4 === 0 ? 1 : 0.72, 0.35 + 0.6 * x);
      if (st === 0) stab(M, t, P[1], 0.3); if (st === 7 || st === 10) stab(M, t, P[1], 0.12, 0.8);
      if (bar >= 2) { const ar = [0, 1, 2, 1]; pluck(M, t, P[1][ar[st % 4]] + 12 + (x > 0.7 ? 12 : 0), 0.09, 0.5 + 0.35 * x) }
      if (st === 0 && b4 === 0 && bar) crash(M, t, 0.55);
    } },
    // gudang: funky, sibuk, tetap bikin buru-buru
    warehouse: { bpm: 126, step(i, t, s, M) {
      const st = i % 16, bar = i >> 4, b4 = bar % 4, x = s.inten, cyc = (bar >> 2) % 2;
      const P = [[43, [62, 65, 70]], [39, [63, 67, 70]], [41, [60, 65, 69]], [38, [62, 66, 69]]][b4];
      if (st % 4 === 0) kick(M, t); if (st === 7 || (st === 14 && b4 % 2)) kick(M, t, 0.6);
      if (st === 4 || st === 12) clap(M, t);
      if (st % 4 === 2) hat(M, t, 0.8, b4 === 3 && st === 14); else if (x > 0.3) hat(M, t, 0.3);
      shaker(M, t, st % 2 ? 0.6 : 1);
      const BP = [0, null, null, 0, null, null, 12, null, 0, null, 10, 12, null, null, 7, null];
      if (BP[st] != null) bass(M, t, P[0] + BP[st], 0.11, 1, 0.65 + 0.3 * x);
      if (b4 % 2 && (st === 2 || st === 10)) cowbell(M, t);
      if (st === 6 || st === 14) stab(M, t, P[1], 0.1, 0.85);
      if (cyc === 1 && st % 2 === 0) { const n = MEL_W[b4 * 8 + (st >> 1)]; if (n) pluck(M, t, n, 0.16, 0.9) }
      if (x > 0.5 && b4 === 3 && st >= 8) snare(M, t, 0.25 + 0.08 * (st - 8));
      if (st === 0 && b4 === 0 && bar) crash(M, t, 0.45);
    } },
    // kuis: detak jam, misterius, makin mencekam
    quiz: { bpm: 112, step(i, t, s, M) {
      const st = i % 16, bar = i >> 4, b4 = bar % 4, x = s.inten;
      const P = [[36, [60, 63, 67]], [32, [60, 63, 68]], [29, [60, 65, 68]], [31, [59, 62, 67]]][b4];
      if (st % 2 === 0) wood(M, t, st % 4 === 0, 0.8 + 0.4 * x);
      if (st === 0 || st === 10) kick(M, t, 0.8); if (st === 8) clap(M, t, 0.6);
      if (st % 2 === 0) bass(M, t, P[0], 0.12, st % 4 === 0 ? 0.9 : 0.55, 0.3 + 0.4 * x);
      if (st % 2 === 0) pluck(M, t, P[1][(st >> 1) % 3] + 12, 0.14, 0.55, 'triangle');
      if (st === 0) pad(M, t, P[1], 2, 0.8);
      if (x > 0) { if (st % 2) hat(M, t, 0.35 + 0.4 * x); tone(M, t, { f: N(P[1][2] + 24), type: 'sawtooth', d: 0.07, v: 0.03 * x, lp: 4000 }) }
      if (x > 0.5 && st % 4 === 2) snare(M, t, 0.3 * x);
    } },
    // kemenangan: anthem mayor yang meriah
    victory: { bpm: 124, step(i, t, s, M) {
      const st = i % 16, bar = i >> 4, b4 = bar % 4;
      const P = [[48, [60, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]]][b4];
      if (st % 4 === 0) kick(M, t); if (st === 4 || st === 12) clap(M, t);
      if (st % 4 === 2) hat(M, t, 0.9, true); else hat(M, t, 0.35);
      if (st % 4 === 2) bass(M, t, P[0], 0.12, 1, 0.6); if (st % 4 === 3) bass(M, t, P[0] + 12, 0.08, 0.6, 0.8);
      if ([0, 3, 6, 10].includes(st)) stab(M, t, P[1], st ? 0.14 : 0.26, 0.9);
      if (bar >= 1 && st % 2 === 0) { const n = MEL_V[b4 * 8 + (st >> 1)]; if (n) pluck(M, t, n, 0.22, 1.1, 'sawtooth') }
      if (bar % 4 === 0 && st === 0) crash(M, t, 0.6);
    } }
  };

  /* ---------------- sequencer ---------------- */
  const S = { name: null, cur: null, step: 0, next: 0, inten: 0, wantName: null, wantOpt: {}, pendingOpt: false };
  function applyOpt(o) {
    const t = B.c.currentTime;
    B.mF.frequency.cancelScheduledValues(t); B.mF.frequency.setTargetAtTime(o.lp || 18000, t, 0.25);
    B.mIn.gain.cancelScheduledValues(t); B.mIn.gain.setTargetAtTime(o.duck || 1, t, 0.2);
  }
  function setSong(name, o) {
    o = o || {}; S.wantName = name || null; S.wantOpt = o;
    if (!running()) { S.pendingOpt = true; return }
    if (name === S.name && !o.restart) { applyOpt(o); return }
    S.name = name || null; S.cur = name ? SONGS[name] : null; S.step = 0; S.inten = 0;
    S.next = ctx.currentTime + 0.06 + (o.delay || 0);
    applyOpt(o);
    if (S.cur && S.cur.start) S.cur.start(S.next, B.mIn);
  }
  function pump() {
    if (!running() || !S.cur) return;
    const now = ctx.currentTime, sp = 60 / S.cur.bpm / 4;
    if (S.next < now - 0.25) S.next = now + 0.02;
    while (S.next < now + 0.16) { S.cur.step(S.step, S.next, S, B.mIn); S.next += sp; S.step++ }
  }

  /* ---------------- SFX ---------------- */
  const FX = {
    click(X, t) { tone(X, t, { f: 1500, f2: 900, glide: 0.03, type: 'square', d: 0.035, v: 0.1, lp: 3200 }) },
    pop(X, t) { const f = 480 + Math.random() * 420; tone(X, t, { f, f2: f * 2.3, glide: 0.06, d: 0.09, v: 0.26 }) },
    tap(X, t, o) { const f = 260 + (o.p || 0) * 620; tone(X, t, { f, f2: f * 1.7, glide: 0.04, type: 'triangle', d: 0.06, v: 0.24 }); noise(X, t, { type: 'highpass', f: 3500, d: 0.012, v: 0.08 }) },
    blip(X, t, o) { tone(X, t, { f: 420 + (o.p || 0) * 900, type: 'square', d: 0.05, v: 0.07, lp: 3000 }) },
    beep(X, t) { tone(X, t, { f: N(81), type: 'square', d: 0.18, v: 0.14, lp: 4200 }); tone(X, t, { f: N(69), type: 'sine', d: 0.18, v: 0.2 }) },
    tick(X, t, o) { wood(X, t, o.hi, o.hi ? 1.5 : 1.1) },
    whoosh(X, t) { noise(X, t, { type: 'bandpass', f: 320, f2: 4200, q: 1.6, a: 0.2, d: 0.28, v: 0.34 }) },
    impact(X, t) { tone(X, t, { f: 130, f2: 34, glide: 0.6, d: 0.9, v: 0.85 }); noise(X, t, { type: 'lowpass', f: 1400, f2: 90, d: 0.7, v: 0.5 }) },
    crash(X, t) { crash(X, t, 1.1) },
    airhorn(X, t) { [[0, 0.1], [0.15, 0.1], [0.3, 0.1], [0.45, 0.7]].forEach(([dt, l]) => horn(X, t + dt, l)) },
    go(X, t) { FX.airhorn(X, t); FX.impact(X, t); crash(X, t, 1.2); stab(X, t, [62, 65, 69, 74], 0.5, 1.6) },
    goP(X, t) { tone(X, t, { f: N(93), type: 'square', d: 0.4, v: 0.13, lp: 5000 }); stab(X, t, [62, 69, 74], 0.4, 1.4); kick(X, t, 0.8) },
    coin(X, t) { tone(X, t, { f: N(83), type: 'square', d: 0.06, v: 0.11, lp: 6000 }); tone(X, t + 0.065, { f: N(88), type: 'square', d: 0.38, v: 0.11, lp: 6000 }); tone(X, t + 0.065, { f: 2637, type: 'triangle', d: 0.5, v: 0.06 }) },
    buzz(X, t, o) { const v = o.v || 1; [0, 0.16].forEach(dt => { tone(X, t + dt, { f: 104, type: 'sawtooth', d: 0.13, v: 0.2 * v, lp: 900 }); tone(X, t + dt, { f: 110, type: 'square', d: 0.13, v: 0.12 * v, lp: 900 }) }) },
    correct(X, t) { [72, 76, 79, 84].forEach((n, k) => tone(X, t + k * 0.075, { f: N(n), type: 'triangle', d: 0.32, v: 0.2 })); tone(X, t + 0.225, { f: N(96), d: 0.6, v: 0.07 }) },
    wrong(X, t) { tone(X, t, { f: N(62), f2: N(55), glide: 0.4, type: 'sawtooth', d: 0.45, v: 0.1, lp: 1500 }); tone(X, t, { f: N(57), f2: N(50), glide: 0.4, type: 'square', d: 0.45, v: 0.06, lp: 1200 }) },
    reveal(X, t) { kick(X, t, 1.2); crash(X, t, 1); stab(X, t, [60, 64, 67, 72], 0.6, 1.5); tone(X, t, { f: N(84), type: 'triangle', d: 0.7, v: 0.12 }) },
    horn(X, t) { [0, 0.24].forEach(dt => { tone(X, t + dt, { f: 233, type: 'square', a: 0.01, hold: 0.14, d: 0.05, v: 0.09, lp: 1500 }); tone(X, t + dt, { f: 294, type: 'square', a: 0.01, hold: 0.14, d: 0.05, v: 0.09, lp: 1500 }) }) },
    whistle(X, t) { [[0, 0.12], [0.2, 0.55]].forEach(([dt, l]) => tone(X, t + dt, { f: 2900, a: 0.01, hold: l, d: 0.06, v: 0.12, vib: 34, vibD: 140 })) },
    step(X, t) { tone(X, t, { f: N(76), type: 'triangle', d: 0.08, v: 0.18 }); tone(X, t + 0.07, { f: N(83), type: 'triangle', d: 0.16, v: 0.18 }) },
    tape(X, t) { noise(X, t, { type: 'bandpass', f: 1600, f2: 3800, q: 1.4, d: 0.09, v: 0.24 }) },
    summit(X, t) { [[72, 0, 0.08], [76, 0.11, 0.08], [79, 0.22, 0.08], [84, 0.33, 0.6]].forEach(([n, dt, l]) => brass(X, t + dt, n, l, 1.2)); crash(X, t + 0.33, 1); kick(X, t + 0.33, 1) },
    fanfare(X, t) {
      [[67, 0, 0.1], [67, 0.15, 0.1], [67, 0.3, 0.1], [72, 0.45, 0.55], [67, 1.1, 0.12], [72, 1.3, 0.12], [76, 1.5, 0.9]].forEach(([n, dt, l]) => brass(X, t + dt, n, l, 1.3));
      [[0.45, [55, 60, 64]], [1.5, [60, 64, 67, 72]]].forEach(([dt, ns]) => { ns.forEach(n => brass(X, t + dt, n - 12, dt > 1 ? 0.9 : 0.55, 0.8)); kick(X, t + dt, 1.2); crash(X, t + dt, 1) });
    },
    applause(X, t, o) {
      const dur = o.dur || 3.2;
      noise(X, t, { type: 'bandpass', f: 1300, q: 0.4, a: 0.35, hold: dur * 0.4, d: dur * 0.6, v: 0.07 });
      for (let k = 0; k < 110; k++) { const r = Math.random(), dt = r * r * dur; noise(X, t + dt, { type: 'bandpass', f: 1400 + Math.random() * 2600, q: 1.2, d: 0.03 + Math.random() * 0.03, v: (0.05 + Math.random() * 0.1) * (1 - dt / dur * 0.7) }) }
    },
    lose(X, t) { [[67, 0], [63, 0.18], [60, 0.36]].forEach(([n, dt]) => tone(X, t + dt, { f: N(n), type: 'triangle', d: 0.4, v: 0.17 })) }
  };
  const lastFx = {};
  function fx(name, o) {
    o = o || {};
    if (!running() || !pref.on || !FX[name]) return;
    const now = ctx.currentTime;
    if (o.gap && lastFx[name] && now - lastFx[name] < o.gap) return;
    lastFx[name] = now;
    try { FX[name](B.xV, now + 0.005 + (o.delay || 0), o) } catch (e) { /* ignore */ }
  }

  /* ---------------- settings ---------------- */
  function apply() { if (!B) return; const t = B.c.currentTime; B.master.gain.setTargetAtTime(pref.on ? 1 : 0, t, 0.05); B.mV.gain.setTargetAtTime(pref.music * 0.62, t, 0.05); B.xV.gain.setTargetAtTime(pref.sfx, t, 0.05) }
  function set(k, v) { pref[k] = v; save(); apply(); notify() }

  // Offline render, dipakai untuk pratinjau/tes: SND._render(c => {...}, detik)
  function render(fn, secs, sr) {
    sr = sr || 44100;
    const OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext, oc = new OAC(2, Math.ceil(sr * secs), sr);
    const saveB = B, saveN = noiseBuf; B = build(oc); noiseBuf = B.nb; B.master.gain.value = 1;
    const api = {
      song(name, from, to, inten) { const so = SONGS[name], sp = 60 / so.bpm / 4, st = { inten: 0 }; if (so.start) so.start(from, B.mIn); let i = 0; for (let t = from; t < to; t += sp, i++) { st.inten = typeof inten === 'function' ? inten((t - from) / (to - from)) : (inten || 0); so.step(i, t, st, B.mIn) } },
      fx(name, t, o) { FX[name](B.xV, t, o || {}) }, M: B.mIn, X: B.xV
    };
    try { fn(api) } finally { B = saveB; noiseBuf = saveN }
    return oc.startRendering();
  }

  root.SND = {
    init, song: setSong, fx, pref, set,
    toggle() { set('on', !pref.on) },
    inten(x) { S.inten = Math.max(0, Math.min(1, x || 0)) },
    unlocked: running, onState(f) { listeners.push(f) },
    current: () => S.name, _render: render
  };
})(window);
