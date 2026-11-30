/* RACE AS ONE — solo simulation app (runs the engine locally; AI teammates cover every division). */
(function () {
  'use strict';
  const R = window.RAO, U = window.RAOUI, I = window.RAO_I18N, t = I.t, esc = U.esc;
  const app = document.getElementById('app');
  const store = { get(k, d) { try { const v = localStorage.getItem('rao.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('rao.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } } };
  const settings = Object.assign({ team: 'Blue Racing Team', duration: 10, difficulty: 'normal', lang: window.RAO_DEFAULT_LANG || 'en', sound: true, rm: false, vol: 0.5 }, store.get('settings', {}));
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && store.get('settings', null) == null) settings.rm = true;
  I.setLang(settings.lang);
  const sound = new U.Sound(); sound.setOn(settings.sound); sound.setVol(settings.vol);
  document.documentElement.classList.toggle('rm', settings.rm);
  let S = null, view = 'hub', loopId = null, raf = null, bc = null, heroBc = null, cons = null, tasks = null, mg = null, lastUi = 0, lastPhase = null, lastLights = 0, lastBanners = '', endArm = 0, lastResults = store.get('last', null);
  const saveSettings = () => store.set('settings', settings);

  // ------------------------------------------------------------ top bar
  function topbar() {
    const running = S && S.phase !== 'finished' && S.phase !== 'lobby';
    document.getElementById('top').innerHTML = `
      <div class="brand">${U.mark()}<div><b>RACE AS ONE</b><small>${esc(t('app.tag'))}</small></div></div>
      ${running ? '' : `<div class="sep"></div><div class="t2 mute" style="font-size:13px;font-style:italic">${esc(t('app.slogan'))}</div>`}
      <div class="meta">
        ${running ? '' : `<div><b>${esc(t('top.round'))}</b>${esc(t('top.event'))}</div><div class="ico">${U.icon('track')}<span><b>${esc(t('top.circuit'))}</b>${esc(t('top.len'))}</span></div>`}
        <div class="ico keep">
          ${running ? `<button class="iconbtn" id="pauseBtn" title="${esc(t(S.paused ? 'btn.resume' : 'btn.pause'))}" aria-label="${esc(t(S.paused ? 'btn.resume' : 'btn.pause'))}">${S.paused ? '▶' : '❚❚'}</button><button class="btn ctlbtn" id="endBtn">${esc(endArm > Date.now() ? '✓ ' + t('btn.end') + '?' : t('btn.end'))}</button>` : ''}
          <button class="iconbtn" id="fsBtn" aria-label="${esc(t('btn.full'))}">${U.icon('full')}</button>
          <button class="iconbtn" id="langBtn" aria-label="${esc(t('setup.lang'))}" style="font-weight:800">${settings.lang === 'en' ? 'ID' : 'EN'}</button>
          <button class="iconbtn" id="soundBtn" aria-label="${esc(t('setup.sound'))}">${U.icon(settings.sound ? 'sound' : 'mute')}</button>
        </div>
      </div>`;
    const q = id => document.getElementById(id);
    q('fsBtn').onclick = () => U.toggleFullscreen();
    q('langBtn').onclick = () => { settings.lang = settings.lang === 'en' ? 'id' : 'en'; I.setLang(settings.lang); saveSettings(); rerender(); };
    q('soundBtn').onclick = () => { settings.sound = !settings.sound; sound.init(); sound.setOn(settings.sound); saveSettings(); topbar(); };
    if (q('pauseBtn')) q('pauseBtn').onclick = () => { R.act(S, 'me', { type: 'host', cmd: S.paused ? 'resume' : 'pause' }); topbar(); };
    if (q('endBtn')) q('endBtn').onclick = () => { if (endArm > Date.now()) { R.act(S, 'me', { type: 'host', cmd: 'end' }); endArm = 0; } else { endArm = Date.now() + 3000; setTimeout(topbar, 3100); } topbar(); };
  }
  function rerender() { topbar(); if (view === 'hub') renderHub(); else if (view === 'game') renderGame(); else if (view === 'results') renderReport(); }

  // ------------------------------------------------------------ hub
  function renderHub() {
    stopGame(); view = 'hub';
    const segBtns = (name, vals, cur, lab) => `<div class="seg" data-set="${name}">${vals.map(v => `<button data-v="${esc(v)}" class="${String(v) === String(cur) ? 'on' : ''}">${esc(lab(v))}</button>`).join('')}</div>`;
    app.innerHTML = `<div class="hub">
      <nav class="nav" aria-label="main"><button class="on">${U.icon('hub')}${esc(t('nav.hub'))}</button>
        <button id="navRace" ${S && S.phase !== 'finished' ? '' : 'disabled style="opacity:.45"'}>${U.icon('flag')}${esc(t('nav.race'))}</button>
        <button id="navReport" ${lastResults ? '' : 'disabled style="opacity:.45"'}>${U.icon('report')}${esc(t('nav.report'))}</button></nav>
      <div class="hubmain">
        <div class="hero panel"><canvas id="hero"></canvas>
          <div class="title"><span class="slash"><h1>${esc(settings.team)}</h1></span><span class="spaced">${esc(t('hub.title'))}</span></div>
          <div class="panel countdown"><div class="spaced">${esc(t('setup.duration'))}</div><div class="v num">${String(settings.duration).padStart(2, '0')}:00</div><div class="u"><span>MIN</span><span>SEC</span></div></div>
          <div class="panel mission"><div class="spaced">${esc(t('mission.label'))}</div><h2>${esc(t('mission.title'))}</h2><p>${esc(t('mission.body'))}</p></div>
        </div>
        <div class="setup">
          <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('btn.solo'))}</h3></span></div><div class="bd">
            <div class="field"><label for="teamName">${esc(t('setup.team'))}</label><input class="input" id="teamName" maxlength="24" value="${esc(settings.team)}"></div>
            <div class="field"><label>${esc(t('setup.duration'))}</label>${segBtns('duration', [10, 15, 20, 30], settings.duration, v => v + ' ' + t('setup.min'))}</div>
            <div class="field"><label>${esc(t('setup.difficulty'))}</label>${segBtns('difficulty', ['easy', 'normal', 'hard'], settings.difficulty, v => t('diff.' + v))}</div>
            <div class="field"><label>${esc(t('setup.lang'))}</label>${segBtns('lang', ['en', 'id'], settings.lang, v => v === 'en' ? 'English' : 'Bahasa Indonesia')}</div>
            <div class="field"><label>${esc(t('setup.sound'))} · ${esc(t('setup.motion'))}</label><div style="display:flex;gap:8px">${segBtns('sound', [true, false], settings.sound, v => v ? t('v.on') : t('v.off'))}${segBtns('rm', [false, true], settings.rm, v => v ? '✓ ' + t('setup.motion').split(' ')[0] : t('v.off'))}</div></div>
            <button class="btn pri big" id="startBtn" style="width:100%;margin-top:6px">${esc(t('btn.solo'))}</button>
            <p class="dim" style="font-size:12.5px;margin:10px 0 0">${esc(t('solo.note'))}</p></div></div>
          <div class="panel mpcard"><div class="hd"><span class="slash sm"><h3>${esc(t('mp.title'))}</h3></span></div><div class="bd"><p>${esc(t('mp.body'))}</p><code>${esc(t('mp.server'))}</code></div></div>
        </div>
      </div>
      <div class="divstrip" aria-label="${esc(t('hub.divs'))}">${U.DIVS.map((d, i) => `<div class="divcard">${U.icon(d, U.DIVC[d])}<b>${esc(U.divName(d))}</b><small>${esc(t('divs.' + d))}</small><div class="bar"><i style="width:${20 + i * 4}%"></i></div><p>${esc(t('divb.' + d))}</p></div>`).join('')}</div>
    </div>`;
    app.querySelectorAll('[data-set]').forEach(sg => sg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const k = sg.dataset.set; let v = b.dataset.v; if (k === 'duration') v = +v; if (k === 'sound' || k === 'rm') v = v === 'true';
      settings[k] = v; saveSettings();
      if (k === 'lang') I.setLang(v);
      if (k === 'sound') { sound.init(); sound.setOn(v); }
      if (k === 'rm') document.documentElement.classList.toggle('rm', v);
      rerender();
    }));
    const tn = document.getElementById('teamName');
    tn.addEventListener('change', () => { settings.team = tn.value.trim().slice(0, 24) || 'Blue Racing Team'; saveSettings(); app.querySelector('.hero h1').textContent = settings.team; });
    document.getElementById('startBtn').onclick = () => { settings.team = tn.value.trim().slice(0, 24) || settings.team; saveSettings(); sound.init(); briefing(); };
    const nr = document.getElementById('navRace'); if (nr && !nr.disabled) nr.onclick = () => renderGame();
    const np = document.getElementById('navReport'); if (np && !np.disabled) np.onclick = () => renderReport();
    heroBc = new U.Broadcast(document.getElementById('hero'), { padTop: 0.16, padBottom: 0.04, shiftX: 0.06 }); heroBc.rm = settings.rm;
    let last = performance.now(), tt = 0;
    const loop = now => { if (view !== 'hub' || !heroBc) return; const dt = Math.min(0.1, (now - last) / 1000); last = now; tt += settings.rm ? 0 : dt; heroBc.set(U.demoView(tt)); heroBc.frame(dt); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ briefing
  function briefing() {
    const wrap = document.createElement('div'); wrap.className = 'modal';
    wrap.innerHTML = `<div class="mg" style="width:min(760px,100%)"><div class="spaced">${esc(t('brief.title'))}</div><h2 style="margin:6px 0 4px">${esc(t('brief.you'))} 50 ${esc(t('brief.roles'))}</h2>
      <p class="mute" style="margin:0 0 12px">${esc(t('solo.note'))}</p>
      <div style="display:grid;gap:8px">${U.DIVS.map(d => `<div class="stat" style="display:grid;grid-template-columns:34px 1fr;gap:10px;align-items:start">${U.icon(d, U.DIVC[d]).replace('<svg', '<svg width="30" height="30"')}<div><b style="font-size:16px">${esc(U.divName(d))}</b><div style="font-size:13px;color:var(--mute)">${esc(t('divb.' + d))}</div><div style="font-size:12px;color:var(--cyan);margin-top:3px">${esc(t('brief.depends'))}: ${esc(t('divd.' + d))}</div></div></div>`).join('')}</div>
      <button class="btn pri big" id="goBtn" style="width:100%;margin-top:14px">${esc(t('btn.confirm'))}</button></div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#goBtn').onclick = () => { wrap.remove(); startSession(); };
  }

  // ------------------------------------------------------------ session
  function startSession() {
    S = R.create({ mode: 'solo', duration: settings.duration, difficulty: settings.difficulty, teamName: settings.team, lang: settings.lang, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0 });
    R.addPlayer(S, 'me', settings.team); R.assignRoles(S);
    R.act(S, 'me', { type: 'host', cmd: 'start' });
    lastPhase = null; lastLights = 0; lastBanners = '';
    renderGame();
  }
  function stopGame() {
    if (raf) cancelAnimationFrame(raf); raf = null;
    if (bc) { bc.destroy(); bc = null; } if (heroBc) { heroBc.destroy(); heroBc = null; }
    if (mg) mg.close();
    sound.engine(0, false);
  }
  const now = () => S ? S.t : 0;
  function send(a) {
    if (!S) return;
    const r = R.act(S, 'me', a);
    if (a.type === 'control' && r && !r.ok) U.toast(t('ctl.' + a.key) + ' ✕', 'bad');
    uiUpdate(true);
  }

  function renderGame() {
    if (!S) return renderHub();
    stopGame(); view = 'game'; topbar();
    app.innerHTML = `<div class="solo2">
      <div class="stage"><canvas id="bc"></canvas><div class="hud" id="hud"></div></div>
      <div class="rightcol"><div class="panel tasks"><div class="hd"><span class="slash sm"><h3>${esc(t('lbl.tasks'))}</h3></span><span class="pill" id="phasePill" style="margin-left:auto"></span></div><div class="bd" id="tasklist"></div></div>
        <div class="panel" id="console"></div>
        <details class="panel fold"><summary><span class="slash sm"><h3>${esc(t('lbl.intel'))}</h3></span></summary><div class="bd" id="intel"></div></details>
        <details class="panel fold"><summary><span class="slash sm"><h3>${esc(t('lbl.comms'))}</h3></span></summary><div class="bd" id="log"></div></details></div></div>`;
    bc = new U.Broadcast(document.getElementById('bc'), { padTop: 0.1, padBottom: 0.1 }); bc.rm = settings.rm;
    const ctx = { send, now, solo: true, sound, openTask: T => mg.open(T), focusControl: k => cons.focusControl(k) };
    cons = new U.Console(document.getElementById('console'), ctx);
    tasks = new U.TaskList(document.getElementById('tasklist'), ctx);
    mg = new U.MiniGame(ctx);
    uiUpdate(true);
    let last = performance.now(), acc = 0;
    const loop = nowMs => {
      if (view !== 'game') return;
      const dt = Math.min(0.25, (nowMs - last) / 1000); last = nowMs;
      acc += dt;
      while (acc >= 0.1) { R.tick(S, 0.1); acc -= 0.1; }
      const v = R.viewFor(S, 'me');
      bc.set(v); bc.frame(dt); cons.frame(nowMs / 1000);
      if (nowMs - lastUi > 200) { lastUi = nowMs; uiUpdate(false, v); }
      if (S.phase === 'finished') { finish(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  function uiUpdate(force, v) {
    if (view !== 'game' || !S) return;
    v = v || R.viewFor(S, 'me');
    U.renderHUD(document.getElementById('hud'), v);
    cons.update(v, force);
    tasks.update(v);
    mg.sync(v);
    // urgent tasks open themselves: pit stop and sync
    const urgent = v.tasks.find(x => x.pitStop || x.kind === 'sync');
    if (urgent && mg.openId !== urgent.id) mg.open(urgent);
    document.getElementById('phasePill').textContent = t('phase.' + v.phase) + (v.phaseLeft != null ? ' · ' + U.fmtT(v.phaseLeft) : '');
    const intel = v.intel.slice(-6).reverse().map(i => `<div class="logline"><span class="t num">${U.fmtT(i.t)}</span><span class="divdot" style="background:${U.DIVC.data}"></span><span>${esc(U.logText({ key: 'intel_' + i.kind, p: i.p }))}</span></div>`).join('');
    const el = document.getElementById('intel'); const ih = intel || `<div class="empty">—</div>`; if (el.dataset.h !== ih) { el.innerHTML = ih; el.dataset.h = ih; }
    const log = S.log.slice(-10).reverse().filter(l => !/^intel_/.test(l.key)).map(l => `<div class="logline"><span class="t num">${U.fmtT(l.t)}</span><span class="divdot" style="background:${U.DIVC[l.div] || '#6d7ea8'}"></span><span>${esc(U.logText(l))}</span></div>`).join('');
    const lg = document.getElementById('log'); if (lg.dataset.h !== log) { lg.innerHTML = log; lg.dataset.h = log; }
    // sound cues
    sound.engine(v.speed || 0, v.phase === 'race' && !S.paused);
    if (v.phase !== lastPhase) { if (v.phase === 'race') sound.light(true); lastPhase = v.phase; topbar(); }
    if (v.phase === 'grid' && v.lights !== lastLights) { lastLights = v.lights; if (v.lights > 0 && v.lights <= 5) sound.light(false); }
    const bn = (v.banners || []).join(',');
    if (bn !== lastBanners) { if (bn.length > lastBanners.length) { sound.alert(); const nb = v.banners[v.banners.length - 1]; U.toast(t('ev.' + nb), 'bad'); } lastBanners = bn; }
  }

  function finish() {
    const r = S.results; r.raceStart = S.race0;
    lastResults = r; store.set('last', r);
    const hist = store.get('history', []); hist.unshift({ at: Date.now(), team: r.meta.team, pos: r.pos, total: r.total, dur: r.meta.duration, diff: r.meta.difficulty }); store.set('history', hist.slice(0, 12));
    sound.engine(0, false); if (r.pos <= 3) sound.win();
    stopGame(); renderReport();
  }

  function renderReport() {
    stopGame(); view = 'results'; topbar();
    const r = lastResults; if (!r) return renderHub();
    const hist = store.get('history', []);
    U.renderResults(app, r, { buttons: `<button class="btn pri" id="copyBtn">${esc(t('btn.copy'))}</button><button class="btn" id="copyJson">${esc(t('btn.copyjson'))}</button><button class="btn" id="hubBtn">${esc(t('btn.again'))}</button>` });
    const hp = document.createElement('div'); hp.className = 'panel'; hp.style.marginTop = '18px';
    hp.innerHTML = `<div class="hd"><span class="slash sm"><h3>${esc(t('res.history'))}</h3></span></div><div class="bd">${hist.length ? `<table class="classif">${hist.map(h => `<tr><td class="num">${new Date(h.at).toLocaleString()}</td><td>${esc(h.team)}</td><td>P${h.pos}</td><td>${h.total}/100</td><td>${h.dur} ${esc(t('setup.min'))} · ${esc(t('diff.' + h.diff))}</td></tr>`).join('')}</table>` : `<div class="empty">${esc(t('hist.empty'))}</div>`}</div>`;
    app.querySelector('.results').appendChild(hp);
    const copy = (txt, btn) => { const ok = () => { btn.textContent = t('btn.copied'); }; try { navigator.clipboard.writeText(txt).then(ok, () => fallbackCopy(txt, btn)); } catch (e) { fallbackCopy(txt, btn); } };
    document.getElementById('copyBtn').onclick = e => copy(U.reportText(r), e.currentTarget);
    document.getElementById('copyJson').onclick = e => copy(JSON.stringify(r, null, 1), e.currentTarget);
    document.getElementById('hubBtn').onclick = () => { S = null; renderHub(); };
    window.scrollTo(0, 0);
  }
  function fallbackCopy(txt, btn) {
    const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'width:100%;height:200px;margin-top:10px;font-size:12px;background:#050b1d;color:#eef3ff'; btn.parentNode.appendChild(ta); ta.select();
    try { document.execCommand('copy'); btn.textContent = t('btn.copied'); } catch (e) { /* user can copy manually */ }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden && S && view === 'game' && !S.paused && S.phase !== 'finished') { R.act(S, 'me', { type: 'host', cmd: 'pause' }); topbar(); } });
  window.__raoState = () => S; // debug/testing hook
  topbar(); renderHub();
})();
