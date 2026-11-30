/* RACE AS ONE — player phone screen (multiplayer). */
(function () {
  'use strict';
  const U = window.RAOUI, I = window.RAO_I18N, t = I.t, esc = U.esc;
  const app = document.getElementById('app'), top = document.getElementById('top');
  const qs = new URLSearchParams(location.search);
  // ?local=1 (several phone tabs in one browser for testing) keeps identity per tab
  const ST = (() => { try { return new URLSearchParams(location.search).has('local') ? sessionStorage : localStorage; } catch (e) { return null; } })();
  const store = { get(k, d) { try { const v = ST.getItem('rao.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { ST.setItem('rao.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
  const prefs = Object.assign({ name: '', lang: (navigator.language || '').startsWith('id') ? 'id' : 'en', sound: true }, store.get('player', {}));
  I.setLang(prefs.lang);
  const sound = new U.Sound(); sound.setOn(prefs.sound);
  let code = (qs.get('room') || '').toUpperCase().slice(0, 4), joined = null, v = null, mode = 'join', cons = null, tasks = null, mg = null, raf = null, sigTo = 'rc', lastHtml = {}, lastPhase = null, lastBanners = '', seenSig = new Set();
  const P2P = window.RAO_TRANSPORT === 'p2p' && window.RAOP2P;
  if (qs.get('k') && code) store.set('key.' + code, qs.get('k'));
  const stCb = on => { const d = document.getElementById('conn'); if (d) d.textContent = on ? '' : t('join.reconnect'); };
  let net = null, netCode = null;
  const pidFor = c => { let p = store.get('pid.' + c, null); if (!p) { p = 'p' + Math.random().toString(36).slice(2, 10); store.set('pid.' + c, p); } return p; };
  function ensureNet() {
    if (net && (!P2P || netCode === code)) return net;
    netCode = code;
    net = P2P ? window.RAOP2P.phoneClient(code, store.get('key.' + code, null), pidFor(code), onMsg, stCb) : window.RAONet(onMsg, stCb);
    return net;
  }
  const tok = c => store.get('tok.' + c, null);
  if (code && tok(code)) { doJoin(true); }

  // connection diagnostics shown under the join button (P2P builds)
  let joinT0 = 0;
  setInterval(() => {
    const el = document.getElementById('netinfo'); if (!el || !net || !net.diag) return;
    const d = net.diag(), w = d => ({ ok: 'OK', fail: t('net.fail'), nohost: t('net.nohost'), lib: t('net.lib'), '…': '…' }[d] || d);
    let txt = 'P2P: ' + w(d.p2p) + ' · Relay: ' + w(d.relay) + (d.broker ? ' (' + d.broker + ')' : '');
    if (!d.joined && joinT0 && Date.now() - joinT0 > 15000) txt += ' — ' + t('net.hint');
    el.textContent = txt;
  }, 1000);
  function doJoin(silent) {
    joinT0 = Date.now();
    ensureNet();
    if (P2P && !silent) { app.querySelector('#jf button.big') && (app.querySelector('#jf button.big').textContent = t('join.reconnect')); }
    net.hello(() => ({ t: 'join', code, name: prefs.name, pref: prefs.pref || null, token: tok(code) }));
    if (!silent) sound.init();
  }
  function onMsg(o) {
    if (o.t === 'joined') { joined = o; store.set('tok.' + o.code, o.token); return; }
    if (o.t === 'err') {
      if (o.code === 'no_room') { store.set('tok.' + code, null); net && !P2P && net.hello(() => ({ t: 'ping' })); mode = 'join'; renderJoin(t('join.bad')); }
      if (o.code === 'full') { net && !P2P && net.hello(() => ({ t: 'ping' })); renderJoin(t('join.full')); }
      if (o.code === 'kicked') { store.set('tok.' + code, null); net && !P2P && net.hello(() => ({ t: 'ping' })); mode = 'join'; renderJoin(''); }
      return;
    }
    if (o.t === 'res' && !o.ok && o.err) { /* stale action, ignore */ return; }
    if (o.t === 'view') {
      v = o.v; if (v.cfg && v.cfg.lang && !prefs.langSet) I.setLang(v.cfg.lang);
      const want = v.phase === 'lobby' ? 'wait' : v.phase === 'finished' ? 'results' : 'game';
      if (want !== mode) { mode = want; render(); } else update();
    }
  }
  function send(a) { if (net) net.send({ t: 'act', a }); }

  function topbar() {
    const me = v && v.me;
    top.innerHTML = `<div class="brand">${U.mark()}<div><b>RACE AS ONE</b><small>${esc(me ? me.name : t('app.tag'))}</small></div></div>
      <div class="meta"><div class="ico keep"><span id="conn" class="pill warn" style="border:0"></span>${code && joined ? `<span class="pill">${esc(code)}</span>` : ''}<button class="iconbtn" id="fsb" aria-label="${esc(t('btn.full'))}">${U.icon('full')}</button><button class="iconbtn" id="lang" style="font-weight:800">${I.getLang() === 'en' ? 'ID' : 'EN'}</button><button class="iconbtn" id="snd" aria-label="${esc(t('setup.sound'))}">${U.icon(sound.on ? 'sound' : 'mute')}</button></div></div>`;
    document.getElementById('lang').onclick = () => { prefs.lang = I.getLang() === 'en' ? 'id' : 'en'; prefs.langSet = true; I.setLang(prefs.lang); store.set('player', prefs); render(); };
    document.getElementById('fsb').onclick = () => U.toggleFullscreen();
    document.getElementById('snd').onclick = () => { sound.init(); sound.setOn(!sound.on); prefs.sound = sound.on; store.set('player', prefs); topbar(); };
  }
  function render() { if (raf) cancelAnimationFrame(raf); raf = null; if (mg) mg.close(); topbar(); if (mode === 'join') renderJoin(); else if (mode === 'wait') renderWait(); else if (mode === 'game') renderGame(); else renderRes(); }

  // ------------------------------------------------------------ join
  function renderJoin(msg) {
    topbar();
    app.innerHTML = `<div class="join"><div class="panel"><div class="hd"><span class="slash"><h2 style="font-size:28px">${esc(t('join.title'))}</h2></span></div><div class="bd">
      ${msg ? `<p class="pill bad" style="white-space:normal">${esc(msg)}</p>` : ''}
      <form id="jf"><div class="field"><label for="code">${esc(t('join.code'))}</label><input class="input" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code)}" style="font-size:28px;letter-spacing:.3em;text-transform:uppercase;font-weight:800" required></div>
      <div class="field"><label for="nm">${esc(t('lbl.name'))}</label><input class="input" id="nm" maxlength="18" value="${esc(prefs.name)}" required></div>
      <div class="field"><label>${esc(t('lbl.prefer'))}</label><div class="seg" id="pref" style="flex-wrap:wrap">${[''].concat(U.DIVS).map(d => `<button type="button" data-d="${d}" class="${(prefs.pref || '') === d ? 'on' : ''}">${esc(d ? U.divName(d).split(' ')[0] : t('lbl.any'))}</button>`).join('')}</div></div>
      <button class="btn pri big" style="width:100%">${esc(t('btn.join'))}</button></form><p class="dim" id="netinfo" style="font-size:12.5px;margin:10px 0 0"></p></div></div>
      <p class="dim" style="font-size:12.5px;text-align:center">${esc(t('app.slogan'))}</p></div>`;
    document.getElementById('pref').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.pref = b.dataset.d || null; store.set('player', prefs); document.querySelectorAll('#pref button').forEach(x => x.classList.toggle('on', x === b)); };
    document.getElementById('jf').onsubmit = e => { e.preventDefault(); code = document.getElementById('code').value.trim().toUpperCase(); prefs.name = document.getElementById('nm').value.trim().slice(0, 18) || 'Player'; store.set('player', prefs); doJoin(false); };
  }

  // ------------------------------------------------------------ waiting room + briefing
  function renderWait() {
    topbar();
    app.innerHTML = `<div class="join" style="max-width:640px"><div class="panel"><div class="bd" style="padding-top:16px"><div class="spaced">${esc(t('brief.title'))}</div><h2 style="margin:6px 0">${esc(v.me ? v.me.name : '')}</h2><p class="mute">${esc(t('join.wait'))}</p><p class="dim" id="netinfo" style="font-size:12.5px"></p><div id="brief"></div></div></div></div>`;
    update();
  }
  function briefHtml() {
    const me = v.me || { divs: [], roles: [] };
    return `<p style="margin:10px 0 8px"><b>${esc(t('brief.you'))} ${me.roles.length} ${esc(t('brief.roles'))}</b></p>` + me.divs.map(d => `<div class="stat" style="margin-bottom:8px;display:grid;grid-template-columns:34px 1fr;gap:10px">${U.icon(d, U.DIVC[d]).replace('<svg', '<svg width="30" height="30"')}<div><b style="font-size:16px">${esc(U.divName(d))}</b><div class="mute" style="font-size:13px">${esc(t('divb.' + d))}</div><div style="font-size:12px;color:var(--cyan);margin:3px 0">${esc(t('brief.depends'))}: ${esc(t('divd.' + d))}</div><div style="display:flex;flex-wrap:wrap;gap:4px">${me.roles.filter(r => r.startsWith(d + '.')).map(r => `<span class="pill">${esc(U.roleName(r))}</span>`).join('')}</div></div></div>`).join('');
  }

  // ------------------------------------------------------------ game
  function renderGame() {
    topbar();
    app.innerHTML = `<div class="pmain">
      <div id="pst"></div>
      <div class="panel tasks"><div class="hd"><span class="slash sm"><h3>${esc(t('lbl.tasks'))}</h3></span><span class="pill" id="phasePill" style="margin-left:auto"></span></div><div class="bd" id="tasklist"></div></div>
      <div class="panel" id="console"></div>
      <details class="panel fold" id="radioBox"><summary><span class="slash sm"><h3>${esc(t('lbl.radio'))}</h3></span><span id="radioBadge"></span></summary><div class="bd" id="comms"></div></details>
      <details class="panel fold"><summary><span class="slash sm"><h3>${esc(t('lbl.intel'))}</h3></span><span id="intelBadge" class="dim" style="font-size:12px"></span></summary><div class="bd" id="intel"></div></details></div>`;
    const ctx = { send, now: () => (net ? net.now() : 0), solo: false, sound, openTask: T => mg.open(T), focusControl: k => cons.focusControl(k) };
    cons = new U.Console(document.getElementById('console'), ctx);
    tasks = new U.TaskList(document.getElementById('tasklist'), ctx);
    mg = new U.MiniGame(ctx);
    document.getElementById('comms').addEventListener('change', e => { if (e.target.id === 'sigTo') { sigTo = e.target.value; } });
    document.getElementById('comms').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.sig) { send({ type: 'signal', to: sigTo, code: b.dataset.sig }); sound.radio(); U.toast(t('fb.sent') + ': ' + t('sig.' + b.dataset.sig) + ' → ' + U.divName(sigTo)); }
      if (b.dataset.ack) { send({ type: 'ack_signal', id: b.dataset.ack }); }
    });
    const loop = now => { if (mode !== 'game') return; cons.frame(now / 1000); tasks.update(v); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    update();
  }
  function update() {
    if (!v) return;
    if (mode === 'wait') { const b = document.getElementById('brief'); const h = briefHtml(); if (b && lastHtml.brief !== h) { b.innerHTML = h; lastHtml.brief = h; } return; }
    if (mode !== 'game' || !cons) return;
    const pst = document.getElementById('pst');
    const banners = (v.banners || []).map(b => `<span class="pill warn">${esc(t('ev.' + b))}</span>`).join(' ') + (v.finalLap && v.phase === 'race' ? ` <span class="pill" style="background:var(--blue)">${esc(t('log.final_lap'))}</span>` : '') + (v.paused ? ` <span class="pill">${esc(t('lbl.paused'))}</span>` : '') + (v.commsDown ? ` <span class="pill bad">${esc(t('sig.down'))}</span>` : '');
    const ps = `<div class="pstatus" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat"><small>${esc(t('lbl.pos'))}</small><b>${v.phase === 'race' ? 'P' + v.pos : '—'}</b></div><div class="stat"><small>${esc(t('lbl.lap'))}</small><b>${v.phase === 'race' ? Math.min(v.lap, v.laps) + '/' + v.laps : '—'}</b></div><div class="stat"><small>${esc(t('lbl.time'))}</small><b>${v.phase === 'race' ? U.fmtT(v.raceT) : U.fmtT(v.phaseLeft || 0)}</b></div></div>${banners ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${banners}</div>` : ''}`;
    if (lastHtml.pst !== ps) { pst.innerHTML = ps; lastHtml.pst = ps; }
    document.getElementById('phasePill').textContent = t('phase.' + v.phase);
    cons.update(v); tasks.update(v); mg.sync(v);
    const urgent = (v.tasks || []).find(x => x.pitStop || x.kind === 'sync');
    if (urgent && mg.openId !== urgent.id) mg.open(urgent);
    // comms
    const myDivs = v.me ? v.me.divs : [];
    const sigs = (v.signals || []).slice(-6).reverse().map(s => {
      const mine = s.from === (v.me && v.me.id), canAck = !mine && myDivs.includes(s.to) && s.needAck && !s.acked;
      if (!mine && !seenSig.has(s.id)) { seenSig.add(s.id); if (seenSig.size > 1) sound.radio(); }
      return `<div class="sigline"><span class="divdot" style="background:${U.DIVC[s.fromDiv]}"></span><span><b>${esc(s.name)}</b> <span class="dim">${esc(U.divName(s.fromDiv).split(' ')[0])} → ${esc(U.divName(s.to).split(' ')[0])}</span>: ${esc(t('sig.' + s.code))}${s.acked ? ` <span class="dim">✓ ${esc(t('sig.acked'))}</span>` : ''}</span>${canAck ? `<button class="btn" data-ack="${esc(s.id)}">${esc(t('sig.ack'))} ✓</button>` : ''}</div>`;
    }).join('');
    const pending = (v.signals || []).filter(s => s.from !== (v.me && v.me.id) && myDivs.includes(s.to) && s.needAck && !s.acked).length;
    const rb = document.getElementById('radioBadge'); if (rb) rb.innerHTML = pending ? `<span class="badge">${pending} ${esc(t('lbl.pending'))}</span>` : '';
    const ib = document.getElementById('intelBadge'); if (ib) ib.textContent = (v.intel || []).length ? String((v.intel || []).length) : '';
    if (pending && !lastHtml.autoOpened) { lastHtml.autoOpened = true; const box = document.getElementById('radioBox'); if (box) box.open = true; }
    if (!pending) lastHtml.autoOpened = false;
    const ch = `<div class="sigsel"><label class="dim" for="sigTo" style="font-size:12.5px">${esc(t('lbl.send'))}</label><select id="sigTo">${U.DIVS.map(d => `<option value="${d}" ${sigTo === d ? 'selected' : ''}>${esc(U.divName(d))}</option>`).join('')}</select></div>
      <div class="sigrow">${['ready', 'help', 'problem', 'copy', 'box', 'push', 'conserve', 'wait'].map(c => `<button class="btn" data-sig="${c}" ${v.commsDown ? 'disabled' : ''}>${esc(t('sig.' + c))}</button>`).join('')}</div>${v.commsDown ? `<p class="pill bad">${esc(t('sig.down'))}</p>` : ''}${sigs}`;
    const ce = document.getElementById('comms'); if (lastHtml.comms !== ch && !(document.activeElement && document.activeElement.id === 'sigTo')) { ce.innerHTML = ch; lastHtml.comms = ch; }
    const ih = (v.intel || []).slice(-5).reverse().map(i => `<div class="logline"><span class="t num">${U.fmtT(i.t)}</span><span class="divdot" style="background:${U.DIVC.data}"></span><span>${esc(U.logText({ key: 'intel_' + i.kind, p: i.p }))}</span></div>`).join('') || `<div class="empty">—</div>`;
    const ie = document.getElementById('intel'); if (lastHtml.intel !== ih) { ie.innerHTML = ih; lastHtml.intel = ih; }
    if (v.phase !== lastPhase) { if (v.phase === 'race') sound.light(true); lastPhase = v.phase; }
    const bn = (v.banners || []).join(','); if (bn !== lastBanners) { if (bn.length > lastBanners.length) { sound.alert(); try { navigator.vibrate && navigator.vibrate(200); } catch (e) { /* ignore */ } } lastBanners = bn; }
  }

  // ------------------------------------------------------------ results
  function renderRes() {
    topbar();
    if (!v.results) return;
    U.renderResults(app, v.results, {});
  }
  topbar(); if (!(code && tok(code))) renderJoin();
})();
