/* RACE AS ONE — host / projector screen (multiplayer). */
(function () {
  'use strict';
  const U = window.RAOUI, I = window.RAO_I18N, t = I.t, esc = U.esc;
  const app = document.getElementById('app'), top = document.getElementById('top');
  const qs = new URLSearchParams(location.search);
  const screenOnly = location.pathname === '/screen' || qs.get('view') === 'screen';
  const store = { get(k, d) { try { const v = localStorage.getItem('rao.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('rao.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
  const P2P = window.RAO_TRANSPORT === 'p2p' && window.RAOP2P;
  const cfg = Object.assign({ teamName: 'Blue Racing Team', duration: 10, difficulty: 'normal', lang: window.RAO_DEFAULT_LANG || 'en', assist: false }, store.get('hostcfg', {}));
  I.setLang(cfg.lang);
  const sound = new U.Sound(); sound.setOn(store.get('hostsound', true));
  let room = null, mode = 'setup', v = null, bc = null, raf = null, side = true, lan = [], joinBase = location.origin, lastPhase = null, lastBanners = '', lastLights = 0, lastHtml = {};
  const net = (P2P ? window.RAOP2P.hostServer : window.RAONet)(onMsg, on => { const d = document.getElementById('conn'); if (d) d.textContent = on ? '' : t('join.reconnect'); });
  if (screenOnly && qs.get('room')) net.hello(() => ({ t: 'screen_attach', code: qs.get('room') }));
  else { const saved = store.get('hostroom', null); if (saved) net.hello(() => ({ t: 'host_attach', code: saved.code, hostKey: saved.hostKey })); }
  if (!P2P) fetch('/api/info').then(r => r.json()).then(info => { lan = info.lan || []; if (/^(localhost|127\.)/.test(location.hostname) && lan[0]) joinBase = 'http://' + lan[0] + ':' + info.port; if (mode === 'lobby') renderLobby(); }).catch(() => {});

  function onMsg(o) {
    if (o.t === 'room') { room = { code: o.code, hostKey: o.hostKey, joinUrl: o.joinUrl }; if (o.hostKey) store.set('hostroom', room); return; }
    if (o.t === 'err') { if (o.code === 'no_room' || o.code === 'bad_key') { store.set('hostroom', null); net.hello(() => ({ t: 'ping' })); room = null; mode = 'setup'; renderSetup(); } return; }
    if (o.t === 'screen') {
      v = o.v; if (v.cfgFull) { I.setLang(v.cfgFull.lang); }
      const want = v.phase === 'lobby' ? 'lobby' : v.phase === 'finished' ? 'results' : 'live';
      if (want !== mode) { mode = want; render(); } else if (mode === 'lobby') updateLobby(); else if (mode === 'live') updateLive();
    }
  }
  const host = (cmd, extra) => { if (!room || !room.hostKey) return; net.send(Object.assign({ t: 'host', cmd }, extra || {})); };

  function topbar() {
    top.innerHTML = `<div class="brand">${U.mark()}<div><b>RACE AS ONE</b><small>${esc(t('app.tag'))}</small></div></div><div class="sep"></div><div class="t2 mute" style="font-size:13px;font-style:italic">${esc(t('app.slogan'))}</div>
      <div class="meta"><div><b>${esc(t('top.round'))}</b>${esc(t('top.event'))}</div><div class="ico">${U.icon('track')}<span><b>${esc(t('top.circuit'))}</b>${esc(t('top.len'))}</span></div>
      <div class="ico keep"><span id="conn" class="pill warn" style="border:0"></span>${room ? `<span class="pill">${esc(t('lbl.code'))} <b>${esc(room.code)}</b></span>` : ''}<button class="iconbtn" id="snd" aria-label="${esc(t('setup.sound'))}">${U.icon(sound.on ? 'sound' : 'mute')}</button><button class="iconbtn" id="fs" aria-label="fullscreen">${U.icon('full')}</button></div></div>`;
    document.getElementById('snd').onclick = () => { sound.init(); sound.setOn(!sound.on); store.set('hostsound', sound.on); topbar(); };
    document.getElementById('fs').onclick = () => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (e) { /* not allowed */ } };
  }
  function render() { stopLive(); topbar(); if (mode === 'setup') renderSetup(); else if (mode === 'lobby') renderLobby(); else if (mode === 'live') renderLive(); else renderResultsView(); }

  // ------------------------------------------------------------ setup
  function segBtns(name, vals, cur, lab) { return `<div class="seg" data-set="${name}">${vals.map(x => `<button data-v="${esc(x)}" class="${String(x) === String(cur) ? 'on' : ''}">${esc(lab(x))}</button>`).join('')}</div>`; }
  function cfgFields() {
    return `<div class="field"><label for="tn">${esc(t('setup.team'))}</label><input class="input" id="tn" maxlength="24" value="${esc(cfg.teamName)}"></div>
      <div class="field"><label>${esc(t('setup.duration'))}</label>${segBtns('duration', [10, 15, 20, 30], cfg.duration, x => x + ' ' + t('setup.min'))}</div>
      <div class="field"><label>${esc(t('setup.difficulty'))}</label>${segBtns('difficulty', ['easy', 'normal', 'hard'], cfg.difficulty, x => t('diff.' + x))}</div>
      <div class="field"><label>${esc(t('setup.lang'))}</label>${segBtns('lang', ['en', 'id'], cfg.lang, x => x === 'en' ? 'English' : 'Bahasa Indonesia')}</div>
      <div class="field"><label>${esc(t('host.assist'))}</label>${segBtns('assist', [false, true], cfg.assist, x => x ? t('v.on') : t('v.off'))}<small class="dim">${esc(t('host.assistd'))}</small></div>`;
  }
  function bindCfg(onChange) {
    app.querySelectorAll('[data-set]').forEach(sg => sg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = sg.dataset.set; let x = b.dataset.v; if (k === 'duration') x = +x; if (k === 'assist') x = x === 'true'; cfg[k] = x; if (k === 'lang') I.setLang(x); store.set('hostcfg', cfg); onChange(); }));
    const tn = document.getElementById('tn'); if (tn) tn.addEventListener('change', () => { cfg.teamName = tn.value.trim().slice(0, 24) || 'Blue Racing Team'; store.set('hostcfg', cfg); onChange(true); });
  }
  function renderSetup() {
    topbar();
    if (screenOnly) { app.innerHTML = `<div class="join"><div class="panel"><div class="bd" style="padding:20px">${esc(t('join.bad'))}</div></div></div>`; return; }
    app.innerHTML = `<div class="lobby"><div class="panel"><div class="hd"><span class="slash"><h2 style="font-size:26px">${esc(t('host.title'))}</h2></span></div><div class="bd">${cfgFields()}<button class="btn pri big" id="create" style="width:100%">${esc(t('btn.create'))}</button><p class="dim" style="font-size:12.5px">${esc(t('host.notice'))}</p>${P2P ? `<div class="resbtns" style="margin-top:4px"><a class="btn" href="../">← ${esc(t('host.menu'))}</a><a class="btn" href="solo.html">${esc(t('btn.solo'))}</a></div>` : ''}</div></div>
      <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('hub.divs'))}</h3></span></div><div class="bd" style="display:grid;gap:8px">${U.DIVS.map(d => `<div class="stat" style="display:grid;grid-template-columns:34px 1fr;gap:10px">${U.icon(d, U.DIVC[d]).replace('<svg', '<svg width="30" height="30"')}<div><b>${esc(U.divName(d))}</b><div class="mute" style="font-size:13px">${esc(t('divb.' + d))}</div></div></div>`).join('')}</div></div></div>`;
    bindCfg(() => renderSetup());
    document.getElementById('create').onclick = () => { sound.init(); net.hello(() => room ? { t: 'host_attach', code: room.code, hostKey: room.hostKey } : { t: 'ping' }); net.send({ t: 'host_create', cfg }); };
  }

  // ------------------------------------------------------------ lobby
  function joinUrl() { return room && room.joinUrl ? room.joinUrl : joinBase + '/play?room=' + (room ? room.code : ''); }
  function renderLobby() {
    topbar();
    if (!v) return;
    Object.assign(cfg, v.cfgFull || {});
    app.innerHTML = `<div class="lobby">
      <div class="panel"><div class="bd" style="padding:20px;display:grid;gap:14px">
        <div class="spaced">${esc(t('join.title'))}</div>
        <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"><div class="qr"><canvas id="qr"></canvas></div><div><div class="spaced">${esc(t('lbl.code'))}</div><div class="codebig">${esc(v.code)}</div><div class="mute" style="font-size:15px;overflow-wrap:anywhere">${esc(joinUrl().replace(/^https?:\/\//, ''))}</div>
        ${lan.length > 1 ? `<select class="input" id="ipSel" style="margin-top:8px">${lan.map(ip => `<option ${joinBase.includes(ip) ? 'selected' : ''}>${esc(ip)}</option>`).join('')}</select>` : ''}</div></div>
        ${v.net ? `<div class="mute" style="font-size:13px" id="netst"></div>` : ''}
        ${screenOnly ? '' : cfgFields()}
      </div></div>
      <div class="panel"><div class="hd"><span class="slash sm"><h3>${esc(t('host.lobby'))}</h3></span><span class="pill" id="pcount" style="margin-left:auto"></span></div><div class="bd">
        <div class="plist" id="plist"></div>
        ${screenOnly ? '' : `<div class="resbtns"><button class="btn" id="auto">${esc(t('btn.auto'))}</button><button class="btn" id="rand">${esc(t('btn.random'))}</button><button class="btn pri big" id="start">${esc(t('btn.start'))}</button></div><p class="dim" style="font-size:12.5px">${esc(t('host.scale'))}</p>`}
      </div></div></div>`;
    try { window.RAO_QR.draw(document.getElementById('qr'), joinUrl(), 8); } catch (e) { /* too long */ }
    const ip = document.getElementById('ipSel'); if (ip) ip.onchange = () => { joinBase = 'http://' + ip.value + ':' + location.port; renderLobby(); };
    if (!screenOnly) {
      bindCfg(() => { host('config', { cfg }); });
      document.getElementById('auto').onclick = () => host('assign', { mode: 'auto' });
      document.getElementById('rand').onclick = () => host('assign', { mode: 'random' });
      document.getElementById('start').onclick = () => { sound.init(); host('start'); };
      document.getElementById('plist').addEventListener('change', e => { const s = e.target.closest('select[data-p]'); if (s) host('setdiv', { player: s.dataset.p, div: s.value }); });
    }
    updateLobby();
  }
  function updateLobby() {
    const ns = document.getElementById('netst'); if (ns && v.net) ns.textContent = 'P2P: ' + (v.net.p2p || '…') + ' · Relay: ' + (v.net.relays || '…') + ' · ' + t('host.keepopen');
    const pl = document.getElementById('plist'); if (!pl || !v) return;
    const ps = v.players || [];
    document.getElementById('pcount').textContent = ps.length + ' / 50';
    const html = ps.length ? ps.map(p => `<div class="pcard"><span class="divdot" style="background:${p.on ? '#3ddc97' : '#ff5a6a'}"></span><span><b>${esc(p.name)}</b><br><small class="dim">${esc(p.divs.map(U.divName).join(', ') || '—')} · ${p.n} ${esc(t('brief.roles'))}</small></span>${screenOnly ? '' : `<select data-p="${esc(p.id)}" aria-label="${esc(t('host.assign'))}">${U.DIVS.map(d => `<option value="${d}" ${p.divs[0] === d ? 'selected' : ''}>${esc(U.divName(d))}</option>`).join('')}</select>`}</div>`).join('') : `<div class="empty">${esc(t('host.noplayers'))}</div>`;
    if (lastHtml.pl !== html && !(document.activeElement && document.activeElement.tagName === 'SELECT')) { pl.innerHTML = html; lastHtml.pl = html; }
    const st = document.getElementById('start'); if (st) st.disabled = !ps.length;
  }

  // ------------------------------------------------------------ live main screen
  function stopLive() { if (raf) cancelAnimationFrame(raf); raf = null; if (bc) { bc.destroy(); bc = null; } sound.engine(0, false); }
  function renderLive() {
    topbar();
    app.innerHTML = `<div class="screenwrap" style="top:66px"><div class="stage"><canvas id="bc"></canvas><div class="hud" id="hud"></div></div><aside class="side ${side ? '' : 'hidden'}"><div id="ctlbox"></div><div id="side"></div></aside></div>
      ${screenOnly ? '' : `<button class="btn fab hidden" id="fab">${esc(t('btn.controls'))}</button>`}`;
    if (!screenOnly) document.getElementById('ctlbox').innerHTML = `<div class="panel"><div class="bd hostctl" style="padding-top:12px"><button class="btn" id="pause"></button><select id="evSel" aria-label="${esc(t('host.incident'))}">${['rain', 'overheat', 'tyre_deg', 'fuel', 'brakes', 'pit_equip', 'attack', 'yellow', 'safety_car', 'electrical', 'comms', 'undercut'].map(e => `<option value="${e}">${esc(t('ev.' + e))}</option>`).join('')}</select><button class="btn" id="trig">${esc(t('btn.trigger'))}</button><button class="btn" id="skip">${esc(t('btn.skip'))}</button><button class="btn warn" id="end">${esc(t('btn.end'))}</button><button class="btn" id="sideBtn">${esc(t('btn.screen'))}</button></div></div>`;
    if (screenOnly) { document.querySelector('.side').classList.add('hidden'); document.querySelector('.screenwrap').style.gridTemplateColumns = 'minmax(0,1fr)'; }
    bc = new U.Broadcast(document.getElementById('bc'), { padTop: 0.08, padBottom: 0.1 });
    if (!screenOnly) {
      document.getElementById('pause').onclick = () => host(v && v.paused ? 'resume' : 'pause');
      document.getElementById('trig').onclick = () => host('trigger', { event: document.getElementById('evSel').value });
      document.getElementById('skip').onclick = () => host('skip');
      let arm = 0; const endB = document.getElementById('end');
      endB.onclick = () => { if (arm > Date.now()) host('end'); else { arm = Date.now() + 3000; endB.textContent = '✓ ' + t('btn.end') + '?'; setTimeout(() => { endB.textContent = t('btn.end'); }, 3000); } };
      const toggle = () => { side = !side; document.querySelector('.side').classList.toggle('hidden', !side); document.getElementById('fab').classList.toggle('hidden', side); document.querySelector('.screenwrap').style.gridTemplateColumns = side ? '' : 'minmax(0,1fr)'; };
      document.getElementById('sideBtn').onclick = toggle; document.getElementById('fab').onclick = toggle;
      if (!side) { side = true; toggle(); }
    }
    let last = performance.now();
    const loop = now => { if (mode !== 'live') return; const dt = Math.min(0.1, (now - last) / 1000); last = now; if (net.last) { bc.set(extrapolate(net.last)); } bc.frame(dt); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    updateLive();
  }
  // move bikes smoothly between 5 Hz snapshots
  function extrapolate(view) {
    if (view.phase !== 'race' || view.paused) return view;
    const dt = (performance.now() - net.recvAt) / 1000; if (dt > 0.6) return view;
    if (!view._prev) return view;
    return Object.assign({}, view, { teams: view.teams.map(tm => { const p = view._prev[tm.id]; if (p == null) return tm; const rate = (tm.d - p) / 0.2; return Object.assign({}, tm, { d: tm.d + rate * dt }); }) });
  }
  let prevD = {};
  function updateLive() {
    if (!v) return;
    v._prev = prevD; prevD = {}; v.teams.forEach(tm => { prevD[tm.id] = tm.d; });
    const hud = document.getElementById('hud'); if (!hud) return;
    const syncTR = (v.syncs || []).map(s => `<div class="box" style="border-color:#3ddc97"><small>${esc(t('sync.' + s.label))}</small><b>${s.hits}/${s.n}</b></div>`).join('');
    U.renderHUD(hud, v, { extraTR: syncTR, noInd: side && !screenOnly });
    const sideEl = document.getElementById('side');
    if (sideEl && side) {
      const T = v.team || {};
      const ready = v.phase === 'prep' ? `<div class="panel"><div class="bd" style="padding-top:12px"><div class="spaced">${esc(t('lbl.ready'))}</div><div class="readyrow">${U.DIVS.map(d => `<div class="${v.divReady[d] ? 'ok' : ''}">${esc(U.divName(d).split(' ')[0])}</div>`).join('')}</div>${v.locked ? `<span class="pill good">${esc(t('lbl.locked'))}</span>` : ''}</div></div>` : '';
      const load = T.divLoad || {};
      const ind = (k, x) => `<div class="stat"><small>${esc(t(k))}</small><b>${x == null ? '—' : x + '%'}</b></div>`;
      const html = `${ready}<div class="cgrid" style="grid-template-columns:repeat(3,minmax(0,1fr))">${ind('lbl.teamsync', T.sync)}${ind('lbl.handover', T.handover)}${ind('lbl.taskrate', T.tasks)}</div><div class="panel"><div class="bd" style="padding-top:12px"><div class="spaced" style="margin-bottom:8px">${esc(t('host.load'))}</div>${U.DIVS.map(d => `<div class="divrow" style="grid-template-columns:120px 1fr auto"><span style="display:flex;gap:6px;align-items:center">${U.icon(d, U.DIVC[d]).replace('<svg', '<svg width="16" height="16"')}${esc(U.divName(d).split(' ')[0])}</span><div class="bar"><i style="width:${Math.min(100, (load[d] || 0) * 12)}%"></i></div><b class="num">${load[d] || 0}</b></div>`).join('')}</div></div>
        <div class="panel"><div class="bd" style="padding-top:12px"><div class="spaced" style="margin-bottom:6px">${esc(t('lbl.comms'))}</div>${(v.log || []).slice().reverse().map(l => `<div class="logline"><span class="t num">${U.fmtT(l.t)}</span><span class="divdot" style="background:${U.DIVC[l.div] || '#6d7ea8'}"></span><span>${esc(U.logText(l))}</span></div>`).join('')}</div></div>
        <div class="panel"><div class="bd" style="padding-top:12px"><div class="spaced" style="margin-bottom:6px">${esc(t('lbl.players'))} · ${(v.players || []).filter(p => p.on).length}/${(v.players || []).length}</div>${(v.players || []).map(p => `<div class="logline" style="grid-template-columns:auto 1fr auto"><span class="divdot" style="background:${p.on ? '#3ddc97' : '#ff5a6a'}"></span><span>${esc(p.name)}</span><small class="dim">${esc(p.divs.map(d => U.divName(d).split(' ')[0]).join('/'))}</small></div>`).join('')}</div></div>`;
      if (lastHtml.side !== html) { sideEl.innerHTML = html; lastHtml.side = html; }
    }
    const pb = document.getElementById('pause'); if (pb) pb.textContent = v.paused ? t('btn.resume') : t('btn.pause');
    // sound cues
    sound.engine(v.speed || 0, v.phase === 'race' && !v.paused);
    if (v.phase !== lastPhase) { if (v.phase === 'race') sound.light(true); lastPhase = v.phase; }
    if (v.phase === 'grid' && v.lights !== lastLights) { lastLights = v.lights; if (v.lights > 0 && v.lights <= 5) sound.light(false); }
    const bn = (v.banners || []).join(','); if (bn !== lastBanners) { if (bn.length > lastBanners.length) sound.alert(); lastBanners = bn; }
  }

  // ------------------------------------------------------------ results
  function renderResultsView() {
    topbar();
    const r = v && v.results; if (!r) return;
    sound.engine(0, false); if (r.pos <= 3) sound.win();
    U.renderResults(app, r, { buttons: screenOnly ? '' : `${P2P ? `<button class="btn pri" id="jsonDl">${esc(t('btn.json'))}</button>` : `<a class="btn pri" href="/api/report/${esc(room.code)}?key=${esc(room.hostKey)}" download>${esc(t('btn.json'))}</a>`}<button class="btn" id="txt">${esc(t('btn.download'))} (.txt)</button><button class="btn" id="prt">${esc(t('btn.print'))}</button><button class="btn" id="again">${esc(t('host.again'))}</button>` });
    if (screenOnly) return;
    document.getElementById('txt').onclick = () => { const blob = new Blob([U.reportText(r)], { type: 'text/plain' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'race-as-one-' + room.code + '.txt'; a.click(); };
    document.getElementById('prt').onclick = () => window.print();
    const jd = document.getElementById('jsonDl'); if (jd) jd.onclick = () => { const blob = new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'race-as-one-' + room.code + '.json'; a.click(); };
    document.getElementById('again').onclick = () => host('reset');
    try { const hist = store.get('hosthistory', []); if (!hist.some(h => h.at === r.meta.at)) { hist.unshift({ at: r.meta.at, team: r.meta.team, pos: r.pos, total: r.total, players: r.meta.players }); store.set('hosthistory', hist.slice(0, 20)); } } catch (e) { /* ignore */ }
  }
  topbar(); renderSetup();
})();
