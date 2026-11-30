/* RACE AS ONE — serverless multiplayer for static hosting (GitHub Pages).
   The host browser runs the authoritative engine. Phones connect directly over WebRTC (PeerJS),
   with a relay over public MQTT brokers as fallback (same approach as Trail Summit).
   Exposes shims with the same API as the WebSocket client (net.js), so the host and player apps
   work unchanged against either transport. */
(function (root) {
  'use strict';
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const PREFIX = 'raceasone-';
  const QS = new URLSearchParams(location.search);
  const LOCAL = QS.has('local'); // same-device testing with BroadcastChannel
  const topic = (room, key) => 'raceasone/v1/' + room + '-' + key;
  const dec = p => { try { return JSON.parse(typeof p === 'string' ? p : new TextDecoder().decode(p)); } catch (e) { return null; } };
  function whenMqtt(cb) { if (typeof mqtt !== 'undefined') return cb(); let n = 0; const iv = setInterval(() => { if (typeof mqtt !== 'undefined') { clearInterval(iv); cb(); } else if (++n > 60) clearInterval(iv); }, 250); }
  function mConn(url, subs, onMsg, onState) {
    const r = { url, ready: false, cl: null, err: '' };
    try {
      r.cl = mqtt.connect(url, { clientId: 'rao_' + Math.random().toString(36).slice(2, 12), clean: true, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 8000, protocolVersion: 4 });
      r.cl.on('connect', () => { r.ready = true; r.err = ''; subs.forEach(t => r.cl.subscribe(t, { qos: 0 })); onState(); });
      r.cl.on('message', (t, p) => { const d = dec(p); if (d) onMsg(t, d); });
      r.cl.on('close', () => { if (r.ready) { r.ready = false; onState(); } });
      r.cl.on('error', e => { r.err = String(e && e.message || e); onState(); });
    } catch (e) { r.err = String(e); }
    r.pub = (t, m) => { if (r.ready) try { r.cl.publish(t, JSON.stringify(m), { qos: 0 }); } catch (e) { /* ignore */ } };
    r.end = () => { try { r.cl.end(true); } catch (e) { /* ignore */ } };
    return r;
  }

  // ------------------------------------------------------------------ host transport
  function HostNet(room, key, onMsg, onStatus) {
    const conns = {}, route = {}, st = { p2p: '...', relays: BROKERS.map(() => '...') };
    let bc = null, peer = null, relays = [];
    const T = topic(room, key);
    const report = () => { st.relays = BROKERS.map((u, i) => relays[i] ? (relays[i].ready ? 'ok' : relays[i].err ? 'fail' : '...') : st.relays[i]); onStatus(st); };
    if (LOCAL) {
      bc = new BroadcastChannel(PREFIX + room);
      bc.onmessage = e => { const d = e.data; if (d && d.from) onMsg(d.from, d.msg); };
      st.p2p = 'local'; setTimeout(() => onStatus(st), 0);
    } else {
      if (typeof Peer !== 'undefined') {
        peer = new Peer(PREFIX + room);
        peer.on('open', () => { st.p2p = 'ok'; report(); });
        peer.on('connection', c => { c.on('data', d => { if (d && d.pid) { conns[d.pid] = c; route[d.pid] = 'p'; onMsg(d.pid, d); } }); });
        peer.on('disconnected', () => { st.p2p = 'lost'; report(); try { peer.reconnect(); } catch (e) { /* ignore */ } });
        peer.on('error', e => { if (e.type === 'unavailable-id') st.p2p = 'taken'; else if (e.type !== 'peer-unavailable') st.p2p = 'fail'; report(); });
      } else st.p2p = 'fail';
      whenMqtt(() => { relays = BROKERS.map((u, i) => mConn(u, [T + '/h'], (t, d) => { if (d.pid && t === T + '/h') { if (route[d.pid] !== 'p' || !(conns[d.pid] && conns[d.pid].open)) route[d.pid] = i; onMsg(d.pid, d); } }, report)); report(); });
      report();
    }
    return {
      send(pid, msg) {
        if (bc) { bc.postMessage({ to: pid, msg }); return; }
        const r = route[pid];
        if (typeof r === 'number') { if (relays[r]) relays[r].pub(T + '/p/' + pid, msg); return; }
        const c = conns[pid]; if (c && c.open) try { c.send(msg); } catch (e) { /* ignore */ }
      },
      viaRelay: pid => typeof route[pid] === 'number',
      status: () => st,
      close() { try { peer && peer.destroy(); } catch (e) { /* ignore */ } relays.forEach(r => r.end()); bc && bc.close(); },
    };
  }

  // ------------------------------------------------------------------ phone transport
  function PhoneNet(room, key, pid, onMsg, onStatus) {
    let bc = null, peer = null, conn = null, retry = null, relay = null, bi = 0, via = '', rtimer = null;
    const diag = { p2p: typeof Peer !== 'undefined' ? '…' : 'lib', relay: typeof mqtt !== 'undefined' ? '…' : 'lib', broker: '', tries: 0 };
    const p2pOpen = () => !!(conn && conn.open);
    const upd = () => { const was = via; via = p2pOpen() ? 'direct' : relay && relay.ready ? 'relay' : ''; diag.p2p = p2pOpen() ? 'ok' : diag.p2p; diag.relay = relay ? (relay.ready ? 'ok' : relay.err ? 'fail' : '…') : diag.relay; onStatus(!!via, via, was !== via); };
    if (LOCAL) {
      bc = new BroadcastChannel(PREFIX + room);
      bc.onmessage = e => { const d = e.data; if (d && (d.to === pid || d.to === '*')) onMsg(d.msg); };
      setTimeout(() => { via = 'local'; onStatus(true, 'local', true); }, 50);
    } else {
      if (typeof Peer !== 'undefined') {
        const connect = () => {
          if (!peer || peer.destroyed) return;
          conn = peer.connect(PREFIX + room, { reliable: true });
          conn.on('open', upd); conn.on('data', onMsg);
          conn.on('close', () => { upd(); sched(); }); conn.on('error', () => { upd(); sched(); });
        };
        const sched = () => { clearTimeout(retry); retry = setTimeout(() => { if (!p2pOpen()) connect(); }, 4000); };
        const mk = () => {
          peer = new Peer();
          peer.on('open', connect);
          peer.on('disconnected', () => { upd(); try { peer.reconnect(); } catch (e) { /* ignore */ } });
          peer.on('error', e => { diag.p2p = e.type === 'peer-unavailable' ? 'nohost' : 'fail'; upd(); if (e.type === 'peer-unavailable') sched(); else if (e.type === 'network' || e.type === 'server-error') { try { peer.destroy(); } catch (x) { /* ignore */ } setTimeout(mk, 4000); } });
        };
        mk();
        document.addEventListener('visibilitychange', () => { if (!document.hidden && !p2pOpen()) sched(); });
      }
      if (key) {
        const T = topic(room, key), subs = [T + '/p/' + pid];
        // try brokers in turn: move on quickly when one refuses, or after 9 s of silence
        let armed = false;
        const arm = ms => { if (armed) return; armed = true; rtimer = setTimeout(() => { armed = false; if (!relay || !relay.ready) { bi++; next(); } }, ms); };
        const next = () => {
          if (relay && relay.ready) return; if (relay) relay.end();
          const url = BROKERS[bi % BROKERS.length];
          diag.broker = url.replace('wss://', '').split(/[:/]/)[0]; diag.tries++;
          const me = relay = mConn(url, subs, (t, d) => { if (!p2pOpen()) onMsg(d); }, () => { upd(); if (me === relay && !me.ready && me.err) { clearTimeout(rtimer); armed = false; arm(1500); } });
          clearTimeout(rtimer); armed = false; arm(7000);
        };
        whenMqtt(next);
        setInterval(() => { if (relay && !relay.ready) arm(7000); }, 5000);
      }
    }
    const T = key ? topic(room, key) : '';
    return {
      send(msg) { msg.pid = pid; if (bc) { bc.postMessage({ from: pid, msg }); return; } if (p2pOpen()) { try { conn.send(msg); } catch (e) { /* ignore */ } } else if (relay && relay.ready) relay.pub(T + '/h', msg); },
      via: () => via,
      diag: () => diag,
    };
  }

  // ------------------------------------------------------------------ room logic (port of server/server.js)
  function RoomCore(R, cfgIn, out) {
    const code4 = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random() * 32 | 0]).join('');
    const clean = c => { c = c || {}; return { duration: [10, 15, 20, 30].includes(+c.duration) ? +c.duration : 10, difficulty: ['easy', 'normal', 'hard'].includes(c.difficulty) ? c.difficulty : 'normal', lang: c.lang === 'en' ? 'en' : 'id', teamName: String(c.teamName || 'Blue Racing Team').slice(0, 24), assist: !!c.assist }; };
    const room = { code: code4(), key: Math.random().toString(36).slice(2, 8), cfg: clean(cfgIn), seen: {}, names: {}, lastSent: {} };
    const fresh = () => R.create(Object.assign({ mode: 'mp', seed: (Math.random() * 1e9) >>> 0 }, room.cfg));
    room.S = fresh();
    room.reconfigure = cfg => {
      if (room.S.phase !== 'lobby') return;
      room.cfg = clean(Object.assign({}, room.cfg, cfg));
      const old = room.S; room.S = fresh();
      Object.values(old.players).forEach(p => { const np = R.addPlayer(room.S, p.id, p.name, p.pref); np.manualDiv = p.manualDiv; np.connected = p.connected; });
      R.assignRoles(room.S);
    };
    room.reset = () => { const old = room.S; room.S = fresh(); Object.values(old.players).forEach(p => { const np = R.addPlayer(room.S, p.id, p.name, p.pref); np.connected = p.connected; }); R.assignRoles(room.S); };
    room.onPhone = (pid, m) => {
      if (!pid || typeof pid !== 'string' || pid.length > 40 || !m) return;
      room.seen[pid] = Date.now();
      const S = room.S;
      if (m.t === 'join') {
        if (S.players[pid]) { if (!S.players[pid].connected) R.setConnected(S, pid, true); }
        else {
          if (Object.keys(S.players).length >= 50) return out.send(pid, { t: 'err', code: 'full' });
          const name = String(m.name || 'Player').replace(/[<>]/g, '').trim().slice(0, 18) || 'Player';
          R.addPlayer(S, pid, name, m.pref);
          if (S.phase === 'lobby') R.assignRoles(S); else R.addLate(S, pid);
        }
        out.send(pid, { t: 'joined', pid, token: pid, code: room.code });
        sendView(pid, true);
        return;
      }
      if (!S.players[pid]) { out.send(pid, { t: 'err', code: 'rejoin' }); return; }
      if (!S.players[pid].connected) R.setConnected(S, pid, true);
      if (m.t === 'act' && m.a && typeof m.a === 'object' && m.a.type !== 'host') { R.act(S, pid, m.a); sendView(pid, false); }
    };
    room.host = (cmd, o) => {
      const S = room.S;
      if (cmd === 'config') return room.reconfigure(o.cfg);
      if (cmd === 'reset') return room.reset();
      if (cmd === 'kick') { R.removePlayer(S, o.player); return out.send(o.player, { t: 'err', code: 'kicked' }); }
      return R.act(S, null, Object.assign({}, o, { type: 'host', cmd }));
    };
    function slim(v) { delete v.comm; delete v.players; if (v.teams) { v.nTeams = v.teams.length; v.teams = []; } if (v.phase !== 'finished') delete v.results; return v; }
    function sendView(pid, force) {
      const now = Date.now(), relay = out.viaRelay(pid);
      if (!force && room.lastSent[pid] && now - room.lastSent[pid] < (relay ? 180 : 100)) return;
      room.lastSent[pid] = now;
      out.send(pid, { t: 'view', v: slim(R.viewFor(room.S, pid)) });
    }
    room.tick = (dt, n) => {
      const S = room.S;
      R.tick(S, dt);
      // fan out views: 5 Hz direct, 2.5 Hz via relay
      Object.keys(S.players).forEach(pid => { if (!S.players[pid].connected) return; const relay = out.viaRelay(pid); if (n % (relay ? 4 : 2) === 0) sendView(pid, true); });
      // phones ping every 3 s; silent for 12 s = offline (AI covers after 6 s more)
      if (n % 10 === 0) Object.keys(S.players).forEach(pid => { const p = S.players[pid]; if (p.connected && Date.now() - (room.seen[pid] || 0) > 12000) R.setConnected(S, pid, false); });
    };
    return room;
  }

  // ------------------------------------------------------------------ shim: host app talks to a local "server"
  function hostServer(onMsg, onState) {
    const R = root.RAO;
    let room = null, net = null, timer = null, n = 0, last = 0, acc = 0, netSt = {};
    const self = { last: null, recvAt: 0, connected: true, p2p: true };
    const emit = o => { if (o.t === 'screen') { self.last = o.v; self.recvAt = performance.now(); } onMsg(o); };
    const screen = () => { const v = R.screenView(room.S); v.code = room.code; v.cfgFull = room.cfg; v.net = netSt; return v; };
    function start() {
      net = HostNet(room.code, room.key, (pid, m) => room.onPhone(pid, m), st => { netSt = { p2p: st.p2p, relays: st.relays.filter(x => x === 'ok').length + '/' + st.relays.length }; });
      last = performance.now();
      timer = setInterval(() => {
        const now = performance.now(); acc += Math.min(2, (now - last) / 1000); last = now;
        let steps = 0;
        while (acc >= 0.1 && steps < 20) { room.tick(0.1, ++n); acc -= 0.1; steps++; }
        if (n % 2 === 0) emit({ t: 'screen', v: screen() });
      }, 100);
      try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) { /* not supported */ }
    }
    self.send = o => {
      if (o.t === 'host_create') {
        room = RoomCore(R, o.cfg, { send: (pid, m) => net && net.send(pid, m), viaRelay: pid => !!(net && net.viaRelay(pid)) });
        start();
        const base = location.href.replace(/[^/]*([?#].*)?$/, '');
        emit({ t: 'room', code: room.code, hostKey: 'local', joinUrl: base + 'play.html?room=' + room.code + '&k=' + room.key + (LOCAL ? '&local=1' : '') });
        emit({ t: 'screen', v: screen() });
        return;
      }
      if (o.t === 'host_attach' || o.t === 'screen_attach') { emit({ t: 'err', code: 'no_room' }); return; }
      if (o.t === 'host' && room) { room.host(o.cmd, o); emit({ t: 'screen', v: screen() }); }
    };
    self.hello = fn => { const m = fn(); if (m && m.t !== 'ping') self.send(m); };
    self.now = () => { const v = self.last; if (!v) return 0; return v.t + (v.paused || v.phase === 'lobby' || v.phase === 'finished' ? 0 : (performance.now() - self.recvAt) / 1000); };
    self.close = () => { clearInterval(timer); net && net.close(); };
    self.results = () => room && room.S.results;
    setTimeout(() => onState && onState(true), 0);
    return self;
  }

  // ------------------------------------------------------------------ shim: phone app
  function phoneClient(room, key, pid, onMsg, onState) {
    const self = { last: null, recvAt: 0, connected: false };
    let hello = null, joined = false;
    const net = PhoneNet(room, key, pid, o => {
      if (o.t === 'view') { self.last = o.v; self.recvAt = performance.now(); }
      if (o.t === 'joined') joined = true;
      if (o.t === 'err' && o.code === 'rejoin') joined = false;
      onMsg(o);
    }, (ok, via, changed) => { self.connected = ok; self.via = via; onState && onState(ok, via); if (ok && changed && hello) net.send(hello()); });
    // keep the host aware we're here; re-send join until acknowledged
    setInterval(() => { if (!self.connected) return; if (!joined && hello) net.send(hello()); else net.send({ t: 'ping' }); }, 3000);
    self.send = o => net.send(o);
    self.diag = () => Object.assign({ joined }, net.diag());
    self.hello = fn => { hello = fn; if (self.connected) net.send(fn()); };
    self.now = () => { const v = self.last; if (!v) return 0; return v.t + (v.paused || v.phase === 'lobby' || v.phase === 'finished' ? 0 : (performance.now() - self.recvAt) / 1000); };
    return self;
  }

  root.RAOP2P = { hostServer, phoneClient, BROKERS };
})(typeof self !== 'undefined' ? self : this);
