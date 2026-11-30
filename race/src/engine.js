/* RACE AS ONE — authoritative simulation engine.
   Shared by the solo client (runs in the browser) and the multiplayer server (runs in Node).
   Pure logic: no DOM, no network. All randomness comes from a seeded RNG so sessions differ by seed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RAO = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------------ constants
  const DIVS = ['rc', 'rider', 'eng', 'pit', 'data'];
  const ROLE_NAMES = {
    rc: ['director', 'strategist', 'pitwall', 'approvals', 'safety', 'radio', 'timekeeper', 'emergency', 'coordinator', 'priority'],
    rider: ['brake', 'apex', 'throttle', 'line', 'overtake', 'defense', 'tyre', 'shift', 'launch', 'wet'],
    eng: ['mapping', 'thermal', 'fuel', 'suspension', 'electrical', 'brakes', 'diagnostics', 'boost', 'data_link', 'reliability'],
    pit: ['chief', 'tyres', 'warmers', 'fuel', 'front', 'rear', 'jack', 'lollipop', 'tools', 'spares'],
    data: ['weather', 'telemetry', 'rivals', 'gaps', 'tyre_model', 'fuel_model', 'anomaly', 'track', 'strategy_model', 'comms'],
  };
  const ROLES = [];
  DIVS.forEach(d => ROLE_NAMES[d].forEach((n, i) => ROLES.push({ id: d + '.' + n, div: d, order: i })));
  const ROLE_BY_ID = Object.fromEntries(ROLES.map(r => [r.id, r]));
  const ACK_ROLE = { rc: 'rc.radio', rider: 'rider.line', eng: 'eng.data_link', pit: 'pit.chief', data: 'data.comms' };

  const CONTROLS = {
    pace: { owner: 'rc.director', values: ['conserve', 'normal', 'push'] },
    stance: { owner: 'rc.strategist', values: ['defend', 'balanced', 'attack'] },
    box: { owner: 'rc.pitwall', values: [false, true] },
    map: { owner: 'eng.mapping', values: [1, 2, 3, 4, 5] },
    mix: { owner: 'eng.fuel', values: ['lean', 'std', 'rich'] },
    susp: { owner: 'eng.suspension', values: ['soft', 'std', 'firm'] },
    cooling: { owner: 'eng.thermal', values: [false, true] },
    boost: { owner: 'eng.boost', values: [false, true] },
    prep: { owner: 'pit.tyres', values: ['soft', 'medium', 'wet'] },
  };

  const DIFF = {
    easy: { opp: 0.975, aiQ: 0.66, ttl: 1.3, win: 1.35, assist: 11, events: 0.8 },
    normal: { opp: 0.996, aiQ: 0.56, ttl: 1.0, win: 1.0, assist: 8, events: 1.0 },
    hard: { opp: 1.013, aiQ: 0.5, ttl: 0.8, win: 0.8, assist: 6, events: 1.2 },
  };

  const RIVALS = [
    { code: 'RFR', name: 'Red Falcon Racing', color: '#e5484d' },
    { code: 'APX', name: 'Apex Tigers', color: '#f5a524' },
    { code: 'NDV', name: 'Nordic Volt', color: '#2fd0a0' },
    { code: 'SKR', name: 'Sakura Speed', color: '#ff7ab8' },
    { code: 'GRD', name: 'Garuda Moto', color: '#d9b84a' },
    { code: 'IRC', name: 'Ironclad MC', color: '#a7b0bd' },
    { code: 'VLC', name: 'Volta Corse', color: '#9b7bff' },
  ];

  const SIGNALS = { ready: 1, help: 1, box: 1, problem: 1, push: 1, conserve: 1, copy: 0, wait: 0 };

  // ------------------------------------------------------------------ helpers
  function mkRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const r1 = v => Math.round(v * 10) / 10;

  // ------------------------------------------------------------------ recurring work per role
  // kind = mini-game type; fx = effect on the simulation when completed.
  const RECUR = {
    'rc.director': { kind: 'decision', fx: 'approve' }, 'rc.strategist': { kind: 'decision', fx: 'approve' },
    'rc.pitwall': { kind: 'decision', fx: 'approve' }, 'rc.approvals': { kind: 'decision', fx: 'approve' },
    'rc.safety': { kind: 'decision', fx: 'approve' }, 'rc.radio': { kind: 'decision', fx: 'approve' },
    'rc.timekeeper': { kind: 'ack', fx: 'sync_call' }, 'rc.emergency': { kind: 'decision', fx: 'approve' },
    'rc.coordinator': { kind: 'decision', fx: 'approve' }, 'rc.priority': { kind: 'decision', fx: 'approve' },
    'rider.brake': { kind: 'timing', p: { speed: 0.9, zone: 0.17, hits: 1, theme: 'brake' }, fx: 'corner' },
    'rider.apex': { kind: 'timing', p: { speed: 1.1, zone: 0.13, hits: 1, theme: 'apex' }, fx: 'corner' },
    'rider.throttle': { kind: 'hold', p: { target: 0.78, band: 0.1, theme: 'throttle' }, fx: 'corner' },
    'rider.line': { kind: 'balance', p: { duration: 3.5, band: 0.2, drift: 0.55, theme: 'line' }, fx: 'corner' },
    'rider.overtake': { kind: 'timing', p: { speed: 1.25, zone: 0.13, hits: 1, theme: 'overtake' }, fx: 'overtake' },
    'rider.defense': { kind: 'timing', p: { speed: 1.15, zone: 0.15, hits: 1, theme: 'defense' }, fx: 'defend' },
    'rider.tyre': { kind: 'balance', p: { duration: 4, band: 0.22, drift: 0.4, theme: 'tyre' }, fx: 'tyre_smooth' },
    'rider.shift': { kind: 'timing', p: { speed: 1.2, zone: 0.2, hits: 3, theme: 'shift' }, fx: 'corner' },
    'rider.launch': { kind: 'timing', p: { speed: 1.0, zone: 0.16, hits: 1, theme: 'exit' }, fx: 'corner' },
    'rider.wet': { kind: 'balance', p: { duration: 3, band: 0.16, drift: 0.8, theme: 'wet' }, fx: 'corner' },
    'eng.mapping': { kind: 'balance', p: { duration: 3.5, band: 0.2, drift: 0.5, theme: 'map' }, fx: 'thermal' },
    'eng.thermal': { kind: 'balance', p: { duration: 4, band: 0.18, drift: 0.6, theme: 'temp' }, fx: 'thermal' },
    'eng.fuel': { kind: 'hold', p: { target: 0.62, band: 0.1, theme: 'fuel' }, fx: 'fuel_save' },
    'eng.suspension': { kind: 'balance', p: { duration: 3, band: 0.2, drift: 0.5, theme: 'susp' }, fx: 'susp_tune' },
    'eng.electrical': { kind: 'grid', p: { size: 4, theme: 'circuit' }, fx: 'elec' },
    'eng.brakes': { kind: 'grid', p: { size: 3, theme: 'brake' }, fx: 'brakes' },
    'eng.diagnostics': { kind: 'grid', p: { size: 4, theme: 'sensor' }, fx: 'diag' },
    'eng.boost': { kind: 'hold', p: { target: 0.9, band: 0.08, theme: 'boost' }, fx: 'boost_charge' },
    'eng.data_link': { kind: 'spot', p: { channels: 3, theme: 'ecu' }, fx: 'diag' },
    'eng.reliability': { kind: 'grid', p: { size: 3, theme: 'sensor' }, fx: 'diag' },
    'pit.chief': { kind: 'sequence', p: { steps: ['jack', 'front_off', 'rear_off', 'front_on', 'rear_on', 'release'], theme: 'drill' }, fx: 'pit_ready' },
    'pit.tyres': { kind: 'drag', p: { items: ['tyre_f', 'tyre_r', 'blanket'], theme: 'tyres' }, fx: 'tyre_prep' },
    'pit.warmers': { kind: 'balance', p: { duration: 3.5, band: 0.2, drift: 0.45, theme: 'warmer' }, fx: 'tyre_prep' },
    'pit.fuel': { kind: 'hold', p: { target: 0.85, band: 0.08, theme: 'rig' }, fx: 'pit_ready' },
    'pit.front': { kind: 'timing', p: { speed: 1.1, zone: 0.16, hits: 2, theme: 'gun' }, fx: 'pit_ready' },
    'pit.rear': { kind: 'timing', p: { speed: 1.1, zone: 0.16, hits: 2, theme: 'gun' }, fx: 'pit_ready' },
    'pit.jack': { kind: 'timing', p: { speed: 0.9, zone: 0.18, hits: 1, theme: 'jack' }, fx: 'pit_ready' },
    'pit.lollipop': { kind: 'timing', p: { speed: 1.3, zone: 0.14, hits: 1, theme: 'release' }, fx: 'pit_ready' },
    'pit.tools': { kind: 'drag', p: { items: ['gun', 'jack', 'stand'], theme: 'tools' }, fx: 'pit_ready' },
    'pit.spares': { kind: 'drag', p: { items: ['lever', 'pads', 'fairing'], theme: 'spares' }, fx: 'pit_ready' },
    'data.weather': { kind: 'spot', p: { channels: 3, theme: 'radar' }, fx: 'scan_weather' },
    'data.telemetry': { kind: 'spot', p: { channels: 4, theme: 'telemetry' }, fx: 'scan_anomaly' },
    'data.rivals': { kind: 'spot', p: { channels: 3, theme: 'rivals' }, fx: 'scan_rivals' },
    'data.gaps': { kind: 'spot', p: { channels: 3, theme: 'gaps' }, fx: 'scan_gaps' },
    'data.tyre_model': { kind: 'spot', p: { channels: 3, theme: 'tyre' }, fx: 'scan_tyre' },
    'data.fuel_model': { kind: 'spot', p: { channels: 3, theme: 'fuel' }, fx: 'scan_fuel' },
    'data.anomaly': { kind: 'spot', p: { channels: 4, theme: 'anomaly' }, fx: 'scan_anomaly' },
    'data.track': { kind: 'spot', p: { channels: 3, theme: 'grip' }, fx: 'scan_track' },
    'data.strategy_model': { kind: 'spot', p: { channels: 3, theme: 'strategy' }, fx: 'scan_gaps' },
    'data.comms': { kind: 'spot', p: { channels: 3, theme: 'radio' }, fx: 'scan_gaps' },
  };

  // ------------------------------------------------------------------ critical events
  // Each step becomes a task for the owner of `tag`. `req` lists step ids that must be done first
  // ('a|b' = either). fb:true unlocks the step anyway once symptoms appear (late, less time).
  const EVENTS = {
    rain: {
      lead: 40, deadline: 120, divs: ['data', 'pit', 'eng', 'rc', 'rider'],
      start(S, ev) { const d = 90 + S.rng() * 60; S.weather.rainAt = ev.t0 + 40; S.weather.rainEnd = ev.t0 + 40 + d; S.weather.forecast.push({ at: S.weather.rainAt, until: S.weather.rainEnd, kind: 'rain' }); },
      steps: [
        { id: 'detect', tag: 'data.weather', kind: 'spot', p: { channels: 3, theme: 'radar' }, ttl: 30, intel: { kind: 'rain', to: ['rc', 'pit', 'eng', 'rider'] } },
        { id: 'prep', tag: 'pit.tyres', kind: 'drag', p: { items: ['wet_f', 'wet_r', 'blanket'], theme: 'wets' }, req: ['detect'], fb: true, ttl: 40, fx: 'prep_wet' },
        { id: 'setup', tag: 'eng.suspension', kind: 'config', cond: 'rain_setup', req: ['detect'], fb: true, ttl: 50 },
        { id: 'box', tag: 'rc.pitwall', kind: 'config', cond: 'boxed', req: ['prep'], ttl: 50, transfer: true },
        { id: 'ride', tag: 'rider.wet', kind: 'balance', p: { duration: 3, band: 0.16, drift: 0.8, theme: 'wet' }, req: ['symptom'], ttl: 22, fx: 'corner' },
      ],
      resolved: S => S.bike.compound === 'wet',
      fail(S) { err(S, 'slicks_in_rain'); },
    },
    overheat: {
      lead: 12, deadline: 45, divs: ['data', 'eng', 'rc'],
      start(S, ev) { ev.data.heat = 1; },
      tick(S, ev) { if (ev.data.heat) S.mods.heat = Math.max(S.mods.heat, 24); },
      steps: [
        { id: 'detect', tag: 'data.telemetry', kind: 'spot', p: { channels: 4, theme: 'temp' }, ttl: 20, intel: { kind: 'heat', to: ['eng', 'rc'] } },
        { id: 'cool', tag: 'eng.thermal', kind: 'balance', p: { duration: 4, band: 0.16, drift: 0.7, theme: 'temp' }, req: ['detect'], fb: true, ttl: 28, fx: 'cool' },
        { id: 'pace', tag: 'rc.director', kind: 'config', cond: 'cool_pace', req: ['detect'], fb: true, ttl: 30 },
      ],
      resolvedBySteps: ['cool', 'pace'],
      onResolve(S, ev) { ev.data.heat = 0; },
      fail(S, ev) { ev.data.heat = 0; S.bike.reliability -= 15; err(S, 'overheat'); },
    },
    tyre_deg: {
      lead: 10, deadline: 45, divs: ['data', 'rider', 'rc', 'pit'],
      start(S, ev) { ev.data.wear = 3; },
      tick(S, ev) { S.mods.wear *= ev.data.wear; },
      steps: [
        { id: 'detect', tag: 'data.tyre_model', kind: 'spot', p: { channels: 3, theme: 'tyre' }, ttl: 22, intel: { kind: 'tyre_deg', to: ['rc', 'pit', 'rider'] } },
        { id: 'smooth', tag: 'rider.tyre', kind: 'balance', p: { duration: 4, band: 0.2, drift: 0.5, theme: 'tyre' }, req: ['detect'], fb: true, ttl: 26, fx: 'tyre_smooth' },
        { id: 'decide', tag: 'rc.director', kind: 'decision', opts: ['pit_early', 'conserve'], req: ['detect'], fb: true, ttl: 26 },
        { id: 'prep', tag: 'pit.warmers', kind: 'hold', p: { target: 0.8, band: 0.1, theme: 'warmer' }, req: ['detect'], fb: true, ttl: 30, fx: 'tyre_prep', opt: true },
      ],
      resolvedBySteps: ['smooth', 'decide'],
      onResolve(S, ev) { ev.data.wear = 1.25; },
      fail(S, ev) { ev.data.wear = 1; S.bike.tireR -= 12; err(S, 'tyre_cliff'); },
    },
    fuel: {
      lead: 8, deadline: 45, divs: ['data', 'eng', 'rc'],
      start(S, ev) { ev.data.leak = 1.7; },
      tick(S, ev) { S.mods.fuel *= ev.data.leak; },
      steps: [
        { id: 'detect', tag: 'data.fuel_model', kind: 'spot', p: { channels: 3, theme: 'fuel' }, ttl: 22, intel: { kind: 'fuel', to: ['rc', 'eng'] } },
        { id: 'lean', tag: 'eng.fuel', kind: 'config', cond: 'lean', req: ['detect'], fb: true, ttl: 30 },
        { id: 'approve', tag: 'rc.approvals', kind: 'decision', opts: ['conserve', 'push_on'], req: ['detect'], fb: true, ttl: 28 },
      ],
      resolvedBySteps: ['lean', 'approve'],
      onResolve(S, ev) { ev.data.leak = 1.05; },
      fail(S, ev) { ev.data.leak = 1; S.bike.fuel = Math.max(0, S.bike.fuel - 12); err(S, 'fuel_loss'); },
    },
    brakes: {
      lead: 6, deadline: 45, divs: ['rider', 'data', 'eng'],
      start(S, ev) { ev.data.drain = 1.1; },
      tick(S, ev, dt) { S.bike.brakes -= ev.data.drain * dt; },
      steps: [
        { id: 'report', tag: 'rider.brake', kind: 'ack', p: { msg: 'brakes_soft' }, req: ['symptom'], ttl: 16 },
        { id: 'detect', tag: 'data.anomaly', kind: 'spot', p: { channels: 4, theme: 'brake' }, ttl: 22, intel: { kind: 'brakes', to: ['eng', 'rider'] } },
        { id: 'diag', tag: 'eng.brakes', kind: 'grid', p: { size: 3, theme: 'brake' }, req: ['report|detect'], ttl: 26 },
        { id: 'bias', tag: 'eng.brakes', kind: 'balance', p: { duration: 3, band: 0.18, drift: 0.6, theme: 'bias' }, req: ['diag'], ttl: 22 },
      ],
      resolvedBySteps: ['diag', 'bias'],
      onResolve(S, ev) { ev.data.drain = 0; S.bike.brakes = Math.min(100, S.bike.brakes + 15); },
      fail(S, ev) { ev.data.drain = 0; S.bike.brakes -= 20; err(S, 'brake_fade'); },
    },
    pit_equip: {
      lead: 0, deadline: 45, divs: ['pit', 'rc'],
      start(S) { S.pit.equipmentOk = false; S.pit.readiness = Math.max(0, S.pit.readiness - 25); },
      steps: [
        { id: 'find', tag: 'pit.tools', kind: 'grid', p: { size: 4, theme: 'gun' }, ttl: 25 },
        { id: 'repair', tag: 'pit.spares', kind: 'sequence', p: { steps: ['isolate', 'swap_hose', 'pressurise', 'test_fire'], theme: 'repair' }, req: ['find'], ttl: 25, fx: 'repair' },
        { id: 'hold', tag: 'rc.coordinator', kind: 'decision', opts: ['delay_stop', 'stop_anyway'], ttl: 25 },
      ],
      resolvedBySteps: ['repair', 'hold'],
      fail(S) { err(S, 'pit_equipment'); },
    },
    attack: {
      lead: 8, deadline: 40, divs: ['data', 'rc', 'rider', 'eng'],
      valid: S => !!teamBehind(S),
      start(S, ev) {
        const r = teamBehind(S); ev.data.rival = r.id;
        const us = S.teams[0]; const gap = (us.dist - r.dist) * S.lapT0;
        if (gap > 2.2) r.dist = us.dist - 2.0 / S.lapT0;
        r.boost = 0.04;
      },
      steps: [
        { id: 'detect', tag: 'data.rivals', kind: 'spot', p: { channels: 3, theme: 'rivals' }, ttl: 20, intel: { kind: 'attack', to: ['rc', 'rider'] } },
        { id: 'defend', tag: 'rc.strategist', kind: 'config', cond: 'defend', req: ['detect'], fb: true, ttl: 24 },
        { id: 'block', tag: 'rider.defense', kind: 'timing', p: { speed: 1.2, zone: 0.14, hits: 2, theme: 'defense' }, req: ['detect'], fb: true, ttl: 22, fx: 'block' },
        { id: 'boost', tag: 'eng.boost', kind: 'hold', p: { target: 0.9, band: 0.08, theme: 'boost' }, req: ['detect'], ttl: 24, fx: 'boost_charge', opt: true },
      ],
      resolvedBySteps: ['defend', 'block'],
      onResolve(S, ev) { const r = byId(S, ev.data.rival); if (r) { r.boost = 0; r.slow = S.t + 10; } },
      fail(S, ev) {
        const r = byId(S, ev.data.rival); if (!r) return; r.boost = 0;
        const us = S.teams[0]; if (r.dist < us.dist) r.dist = us.dist + 0.35 / S.lapT0;
        err(S, 'lost_position');
      },
    },
    yellow: {
      lead: 0, deadline: 26, divs: ['rc', 'rider'],
      start(S) { S.flag = 'yellow'; },
      steps: [
        { id: 'ack', tag: 'rc.safety', kind: 'ack', p: { msg: 'yellow' }, ttl: 10 },
        { id: 'comply', tag: 'rc.director', kind: 'config', cond: 'yellow', ttl: 14 },
        { id: 'lift', tag: 'rider.overtake', kind: 'hold', p: { target: 0.35, band: 0.12, theme: 'lift' }, ttl: 14 },
      ],
      resolvedBySteps: ['ack', 'comply', 'lift'],
      onEnd(S) { S.flag = null; },
      fail(S) { S.bike.penalty += 5; err(S, 'yellow_violation'); },
    },
    safety_car: {
      lead: 0, deadline: 40, divs: ['rc', 'pit', 'rider', 'eng'],
      start(S) { S.flag = 'sc'; },
      steps: [
        { id: 'decide', tag: 'rc.pitwall', kind: 'decision', opts: ['pit_now', 'stay_out'], ttl: 18 },
        { id: 'ready', tag: 'pit.chief', kind: 'sequence', p: { steps: ['blanket_off', 'gun_check', 'fuel_arm', 'jack_set'], theme: 'drill' }, ttl: 20, fx: 'pit_ready' },
        { id: 'restart', kind: 'sync', parts: ['rider.launch', 'rc.timekeeper', 'eng.mapping', 'pit.lollipop'], at: 30, label: 'restart' },
      ],
      resolvedBySteps: ['decide', 'ready', 'restart'],
      onEnd(S) { S.flag = null; },
      fail(S) { err(S, 'slow_restart'); },
    },
    electrical: {
      lead: 10, deadline: 50, divs: ['data', 'eng', 'rider', 'rc'],
      start(S, ev) { ev.data.drain = 1.0; },
      tick(S, ev, dt) { S.bike.electrical -= ev.data.drain * dt; },
      steps: [
        { id: 'detect', tag: 'data.telemetry', kind: 'spot', p: { channels: 4, theme: 'voltage' }, ttl: 22, intel: { kind: 'electrical', to: ['eng', 'rider', 'rc'] } },
        { id: 'trace', tag: 'eng.electrical', kind: 'grid', p: { size: 4, theme: 'circuit' }, req: ['detect'], fb: true, ttl: 26 },
        { id: 'reset', kind: 'sync', parts: ['rider.shift', 'eng.electrical', 'rc.emergency'], req: ['trace'], label: 'ecu_reset' },
      ],
      resolvedBySteps: ['trace', 'reset'],
      onResolve(S, ev) { ev.data.drain = 0; S.bike.electrical = Math.min(100, S.bike.electrical + 20); },
      fail(S, ev) { ev.data.drain = 0; S.bike.electrical -= 15; err(S, 'electrical'); },
    },
    comms: {
      lead: 0, deadline: 35, divs: ['data', 'rc', 'pit'],
      start(S) { S.comms.down = true; },
      steps: [
        { id: 'tune', tag: 'data.comms', kind: 'balance', p: { duration: 4, band: 0.15, drift: 0.7, theme: 'freq' }, ttl: 26 },
        { id: 'confirm', tag: 'rc.radio', kind: 'ack', p: { msg: 'radio_check' }, req: ['tune'], ttl: 15 },
        { id: 'relay', tag: 'pit.chief', kind: 'ack', p: { msg: 'radio_check' }, req: ['tune'], ttl: 15, opt: true },
      ],
      resolvedBySteps: ['tune', 'confirm'],
      onEnd(S) { S.comms.down = false; },
      fail(S) { err(S, 'comms_lost'); },
    },
    undercut: {
      lead: 0, deadline: 55, divs: ['data', 'rc', 'pit'],
      valid: S => !!undercutTarget(S) && !S.bike.pitted,
      start(S, ev) { ev.data.rival = undercutTarget(S).id; },
      steps: [
        { id: 'detect', tag: 'data.strategy_model', kind: 'spot', p: { channels: 3, theme: 'strategy' }, ttl: 22, intel: { kind: 'undercut', to: ['rc', 'pit'] } },
        { id: 'approve', tag: 'rc.director', kind: 'decision', opts: ['undercut', 'stay_out'], req: ['detect'], ttl: 22 },
        { id: 'prep', tag: 'pit.tyres', kind: 'drag', p: { items: ['tyre_f', 'tyre_r', 'blanket'], theme: 'tyres' }, req: ['detect'], ttl: 30, fx: 'tyre_prep_full' },
        { id: 'box', tag: 'rc.pitwall', kind: 'config', cond: 'boxed', req: ['approve', 'prep'], ttl: 40, transfer: true, onlyIf: ev => ev.data.choice === 'undercut' },
      ],
      resolved: (S, ev) => ev.data.choice === 'stay_out' || (ev.data.choice === 'undercut' && ev.data.pitted),
    },
  };

  function teamBehind(S) { const s = sorted(S); const i = s.indexOf(S.teams[0]); return s[i + 1] && !s[i + 1].inPit ? s[i + 1] : null; }
  function undercutTarget(S) {
    const s = sorted(S); const i = s.indexOf(S.teams[0]); const a = s[i - 1];
    return a && !a.pitted && (a.dist - S.teams[0].dist) * S.lapT0 < 5 ? a : null;
  }
  function byId(S, id) { return S.teams.find(t => t.id === id); }
  function sorted(S) { return S.teams.slice().sort((a, b) => (a.finishT != null && b.finishT != null) ? a.finishT - b.finishT : (b.dist - a.dist)); }

  // ------------------------------------------------------------------ creation
  function create(cfg) {
    cfg = Object.assign({ duration: 10, difficulty: 'normal', lang: 'en', seed: Date.now() % 1e9, teamName: 'Blue Racing Team', mode: 'solo', assist: null }, cfg || {});
    if (cfg.assist == null) cfg.assist = cfg.mode === 'solo' || cfg.difficulty === 'easy';
    const rng = mkRng(cfg.seed);
    const total = cfg.duration * 60;
    const prepSec = Math.round(clamp(total * 0.12, 60, 170));
    const qualiSec = Math.round(clamp(total * 0.07, 40, 90));
    const raceSec = total - prepSec - qualiSec - 10;
    const laps = clamp(Math.round(raceSec / 46), 5, 36);
    const S = {
      v: 1, cfg, rng, D: DIFF[cfg.difficulty] || DIFF.normal,
      phase: 'lobby', t: 0, phaseT0: 0, paused: false, seq: 1,
      prepSec, qualiSec, raceSec, laps, lapT0: raceSec / laps,
      players: {}, owners: {}, auto: {},
      controls: { pace: 'normal', stance: 'balanced', box: false, map: 3, mix: 'std', susp: 'std', cooling: false, boost: false, prep: 'medium' },
      bike: { fuel: 100, tireF: 100, tireR: 100, compound: 'medium', temp: 82, reliability: 100, electrical: 100, brakes: 100, form: 0.5, trim: 0, trimUntil: 0,
        pit: null, pitted: false, stops: 0, penalty: 0, boostCharge: 0, boostUntil: 0, coldUntil: 0, limp: false, perf: 1, speed: 0, smoothUntil: 0, smoothQ: 0, fuelSaveUntil: 0, gripUntil: 0, pushUntil: 0, pushQ: 0 },
      pit: { readiness: 55, equipmentOk: true, set: { compound: 'medium', progress: 1, validated: true } },
      weather: { wet: 0, rainAt: null, rainEnd: null, forecast: [], base: rng() < 0.5 ? 'sunny' : 'cloudy', trackTemp: 31 + Math.round(rng() * 12) },
      mods: { heat: 0, wear: 1, fuel: 1 },
      flag: null, comms: { down: false, queue: [] },
      fresh: { gaps: -99, tyre: -99, fuel: -99, track: -99, rivals: -99, weather: -99 },
      teams: [], tasks: {}, events: [], eventPlan: [], syncs: [], intel: [], signals: [], requests: [],
      divReady: {}, locked: false, prepQ: [], qualiQ: [], gridPos: null,
      log: [], comm: [], lastPos: null, nextSync: 0, lights: 0,
      M: { div: Object.fromEntries(DIVS.map(d => [d, { assigned: 0, done: 0, failed: 0, q: 0, rt: 0, human: 0 }])),
        cross: { total: 0, ok: 0 }, acks: { need: 0, done: 0, rt: 0 }, syncs: [], stops: [], strategy: { total: 0, ok: 0 },
        handovers: { total: 0, ok: 0 }, transfers: { total: 0, ok: 0 }, errors: [], events: [], positions: [], signals: { sent: 0 } },
      results: null,
    };
    // teams
    const spread = [-0.022, -0.014, -0.007, 0, 0.006, 0.012, 0.02].sort(() => rng() - 0.5);
    S.teams.push({ id: 'us', code: 'BLU', name: cfg.teamName, color: '#3d7bff', us: true, dist: 0, skill: 1, compound: 'medium', tire: 100, pitted: false, inPit: 0, finishT: null, wetAt: null });
    RIVALS.forEach((r, i) => S.teams.push({ id: r.code, code: r.code, name: r.name, color: r.color, dist: 0, skill: S.D.opp + spread[i], noise: 0, compound: 'medium', tire: 100,
      pitLap: Math.round(laps * (0.42 + rng() * 0.2)), pitted: false, inPit: 0, finishT: null, boost: 0, slow: 0, wetDelay: 10 + rng() * 26 }));
    DIVS.forEach(d => { S.divReady[d] = false; });
    Object.keys(CONTROLS).forEach(k => { S.auto[k] = true; });
    ROLES.forEach(r => { S.owners[r.id] = null; });
    return S;
  }

  // ------------------------------------------------------------------ players & roles
  function addPlayer(S, id, name, pref) {
    if (S.players[id]) { S.players[id].name = name || S.players[id].name; S.players[id].connected = true; S.players[id].discAt = null; return S.players[id]; }
    S.players[id] = { id, name: String(name || 'Player').slice(0, 18), pref: DIVS.includes(pref) ? pref : null, roles: [], divs: [], connected: true, discAt: null, lastRecur: 0, manualDiv: null };
    return S.players[id];
  }
  function removePlayer(S, id) { delete S.players[id]; assignRoles(S); }
  function setConnected(S, id, on) { const p = S.players[id]; if (!p) return; p.connected = on; p.discAt = on ? null : S.t; if (!on) log(S, 'disconnect', { name: p.name }); }

  // Balanced distribution: players spread across divisions; division roles split round-robin by priority.
  function assignRoles(S, mode) {
    const ids = Object.keys(S.players);
    ROLES.forEach(r => { S.owners[r.id] = null; });
    ids.forEach(id => { S.players[id].roles = []; S.players[id].divs = []; });
    if (!ids.length) return;
    if (ids.length === 1 && S.cfg.mode === 'solo') { const p = S.players[ids[0]]; ROLES.forEach(r => { S.owners[r.id] = p.id; p.roles.push(r.id); }); p.divs = DIVS.slice(); return; }
    const P = ids.length;
    const order = ['rider', 'eng', 'pit', 'data', 'rc'];
    const groups = Object.fromEntries(DIVS.map(d => [d, []]));
    if (P < 5) {
      // each player covers several whole divisions; preferred division first, then balance
      const count = Object.fromEntries(ids.map(id => [id, 0]));
      const ordered = mode === 'random' ? ids.slice().sort(() => S.rng() - 0.5) : ids;
      ordered.forEach(id => { const p = S.players[id]; const want = mode === 'random' ? null : (p.manualDiv || p.pref); if (want && !groups[want].length) { groups[want].push(id); count[id]++; } });
      order.forEach(d => { if (groups[d].length) return; const id = ordered.slice().sort((a, b) => count[a] - count[b])[0]; groups[d].push(id); count[id]++; });
    } else {
      const cap = Math.ceil(P / 5);
      const rest = [];
      const shuffled = mode === 'random' ? ids.slice().sort(() => S.rng() - 0.5) : ids;
      shuffled.forEach(id => {
        const p = S.players[id]; const want = p.manualDiv || (mode === 'random' ? null : p.pref);
        if (want && groups[want].length < (p.manualDiv ? 99 : cap)) groups[want].push(id); else rest.push(id);
      });
      rest.forEach(id => { const d = order.slice().sort((a, b) => groups[a].length - groups[b].length)[0]; groups[d].push(id); });
    }
    DIVS.forEach(d => {
      const g = groups[d]; if (!g.length) return;
      ROLE_NAMES[d].forEach((n, i) => { const pid = g[i % g.length]; const rid = d + '.' + n; S.owners[rid] = pid; S.players[pid].roles.push(rid); });
      g.forEach(pid => { if (!S.players[pid].divs.includes(d)) S.players[pid].divs.push(d); });
    });
  }
  // Late joiner mid-session: take roles from the busiest player instead of reshuffling everyone.
  function addLate(S, pid) {
    const p = S.players[pid]; if (!p) return;
    const donors = Object.values(S.players).filter(x => x.id !== pid && x.roles.length > 1).sort((a, b) => b.roles.length - a.roles.length);
    if (!donors.length) return;
    const d = donors[0];
    const give = d.divs.length > 1 ? d.roles.filter(r => r.startsWith(d.divs[d.divs.length - 1] + '.')) : d.roles.filter((r, i) => i % 2 === 1);
    give.forEach(r => { S.owners[r] = pid; });
    d.roles = d.roles.filter(r => !give.includes(r)); p.roles = give;
    d.divs = [...new Set(d.roles.map(r => r.split('.')[0]))]; p.divs = [...new Set(give.map(r => r.split('.')[0]))];
    log(S, 'late_join', { name: p.name });
  }
  function setPlayerDiv(S, id, div) { const p = S.players[id]; if (!p || !DIVS.includes(div)) return; p.manualDiv = div; assignRoles(S); }

  function ownerOf(S, tag) { return S.owners[tag] || null; }
  function isAI(S, tag) {
    const pid = S.owners[tag]; if (!pid) return true;
    const p = S.players[pid]; if (!p) return true;
    return !p.connected && p.discAt != null && S.t - p.discAt > 6;
  }
  function aiShare(S, div) { const rs = ROLE_NAMES[div]; return rs.filter(n => isAI(S, div + '.' + n)).length / rs.length; }

  // ------------------------------------------------------------------ logging
  function log(S, key, p, div) { S.log.push({ t: r1(S.t), lap: S.phase === 'race' ? curLap(S) : 0, key, p: p || {}, div: div || null }); if (S.log.length > 400) S.log.shift(); }
  function comment(S, key, p) { S.comm.push({ t: r1(S.t), key, p: p || {} }); if (S.comm.length > 30) S.comm.shift(); }
  function err(S, code) { S.M.errors.push({ code, t: r1(S.t), lap: curLap(S) }); log(S, 'err_' + code, {}); }
  function curLap(S) { return Math.min(S.laps, Math.floor(Math.max(0, S.teams[0].dist)) + 1); }

  // ------------------------------------------------------------------ tasks
  function spawnTask(S, spec) {
    const id = 'T' + (S.seq++);
    const owner = ownerOf(S, spec.tag);
    const ai = isAI(S, spec.tag);
    const ttl = (spec.ttl || 14) * S.D.ttl * (S.finalLap ? 0.85 : 1);
    const T = Object.assign({ id, created: r1(S.t), deadline: r1(S.t + ttl), status: 'open', div: ROLE_BY_ID[spec.tag] ? ROLE_BY_ID[spec.tag].div : 'rc', owner: ai ? 'AI' : owner, q: null }, spec);
    T.p = Object.assign({}, spec.p || {});
    if (T.kind === 'timing') { T.p.zone = (T.p.zone || 0.15) * S.D.win * (S.bike.brakes < 60 && T.div === 'rider' ? 0.75 : 1); }
    if (T.kind === 'balance') { T.p.band = (T.p.band || 0.2) * Math.sqrt(S.D.win); }
    if (ai) T.aiAt = S.t + 2.5 + S.rng() * 4;
    else if (S.cfg.assist) T.aiAt = S.t + (spec.phaseTask ? ttl * 0.75 : S.D.assist);
    S.tasks[id] = T;
    S.M.div[T.div].assigned++;
    return T;
  }
  function openTasksFor(S, pid) { return Object.values(S.tasks).filter(t => t.status === 'open' && t.owner === pid); }

  function completeTask(S, T, q, by, detail) {
    if (!T || T.status !== 'open') return false;
    q = clamp(+q || 0, 0, 1);
    T.status = q >= 0.25 || T.kind === 'decision' || T.kind === 'ack' || T.kind === 'config' ? 'done' : 'failed';
    T.q = q; T.by = by; T.doneAt = r1(S.t);
    const m = S.M.div[T.div];
    if (T.status === 'done') { m.done++; m.q += q; m.rt += S.t - T.created; if (by === 'human') m.human++; } else m.failed++;
    if (detail && detail.option && T.opts && T.opts.includes(detail.option)) T.choice = detail.option;
    applyTaskEffect(S, T, q);
    if (T.ack) { S.M.acks.done += credit(S, T); S.M.acks.rt += S.t - T.created; const it = S.intel.find(i => i.id === T.ack); if (it) it.acks[T.div] = r1(S.t); }
    if (T.request) resolveRequest(S, T);
    if (T.ev) stepDone(S, T);
    if (T.phaseTask === 'prep') S.prepQ.push(T.status === 'done' ? q : 0);
    if (T.phaseTask === 'quali') S.qualiQ.push(T.status === 'done' ? q : 0);
    if (T.pitStep) pitStepDone(S, T);
    if (T.transferValidate) { S.M.transfers.total++; if (T.status === 'done') { S.M.transfers.ok += credit(S, T); S.pit.set.validated = true; log(S, 'set_validated', { c: S.pit.set.compound }, 'eng'); } }
    return true;
  }

  function expireTask(S, T) {
    if (T.status !== 'open') return;
    T.status = 'expired'; T.doneAt = r1(S.t);
    S.M.div[T.div].failed++;
    if (T.ack) { /* counted as missed ack */ }
    if (T.request) { /* request lapses */ }
    if (T.phaseTask === 'prep') S.prepQ.push(0);
    if (T.phaseTask === 'quali') S.qualiQ.push(0);
    if (T.pitStep) pitStepDone(S, T, true);
    if (T.transferValidate) { S.M.transfers.total++; S.pit.set.validated = true; log(S, 'set_unvalidated', {}, 'eng'); }
    if (T.ev) {
      const ev = S.events.find(e => e.id === T.ev); if (ev && ev.steps[T.step]) { ev.steps[T.step].status = 'failed'; }
      S.M.cross.total++; if (T.handover) S.M.handovers.total++; if (T.strategy) S.M.strategy.total++;
    }
  }

  // Credit for team metrics: actions done by people count fully; AI assistance counts partially, scaled by timeliness.
  function credit(S, T) {
    if (!T || T.status !== 'done') return 0;
    const who = T.by === 'human' ? 1 : T.by === 'ai' ? 0.7 : 0.45;
    const span = Math.max(1, T.deadline - T.created);
    return who * (0.35 + 0.65 * clamp(1 - (T.doneAt - T.created) / span, 0, 1));
  }
  function aiQuality(S) { return clamp(S.D.aiQ + (S.rng() - 0.5) * 0.25, 0.25, 0.92); }

  function applyTaskEffect(S, T, q) {
    const B = S.bike, ok = T.status === 'done';
    switch (T.fx) {
      case 'corner': B.form = lerp(B.form, q, 0.3); break;
      case 'tyre_smooth': B.smoothUntil = S.t + 22; B.smoothQ = q; B.form = lerp(B.form, q, 0.15); break;
      case 'overtake': { const a = aheadGap(S); if (ok && a != null && a < 1.4 && q > 0.55) { B.pushUntil = S.t + 6; B.pushQ = q; log(S, 'overtake_try', {}, 'rider'); } else B.form = lerp(B.form, q, 0.2); break; }
      case 'defend': case 'block': { const b = teamBehind(S); if (ok && b && (S.teams[0].dist - b.dist) * S.lapT0 < 1.6 && q > 0.5) { b.slow = S.t + 6 + q * 6; } else B.form = lerp(B.form, q, 0.2); break; }
      case 'thermal': case 'cool': B.trim = Math.max(B.trim, q * (T.fx === 'cool' ? 14 : 7)); B.trimUntil = S.t + 30; if (T.fx === 'cool') B.temp -= 6 * q; break;
      case 'fuel_save': B.fuelSaveUntil = S.t + 30; B.fuelSaveQ = q; break;
      case 'susp_tune': B.gripUntil = S.t + 25; B.gripQ = q; break;
      case 'elec': B.electrical = Math.min(100, B.electrical + 4 * q); B.reliability = Math.min(100, B.reliability + 1 * q); break;
      case 'brakes': B.brakes = Math.min(100, B.brakes + 4 * q); break;
      case 'diag': B.reliability = Math.min(100, B.reliability + 2.5 * q); break;
      case 'boost_charge': B.boostCharge = Math.min(1, B.boostCharge + 0.5 * q); break;
      case 'pit_ready': S.pit.readiness = Math.min(100, S.pit.readiness + 14 * q); break;
      case 'tyre_prep': case 'tyre_prep_full': prepSet(S, T.fx === 'tyre_prep_full' ? 1 : 0.55 * q + 0.15); S.pit.readiness = Math.min(100, S.pit.readiness + 4 * q); break;
      case 'prep_wet': if (S.controls.prep !== 'wet') setControl(S, 'prep', 'wet', null, true); prepSet(S, 1); break;
      case 'repair': if (ok) { S.pit.equipmentOk = true; S.pit.readiness = Math.min(100, S.pit.readiness + 20); log(S, 'repaired', {}, 'pit'); } break;
      case 'approve': break;
      case 'sync_call': startSync(S, 'sector_push', pickSyncParts(S), 'sector_push'); break;
      default: if (T.fx && T.fx.indexOf('scan_') === 0 && ok) scan(S, T.fx.slice(5), q, T); break;
    }
  }

  function prepSet(S, amount) {
    const st = S.pit.set;
    const was = st.progress >= 1;
    st.progress = Math.min(1, st.progress + amount);
    if (st.progress >= 1 && !was) {
      st.validated = false;
      log(S, 'set_prepared', { c: st.compound }, 'pit');
      // resource transfer: Pit prepared -> Engineering validates -> Pit deploys at the stop
      spawnTask(S, { tag: 'eng.reliability', kind: 'balance', p: { duration: 3, band: 0.2, drift: 0.5, theme: 'pressure', c: st.compound }, ttl: 22, transferValidate: true, title: 'validate_set' });
    }
  }

  // ------------------------------------------------------------------ intel & scans (Data & Intelligence)
  function shareIntel(S, kind, to, p, needAck) {
    const it = { id: 'I' + (S.seq++), kind, t: r1(S.t), to, p: p || {}, acks: {}, delivered: !S.comms.down, needAck: !!needAck };
    S.intel.push(it); if (S.intel.length > 60) S.intel.shift();
    log(S, 'intel_' + kind, p, 'data');
    if (it.delivered) deliverIntel(S, it); else S.comms.queue.push(it.id);
    return it;
  }
  function deliverIntel(S, it) {
    it.delivered = true; it.dt = r1(S.t);
    if (!it.needAck) return;
    it.to.forEach(d => {
      const tag = ACK_ROLE[d];
      S.M.acks.need++; S.M.cross.total++;
      spawnTask(S, { tag, kind: 'ack', p: { msg: 'intel_' + it.kind, intel: it.id }, ttl: 15, ack: it.id, cross: true });
    });
  }
  function scan(S, what, q, T) {
    const B = S.bike;
    switch (what) {
      case 'weather': {
        S.fresh.weather = S.t;
        const f = S.weather.forecast.find(x => x.at > S.t - 5 && x.at - S.t < 120);
        const ev = S.events.find(e => e.type === 'rain' && !e.done);
        if (f && ev && ev.steps.detect.status !== 'done') { autoStep(S, ev, 'detect', q); }
        else if (!f) shareIntel(S, 'dry', ['rc'], {}, false);
        break;
      }
      case 'gaps': S.fresh.gaps = S.t; break;
      case 'tyre': S.fresh.tyre = S.t; shareIntel(S, 'tyre_life', ['rc', 'pit'], { laps: tyreLapsLeft(S) }, false); break;
      case 'fuel': S.fresh.fuel = S.t; shareIntel(S, 'fuel_proj', ['rc', 'eng'], { laps: r1(B.fuel / fuelPerLap(S)), need: r1(lapsLeft(S)) }, false); break;
      case 'track': S.fresh.track = S.t; shareIntel(S, 'grip', ['rider', 'rc'], { g: Math.round(gripNow(S) * 100) }, false); break;
      case 'rivals': {
        S.fresh.rivals = S.t; S.fresh.gaps = S.t;
        const a = aheadTeam(S);
        if (a && a.tire < 45 && aheadGap(S) < 3) shareIntel(S, 'opportunity', ['rc', 'rider'], { team: a.code }, true);
        break;
      }
      case 'anomaly': {
        const next = S.eventPlan.find(e => !e.started && e.at - S.t < 35 && e.at > S.t);
        const live = S.events.find(e => !e.done && e.steps.detect && e.steps.detect.status !== 'done' && e.steps.detect.status !== 'failed');
        if (live) autoStep(S, live, 'detect', q);
        else if (next && EVENTS[next.type].steps.some(s => s.id === 'detect')) { next.pre = q; shareIntel(S, 'early_warning', EVENTS[next.type].divs.filter(d => d !== 'data'), { ev: next.type }, true); }
        break;
      }
    }
  }
  function autoStep(S, ev, sid, q) {
    const st = ev.steps[sid]; if (!st || st.status === 'done') return;
    if (st.taskId && S.tasks[st.taskId] && S.tasks[st.taskId].status === 'open') { completeTask(S, S.tasks[st.taskId], q, 'human'); return; }
    st.status = 'done'; st.doneAt = r1(S.t); st.q = q; st.by = 'human'; afterStep(S, ev, sid);
  }

  // ------------------------------------------------------------------ requests to Race Control (decision cards)
  function makeRequest(S) {
    const B = S.bike, C = S.controls, a = aheadGap(S), b = behindGap(S), L = lapsLeft(S);
    const pool = [];
    if (B.temp > 108 && C.map > 1) pool.push({ from: 'eng', k: 'map_down', set: { map: C.map - 1 } });
    if (B.temp < 100 && a != null && a < 1.6 && C.map < 5) pool.push({ from: 'eng', k: 'map_up', set: { map: C.map + 1 } });
    const fl = B.fuel / fuelPerLap(S);
    if (!C.box && !B.pit && L > 1 && (B.tireR < 38 || (fl < 1.8 && fl < L - 0.2))) pool.push({ from: 'pit', k: 'box_window', set: { box: true } });
    if (a != null && a < 1.0 && C.stance !== 'attack') pool.push({ from: 'rider', k: 'attack', set: { stance: 'attack' } });
    if (b != null && b < 0.9 && C.stance !== 'defend') pool.push({ from: 'rider', k: 'defend', set: { stance: 'defend' } });
    if (B.tireR < 50 && C.pace === 'push') pool.push({ from: 'data', k: 'conserve', set: { pace: 'conserve' } });
    if (a != null && a < 2.5 && C.pace !== 'push' && B.tireR > 45 && B.temp < 108) pool.push({ from: 'data', k: 'push', set: { pace: 'push' } });
    if (fl < L && fl > L - 1 && C.mix !== 'lean') pool.push({ from: 'eng', k: 'lean', set: { mix: 'lean' } });
    if (!pool.length) pool.push({ from: DIVS[1 + Math.floor(S.rng() * 4)], k: 'hold_plan', set: {} });
    return pool[Math.floor(S.rng() * pool.length)];
  }
  function resolveRequest(S, T) {
    S.M.cross.total++; S.M.cross.ok += credit(S, T);
    if (T.choice === 'approve') { Object.entries(T.request.set).forEach(([k, v]) => setControl(S, k, v, null, true)); log(S, 'req_approved', { k: T.request.k, from: T.request.from }, 'rc'); }
    else log(S, 'req_held', { k: T.request.k, from: T.request.from }, 'rc');
  }

  // ------------------------------------------------------------------ sync challenges
  function pickSyncParts(S) {
    const divs = DIVS.slice().sort(() => S.rng() - 0.5).slice(0, 3);
    return divs.map(d => { const rs = ROLE_NAMES[d].map(n => d + '.' + n); const h = rs.filter(r => !isAI(S, r)); const pool = h.length ? h : rs; return pool[Math.floor(S.rng() * pool.length)]; });
  }
  function startSync(S, label, parts, fx, ev, step) {
    const id = 'S' + (S.seq++);
    const win = 0.9 * S.D.win;
    const sy = { id, label, t0: r1(S.t + 4.5), win, parts: parts.map(tag => ({ tag, owner: isAI(S, tag) ? 'AI' : ownerOf(S, tag), at: null })), done: false, q: null, fx, ev: ev || null, step: step || null };
    sy.parts.forEach(pt => {
      if (pt.owner === 'AI') { const hit = S.rng() < S.D.aiQ + 0.3; pt.aiAt = sy.t0 + (hit ? (S.rng() - 0.5) * win * 0.7 : win * (0.8 + S.rng())); }
    });
    const humans = [...new Set(sy.parts.filter(p => p.owner !== 'AI').map(p => p.owner))];
    humans.forEach(pid => { const tag = sy.parts.find(p => p.owner === pid).tag; spawnTask(S, { tag, kind: 'sync', p: { sync: id, t0: sy.t0, win, label, n: sy.parts.length }, ttl: 12, syncId: id, noAssist: true }); });
    S.syncs.push(sy);
    log(S, 'sync_start', { label }, null);
    return sy;
  }
  function syncPress(S, pid, id, off) {
    const sy = S.syncs.find(s => s.id === id); if (!sy || sy.done) return;
    // phones report their own offset from the beat (their clock already absorbs one-way latency)
    const at = Number.isFinite(off) && Math.abs(off) < 3 && Math.abs(S.t - (sy.t0 + off)) < 2.5 ? sy.t0 + off : S.t;
    sy.parts.forEach(pt => { if (pt.owner === pid && pt.at == null) pt.at = at; });
  }
  function resolveSync(S, sy) {
    sy.done = true;
    const lo = sy.t0 - sy.win / 2, hi = sy.t0 + sy.win / 2;
    const hits = sy.parts.filter(p => p.at != null && p.at >= lo && p.at <= hi).length;
    sy.q = hits / sy.parts.length;
    S.M.syncs.push({ label: sy.label, q: sy.q, n: sy.parts.length, t: r1(S.t) });
    S.M.cross.total++; if (sy.q >= 0.5) S.M.cross.ok++;
    log(S, 'sync_result', { label: sy.label, hits, n: sy.parts.length });
    Object.values(S.tasks).forEach(T => { if (T.syncId === sy.id && T.status === 'open') { T.status = 'done'; T.q = sy.q; T.doneAt = r1(S.t); S.M.div[T.div].done++; S.M.div[T.div].q += sy.q; S.M.div[T.div].human++; } });
    if (sy.fx === 'sector_push' || sy.fx === 'final_push') { S.bike.pushUntil = S.t + (sy.fx === 'final_push' ? 40 : 12); S.bike.pushQ = sy.q * 0.8; }
    if (sy.fx === 'launch') S.syncLaunch = sy.q;
    if (sy.ev) { const ev = S.events.find(e => e.id === sy.ev); if (ev) { const st = ev.steps[sy.step]; st.by = sy.parts.some(p => p.owner !== 'AI' && p.at != null) ? 'human' : 'ai'; st.status = sy.q >= 0.5 ? 'done' : 'failed'; st.doneAt = r1(S.t); st.q = sy.q; if (st.status === 'done') afterStep(S, ev, sy.step); } }
  }

  // ------------------------------------------------------------------ events
  function planEvents(S) {
    const n = clamp(Math.round(S.raceSec / 95 * S.D.events), 3, 11);
    const kinds = ['rain', 'overheat', 'attack', 'tyre_deg', 'electrical', 'yellow', 'fuel', 'brakes', 'safety_car', 'pit_equip', 'undercut', 'comms'];
    const order = kinds.slice().sort(() => S.rng() - 0.5);
    // rain is likely in longer races; put one in the middle third
    const start = S.lapT0 * 1.3, end = S.raceSec - S.lapT0 * 1.2;
    const gap = (end - start) / n;
    for (let i = 0; i < n; i++) {
      const type = order[i % order.length];
      S.eventPlan.push({ type, at: S.race0 + start + gap * i + S.rng() * gap * 0.5, started: false });
    }
  }
  function startEvent(S, type, manual) {
    const def = EVENTS[type]; if (!def) return null;
    if (def.valid && !def.valid(S)) return null;
    if (S.events.some(e => !e.done && e.type === type)) return null;
    if (type === 'rain' && S.weather.rainAt && S.weather.rainEnd > S.t) return null;
    const ev = { id: 'E' + (S.seq++), type, t0: r1(S.t), symptomAt: r1(S.t + def.lead), deadline: r1(S.t + def.deadline * (S.D.ttl > 1 ? 1.15 : 1)), steps: {}, data: {}, done: false, ok: null, manual: !!manual, lap: curLap(S) };
    def.steps.forEach(st => { ev.steps[st.id] = { status: 'locked', taskId: null, openAt: null, doneAt: null, q: null }; });
    def.start(S, ev);
    S.events.push(ev);
    log(S, 'ev_start_' + type, {}, null);
    const plan = S.eventPlan.find(p => p.type === type && !p.started && p.pre != null);
    if (plan && ev.steps.detect) { plan.started = true; autoStep(S, ev, 'detect', plan.pre); ev.preDetected = true; }
    return ev;
  }
  function reqMet(S, ev, req) {
    return req.every(r => r.split('|').some(x => x === 'symptom' ? S.t >= ev.symptomAt : (ev.steps[x] && ev.steps[x].status === 'done')));
  }
  function tickEvents(S, dt) {
    S.mods = { heat: 0, wear: 1, fuel: 1 };
    S.eventPlan.forEach(p => { if (!p.started && S.t >= p.at) { p.started = true; startEvent(S, p.type); } });
    S.events.forEach(ev => {
      if (ev.done) return;
      const def = EVENTS[ev.type];
      if (def.tick) def.tick(S, ev, dt);
      if (!ev.announced && S.t >= ev.symptomAt) { ev.announced = true; comment(S, 'ev_' + ev.type, {}); }
      def.steps.forEach(sd => {
        const st = ev.steps[sd.id];
        if (st.status === 'locked') {
          if (sd.onlyIf && !sd.onlyIf(ev)) return;
          const req = sd.req || [];
          const fbOk = sd.fb && S.t >= ev.symptomAt;
          if (reqMet(S, ev, req) || fbOk) openStep(S, ev, sd);
        } else if (st.status === 'open' && sd.kind === 'config' && checkCond(S, sd.cond, ev)) {
          const T = S.tasks[st.taskId]; if (T) completeTask(S, T, 1 - clamp((S.t - T.created) / ((T.deadline - T.created) || 1), 0, 0.75), isAI(S, sd.tag) ? 'ai' : 'human');
        }
      });
      const res = def.resolved ? def.resolved(S, ev) : (def.resolvedBySteps || []).every(id => ev.steps[id].status === 'done');
      if (res) finishEvent(S, ev, true);
      else if (S.t >= ev.deadline) finishEvent(S, ev, false);
    });
  }
  function openStep(S, ev, sd) {
    const st = ev.steps[sd.id];
    st.status = 'open'; st.openAt = r1(S.t);
    if (sd.kind === 'sync') {
      if (sd.at && S.t < ev.t0 + sd.at - 4.5) { st.status = 'locked'; st.openAt = null; return; }
      startSync(S, sd.label, sd.parts, null, ev.id, sd.id); return;
    }
    const T = spawnTask(S, { tag: sd.tag, kind: sd.kind, p: Object.assign({}, sd.p || {}, { ev: ev.type, step: sd.id, cond: sd.cond }), opts: sd.opts, ttl: sd.ttl, fx: sd.fx, ev: ev.id, step: sd.id, cross: true, handover: (sd.req || []).some(r => r !== 'symptom'), transfer: !!sd.transfer, strategy: sd.kind === 'decision' || sd.kind === 'config' });
    st.taskId = T.id;
  }
  function stepDone(S, T) {
    const ev = S.events.find(e => e.id === T.ev); if (!ev) return;
    const st = ev.steps[T.step]; if (!st) return;
    st.status = T.status === 'done' ? 'done' : 'failed'; st.doneAt = T.doneAt; st.q = T.q;
    const c = credit(S, T); st.by = T.by;
    S.M.cross.total++; S.M.cross.ok += c;
    if (T.handover) { S.M.handovers.total++; S.M.handovers.ok += c; }
    if (T.strategy) { S.M.strategy.total++; S.M.strategy.ok += c; }
    if (T.choice) {
      ev.data.choice = T.choice;
      const C = T.choice;
      if (C === 'pit_early' || C === 'pit_now' || C === 'undercut') setControl(S, 'box', true, null, true);
      if (C === 'conserve') setControl(S, 'pace', 'conserve', null, true);
      if (C === 'delay_stop') setControl(S, 'box', false, null, true);
      if (C === 'undercut') setControl(S, 'pace', 'push', null, true);
      log(S, 'choice_' + C, {}, T.div);
    }
    if (st.status === 'done') afterStep(S, ev, T.step);
  }
  function afterStep(S, ev, sid) {
    const sd = EVENTS[ev.type].steps.find(s => s.id === sid);
    if (sd && sd.intel) { ev.detected = r1(S.t); shareIntel(S, sd.intel.kind, sd.intel.to, { ev: ev.type }, true); }
  }
  function finishEvent(S, ev, ok) {
    const def = EVENTS[ev.type];
    ev.done = true; ev.ok = ok; ev.endAt = r1(S.t);
    Object.values(S.tasks).forEach(T => { if (T.ev === ev.id && T.status === 'open') { if (ok) { T.status = 'cancelled'; } else expireTask(S, T); } });
    if (ok && def.onResolve) def.onResolve(S, ev);
    if (!ok && def.fail) def.fail(S, ev);
    if (def.onEnd) def.onEnd(S, ev);
    const span = Math.max(1, ev.deadline - ev.t0);
    const steps = def.steps.map(sd => ({ id: sd.id, div: sd.tag ? ROLE_BY_ID[sd.tag].div : 'team', status: ev.steps[sd.id].status, openAt: ev.steps[sd.id].openAt, doneAt: ev.steps[sd.id].doneAt, opt: !!sd.opt }));
    const req = steps.filter(s => !s.opt);
    const frac = req.filter(s => s.status === 'done').length / Math.max(1, req.length);
    const speed = ok ? clamp(1 - (ev.endAt - ev.t0) / span, 0, 1) : 0;
    const doneSteps = def.steps.filter(sd => ev.steps[sd.id].status === 'done');
    const humanShare = doneSteps.length ? doneSteps.filter(sd => ev.steps[sd.id].by === 'human' || ev.steps[sd.id].by == null).length / doneSteps.length : 0;
    const score = (ok ? 45 + 55 * Math.sqrt(speed) : 35 * frac) * (0.55 + 0.45 * humanShare);
    S.M.events.push({ id: ev.id, type: ev.type, t0: ev.t0, lap: ev.lap, end: ev.endAt, ok, score: Math.round(score), steps, detected: ev.detected != null ? r1(ev.detected - ev.t0) : null, pre: !!ev.preDetected, manual: ev.manual, choice: ev.data.choice || null });
    log(S, ok ? 'ev_ok' : 'ev_fail', { ev: ev.type });
    comment(S, ok ? 'ev_ok' : 'ev_fail', { ev: ev.type });
  }
  function checkCond(S, cond, ev) {
    const C = S.controls, B = S.bike;
    switch (cond) {
      case 'rain_setup': return C.susp === 'soft' && C.map <= 3;
      case 'boxed': if (B.pit || B.lastStopAt > ev.t0) { ev.data.pitted = true; return true; } return C.box === true;
      case 'cool_pace': return C.pace !== 'push' && (C.cooling || C.map <= 2);
      case 'lean': return C.mix === 'lean';
      case 'defend': return C.stance === 'defend';
      case 'yellow': return C.pace !== 'push' && C.stance !== 'attack';
    }
    return false;
  }

  // ------------------------------------------------------------------ controls
  function setControl(S, key, value, pid, override) {
    const def = CONTROLS[key]; if (!def) return false;
    if (!def.values.some(v => v === value)) return false;
    if (pid && !override) {
      const p = S.players[pid]; if (!p || !p.roles.includes(def.owner)) return false;
      if (S.cfg.mode === 'solo') S.auto[key] = false;
    }
    if (key === 'box' && value && (S.bike.pit || S.phase !== 'race')) return false;
    if (key === 'boost') { if (!value || S.bike.boostCharge < 0.99) return false; S.bike.boostCharge = 0; S.bike.boostUntil = S.t + 9; log(S, 'boost', {}, 'eng'); return true; }
    if (S.controls[key] === value) return true;
    S.controls[key] = value;
    if (key === 'prep') { S.pit.set = { compound: value, progress: 0, validated: false }; }
    if (key === 'box' && value) { log(S, 'box_called', { r: Math.round(S.pit.readiness) }, 'rc'); comment(S, 'box', {}); }
    else log(S, 'ctl_' + key, { v: value }, ROLE_BY_ID[def.owner].div);
    return true;
  }
  function setAuto(S, key, on) { if (S.cfg.mode === 'solo' && key in S.auto) S.auto[key] = !!on; }

  // AI teammate policies — each uses only what its division would know.
  function aiControls(S) {
    if (S.phase !== 'race' || S.tickN % 20) return;
    const B = S.bike, C = S.controls, L = lapsLeft(S), a = aheadGap(S), b = behindGap(S);
    const knowsRain = S.intel.some(i => i.kind === 'rain' && i.delivered && S.t - i.t < 200) || S.weather.wet > 0.3;
    const ctl = (k, v) => { const owner = CONTROLS[k].owner; if ((isAI(S, owner) || (S.cfg.mode === 'solo' && S.auto[k])) && C[k] !== v) setControl(S, k, v, null, true); };
    // Race Control
    const fuelLaps = B.fuel / fuelPerLap(S);
    const needFuel = fuelLaps < L - 0.15;
    const boxFuel = needFuel && fuelLaps < 1.4;
    let pace = 'normal';
    if (S.flag === 'yellow') pace = 'conserve';
    else if (S.finalLap) pace = 'push';
    else if (B.tireR < 30 || (needFuel && B.stops > 0)) pace = 'conserve';
    else if (a != null && a < 1.5 && B.tireR > 50 && B.temp < 110) pace = 'push';
    ctl('pace', pace);
    ctl('stance', S.flag ? 'balanced' : (b != null && b < 0.7 ? 'defend' : (a != null && a < 0.8 ? 'attack' : 'balanced')));
    const wetMismatch = (S.weather.wet > 0.35 && B.compound !== 'wet' && knowsRain) || (S.weather.wet < 0.1 && B.compound === 'wet' && !(S.weather.rainEnd > S.t + 30));
    const wantBox = !B.pit && L > 1.05 && (boxFuel || B.tireR < 22 || (wetMismatch && ((S.pit.set.compound === 'wet') === (S.weather.wet > 0.3)) && S.pit.set.progress >= 1));
    if (wantBox) ctl('box', true);
    // Engineering
    let map = C.map;
    if (B.temp > 113) map = Math.max(1, C.map - 1); else if (B.temp < 98 && S.weather.wet < 0.3) map = Math.min(4, C.map + 1);
    if (S.weather.wet > 0.3) map = Math.min(map, 3);
    ctl('map', map);
    ctl('cooling', B.temp > 110 ? true : (B.temp < 96 ? false : C.cooling));
    ctl('susp', S.weather.wet > 0.3 ? 'soft' : 'std');
    ctl('mix', needFuel && fuelLaps > L - 1 ? 'lean' : 'std');
    if (B.boostCharge >= 1 && a != null && a < 0.8 && isAI(S, 'eng.boost')) setControl(S, 'boost', true, null, true);
    // Pit Crew
    const wantSet = knowsRain && (S.weather.rainEnd > S.t + 40) ? 'wet' : (B.compound === 'wet' && S.weather.wet < 0.2 ? 'medium' : (L < 5 ? 'soft' : 'medium'));
    if (S.pit.set.progress < 0.2 || C.prep === 'wet' !== (wantSet === 'wet')) ctl('prep', wantSet);
  }

  // ------------------------------------------------------------------ race model
  function fuelPerLap(S) {
    const C = S.controls, B = S.bike;
    const mapF = [0.85, 0.92, 1, 1.1, 1.2][C.map - 1];
    const mixF = { lean: 0.86, std: 1, rich: 1.12 }[C.mix];
    const paceF = { conserve: 0.92, normal: 1, push: 1.08 }[C.pace];
    const save = B.fuelSaveUntil > S.t ? 1 - 0.1 * (B.fuelSaveQ || 0) : 1;
    return (100 / (S.laps * 0.58)) * mapF * mixF * paceF * save * S.mods.fuel;
  }
  function wearPerLap(S, compound, wet, mult) {
    const base = compound === 'soft' ? 9.5 : compound === 'medium' ? 7 : (wet > 0.3 ? 6 : 19);
    return base * (compound !== 'wet' && wet > 0.3 ? 0.7 : 1) * (mult || 1) * (12 / Math.max(8, S.laps)) ** 0.35;
  }
  function tyreFactor(t) { return t > 60 ? 1 : t > 30 ? 1 - (60 - t) * 0.0015 : 0.955 - (30 - t) * 0.003; }
  function gripFor(compound, wet) { return compound === 'wet' ? 0.94 + 0.06 * Math.min(1, wet * 1.6) : (1 - 0.3 * wet) * (compound === 'soft' ? 1.012 : 1); }
  function gripNow(S) { return gripFor(S.bike.compound, S.weather.wet); }
  function lapsLeft(S) { return Math.max(0, S.laps - S.teams[0].dist); }
  function tyreLapsLeft(S) { return r1(Math.max(0, (Math.min(S.bike.tireR, S.bike.tireF) - 20) / wearPerLap(S, S.bike.compound, S.weather.wet, 1))); }
  function aheadTeam(S) { const s = sorted(S); const i = s.indexOf(S.teams[0]); return s[i - 1] || null; }
  function aheadGap(S) { const a = aheadTeam(S); return a ? (a.dist - S.teams[0].dist) * S.lapT0 : null; }
  function behindGap(S) { const b = teamBehind(S); return b ? (S.teams[0].dist - b.dist) * S.lapT0 : null; }

  function ourPerf(S) {
    const B = S.bike, C = S.controls, w = S.weather.wet;
    let m = [0.95, 0.975, 1, 1.02, 1.038][C.map - 1];
    m *= { conserve: 0.976, normal: 1, push: 1.024 }[C.pace];
    m *= C.stance === 'defend' ? 0.996 : 1;
    m *= C.cooling ? 0.99 : 1;
    m *= C.mix === 'rich' ? 1.008 : C.mix === 'lean' ? 0.992 : 1;
    m *= tyreFactor((B.tireF + B.tireR) / 2);
    let g = gripFor(B.compound, w);
    if (C.susp === 'soft') g += 0.02 * w - 0.006 * (1 - w); else if (C.susp === 'firm') g += 0.008 * (1 - w) - 0.03 * w;
    if (B.gripUntil > S.t) g += 0.01 * (B.gripQ || 0);
    m *= g;
    m *= 0.94 + 0.12 * B.form;
    if (B.coldUntil > S.t) m *= 0.97;
    if (B.limp) m *= 0.84;
    if (B.fuel <= 0) m *= 0.6;
    if (B.reliability < 30) m *= 0.97;
    if (B.brakes < 55) m *= 0.98;
    if (B.electrical < 50 && S.rng() < (50 - B.electrical) / 120) m *= 0.85;
    if (B.boostUntil > S.t) m *= 1.045;
    if (B.pushUntil > S.t) m *= 1 + 0.03 * (B.pushQ || 0);
    const a = aheadGap(S);
    if (C.stance === 'attack' && a != null && a < 0.8) m *= 1.012;
    return m;
  }

  function tickRace(S, dt) {
    const B = S.bike, C = S.controls, W = S.weather, us = S.teams[0];
    const v0 = 1 / S.lapT0;
    // weather
    let target = 0;
    if (W.rainAt && S.t >= W.rainAt && S.t < W.rainEnd) target = 0.85;
    W.wet = clamp(W.wet + Math.sign(target - W.wet) * Math.min(Math.abs(target - W.wet), (target > W.wet ? 0.045 : 0.012) * dt), 0, 1);
    if (W.rainAt && S.t >= W.rainAt && !W.announced) { W.announced = true; comment(S, 'rain_now', {}); }
    // our bike
    B.perf = ourPerf(S);
    let flagF = 1;
    if (S.flag === 'sc') flagF = 0.7; else if (S.flag === 'yellow') flagF = C.pace === 'push' ? 1 : 0.97;
    if (B.pit) tickPit(S, dt, v0);
    else {
      const before = us.dist;
      us.dist += v0 * B.perf * flagF * dt;
      if (Math.floor(us.dist) > Math.floor(before)) onLap(S);
    }
    B.speed = B.pit ? (B.pit.stage === 'stop' ? 0 : 60) : Math.round(168 * B.perf * flagF);
    // consumption
    if (!B.pit || B.pit.stage !== 'stop') {
      const laps = dt / S.lapT0;
      let wm = { conserve: 0.75, normal: 1, push: 1.35 }[C.pace] * (C.stance === 'attack' ? 1.1 : 1) * (0.9 + 0.05 * C.map) * S.mods.wear;
      if (B.smoothUntil > S.t) wm *= 1 - 0.28 * (B.smoothQ || 0);
      if (S.flag === 'sc') wm *= 0.5;
      const wr = wearPerLap(S, B.compound, W.wet, wm) * laps;
      B.tireR = Math.max(0, B.tireR - wr); B.tireF = Math.max(0, B.tireF - wr * 0.75);
      B.fuel = Math.max(0, B.fuel - fuelPerLap(S) * laps * (S.flag === 'sc' ? 0.6 : 1));
    }
    // temperature & reliability
    let tt = 86 + (C.map - 1) * 7 + ({ conserve: -3, normal: 0, push: 4 }[C.pace]) + ({ lean: 4, std: 0, rich: -3 }[C.mix]) + (C.cooling ? -9 : 0) - 7 * W.wet + S.mods.heat + (B.boostUntil > S.t ? 8 : 0);
    if (B.trimUntil > S.t) tt -= B.trim; else B.trim = 0;
    tt -= 5 * aiShare(S, 'eng') * S.D.aiQ;
    if (B.pit && B.pit.stage === 'stop') tt = 75;
    B.temp += (tt - B.temp) * Math.min(1, 0.12 * dt);
    if (B.temp > 116) B.reliability -= 0.35 * dt;
    if (C.map === 5) B.reliability -= 0.03 * dt;
    if (!B.limp && B.temp > 124) { B.limp = true; err(S, 'limp'); comment(S, 'limp', {}); }
    if (B.limp && B.temp < 108) B.limp = false;
    B.reliability = clamp(B.reliability, 0, 100); B.electrical = clamp(B.electrical, 0, 100); B.brakes = clamp(B.brakes, 0, 100);
    if (B.fuel <= 0 && !B.fuelOut) { B.fuelOut = true; err(S, 'fuel_empty'); }
    if (B.tireR < 8 && !B.tyreOut) { B.tyreOut = true; err(S, 'tyre_worn'); }
    if (W.wet > 0.4 && B.compound !== 'wet' && !B.pit) { B.slickT = (B.slickT || 0) + dt; }
    // AI teammates baseline (vacant roles)
    const rs = aiShare(S, 'rider'), ps = aiShare(S, 'pit');
    B.form = lerp(B.form, S.D.aiQ, 0.012 * dt * rs);
    if (rs < 1) B.form = lerp(B.form, 0.35, 0.004 * dt * (1 - rs)); // neglected human roles let form drift down
    S.pit.readiness = clamp(S.pit.readiness - 0.13 * dt + 0.2 * ps * S.D.aiQ * dt, 0, 100);
    if (ps > 0 && S.pit.set.progress < 1) prepSet(S, 0.012 * ps * dt);
    // opponents
    S.teams.forEach((t, i) => { if (i) tickRival(S, t, dt, v0); });
    if (S.flag === 'sc') bunch(S, dt);
    // positions
    const pos = position(S);
    if (S.lastPos != null && pos !== S.lastPos) { comment(S, pos < S.lastPos ? 'gain' : 'loss', { pos }); log(S, pos < S.lastPos ? 'pos_gain' : 'pos_loss', { pos }); }
    S.lastPos = pos;
    if (S.tickN % 50 === 0) S.M.positions.push({ t: r1(S.t - S.race0), pos });
  }

  function tickRival(S, t, dt, v0) {
    if (t.finishT != null) { t.dist += v0 * 0.5 * dt; return; }
    t.noise = clamp((t.noise || 0) + (S.rng() - 0.5) * 0.004 * dt * 10, -0.018, 0.018);
    const w = S.weather.wet;
    if (w > 0.3 && t.compound !== 'wet' && t.wetAt == null) t.wetAt = S.t + t.wetDelay;
    if (t.inPit > 0) {
      t.inPit -= dt;
      t.dist += v0 * (S.flag === 'sc' ? 0.6 : 0.3) * dt;
      if (t.inPit <= 0) { t.inPit = 0; t.tire = 100; if (t.pendingWet) { t.compound = 'wet'; t.pendingWet = false; } else if (t.compound === 'wet' && w < 0.25) t.compound = 'medium'; }
      return;
    }
    const lap = Math.floor(t.dist) + 1;
    const wantPit = (!t.pitted && lap > t.pitLap) || (t.wetAt != null && S.t > t.wetAt && t.compound !== 'wet' && w > 0.3) || (t.compound === 'wet' && w < 0.1 && S.weather.rainEnd < S.t - 25 && !t.dried);
    const frac = t.dist - Math.floor(t.dist);
    if (wantPit && frac < 0.02 && lap < S.laps) {
      t.inPit = 7.5 + S.rng() * 3 + (S.flag === 'sc' ? -3 : 0);
      if (t.wetAt != null && t.compound !== 'wet' && w > 0.3) t.pendingWet = true;
      if (t.compound === 'wet' && w < 0.1) t.dried = true;
      t.pitted = true;
      return;
    }
    t.tire = Math.max(0, t.tire - wearPerLap(S, t.compound, w, 1) * dt / S.lapT0);
    let m = t.skill * (1 + t.noise) * tyreFactor(t.tire) * gripFor(t.compound, w) * (1 + (t.boost || 0)) * (t.slow > S.t ? 0.95 : 1);
    if (S.flag === 'sc') m *= 0.7; else if (S.flag === 'yellow') m *= 0.97;
    const before = t.dist;
    t.dist += v0 * m * dt;
    if (t.dist >= S.laps && before < S.laps) t.finishT = S.t;
  }
  function bunch(S, dt) {
    const s = sorted(S).filter(t => t.finishT == null);
    for (let i = 1; i < s.length; i++) { const gap = s[i - 1].dist - s[i].dist; const want = 0.5 / S.lapT0; if (gap > want && !s[i].inPit && !(s[i].us && S.bike.pit)) s[i].dist += Math.min(gap - want, 0.25 * dt / S.lapT0); }
  }
  function position(S) { return sorted(S).indexOf(S.teams[0]) + 1; }

  function onLap(S) {
    const lap = curLap(S);
    const B = S.bike;
    if (S.teams[0].dist >= S.laps) { finishRace(S); return; }
    if (lap === S.laps && !S.finalLap) {
      S.finalLap = true; comment(S, 'final_lap', {}); log(S, 'final_lap', {});
      startSync(S, 'final_push', DIVS.map(d => { const rs = ROLE_NAMES[d].map(n => d + '.' + n); const h = rs.filter(r => !isAI(S, r)); return (h[0] || rs[0]); }), 'final_push');
    } else comment(S, 'lap', { lap, pos: position(S) });
    if (S.controls.box) enterPit(S);
  }

  // ------------------------------------------------------------------ pit stop (live, sequenced across pit roles)
  const PIT_PHASES = [['jack', 'front_off', 'rear_off'], ['front_on', 'rear_on', 'fuel'], ['release']];
  const PIT_STEP_ROLE = { jack: 'pit.jack', front_off: 'pit.front', rear_off: 'pit.rear', front_on: 'pit.front', rear_on: 'pit.rear', fuel: 'pit.fuel', release: 'pit.lollipop', fetch: 'pit.tyres', manual: 'pit.tools' };
  function enterPit(S) {
    const B = S.bike;
    S.controls.box = false;
    const sc = S.flag === 'sc';
    const set = S.pit.set;
    B.pit = { stage: 'in', t: 0, laneT: sc ? 2.5 : 4.5, phase: -1, steps: {}, start: S.t, ready: Math.round(S.pit.readiness), prepared: set.progress >= 1, validated: set.validated, compound: set.compound, errors: 0 };
    log(S, 'pit_in', { lap: curLap(S) }, 'pit'); comment(S, 'pit_in', {});
    S.events.forEach(ev => { if (!ev.done && ev.type === 'undercut') ev.data.pitted = true; });
    B.lastStopAt = S.t;
  }
  function tickPit(S, dt, v0) {
    const B = S.bike, P = B.pit, us = S.teams[0];
    P.t += dt;
    if (P.stage === 'in') { us.dist += v0 * 0.35 * dt; if (P.t >= P.laneT) { P.stage = 'stop'; P.t = 0; P.stopStart = S.t; nextPitPhase(S); } }
    else if (P.stage === 'stop') {
      if (P.phase >= PIT_PHASES.length && S.t >= (P.releaseAt || 0)) { P.stage = 'out'; P.t = 0; finishStop(S); }
    } else if (P.stage === 'out') { us.dist += v0 * 0.35 * dt; if (P.t >= P.laneT) { B.pit = null; comment(S, 'pit_out', { pos: position(S) }); } }
  }
  function nextPitPhase(S) {
    const P = S.bike.pit;
    if (P.phase === -1) {
      // one human holding every pit step (solo / small teams) gets the whole stop as one sequence
      const all = []; PIT_PHASES.forEach((ph, i) => { ph.forEach(x => all.push(x)); if (i === 0 && !S.pit.equipmentOk) all.push('manual'); if (i === 1 && !P.prepared) all.push('fetch'); });
      const owners = new Set(all.map(st => isAI(S, PIT_STEP_ROLE[st]) ? 'AI' : ownerOf(S, PIT_STEP_ROLE[st])));
      if (owners.size === 1 && !owners.has('AI')) {
        const T = spawnTask(S, { tag: 'pit.chief', kind: 'sequence', p: { steps: all, theme: 'pitstop', fast: true }, ttl: 6 + all.length * 1.2, pitStep: all, pitStop: true, whole: true });
        T.aiAt = S.cfg.assist ? S.t + 3.5 : undefined; if (!S.cfg.assist) delete T.aiAt;
        P.phase = PIT_PHASES.length - 1; P.whole = T.id; P.pending = 1;
        all.forEach(st => { P.steps[st] = { task: T.id }; });
        return;
      }
    }
    P.phase++;
    if (P.phase >= PIT_PHASES.length) { P.releaseAt = S.t + 0.6; return; }
    let steps = PIT_PHASES[P.phase].slice();
    if (P.phase === 1 && !P.prepared) steps.push('fetch');
    if (P.phase === 0 && !S.pit.equipmentOk) steps.push('manual');
    P.pending = steps.length;
    // group steps by owner so one human doing several steps gets a single sequence task
    const byOwner = {};
    steps.forEach(st => { const tag = PIT_STEP_ROLE[st]; const o = isAI(S, tag) ? 'AI:' + st : ownerOf(S, tag); (byOwner[o] = byOwner[o] || []).push(st); });
    const ready = S.pit.readiness / 100;
    Object.entries(byOwner).forEach(([o, sts]) => {
      if (o.startsWith('AI:')) {
        const st = sts[0];
        const dur = (st === 'fetch' ? 4.5 : st === 'manual' ? 4 : st === 'fuel' ? 2.6 : 0.9) * (1.5 - 0.6 * ready) * (1.25 - 0.5 * S.D.aiQ);
        P.steps[st] = { ai: true, at: S.t + dur };
      } else {
        const tag = PIT_STEP_ROLE[sts[0]];
        const T = spawnTask(S, { tag, kind: 'sequence', p: { steps: sts, theme: 'pitstop', fast: true }, ttl: 9 + sts.length * 1.5, pitStep: sts, pitStop: true });
        if (!S.cfg.assist) delete T.aiAt; else T.aiAt = S.t + 5 + sts.length;
        sts.forEach(st => { P.steps[st] = { task: T.id }; });
      }
    });
  }
  function tickPitAI(S) {
    const P = S.bike.pit; if (!P || P.stage !== 'stop' || P.phase >= PIT_PHASES.length) return;
    if (P.whole) { const o = P.steps.release; if (o && o.ai && S.t >= o.at) { P.phase = PIT_PHASES.length; P.releaseAt = S.t + 0.4; P.whole = null; } return; }
    Object.entries(P.steps).forEach(([st, o]) => { if (o.ai && !o.done && S.t >= o.at) { o.done = true; P.pending--; } });
    if (P.pending <= 0) nextPitPhase(S);
  }
  function pitStepDone(S, T, expired) {
    const P = S.bike.pit; if (!P) return;
    const ready = S.pit.readiness / 100;
    let extra = (1 - (T.q || 0)) * 2.2 * Math.min(3, T.pitStep.length / 3) + (1 - ready) * 1.6 + (expired ? 3 : 0) + (T.whole ? 1.2 : 0);
    if (T.whole) { if (T.pitStep.includes('fetch')) extra += 3.5; if (T.pitStep.includes('manual')) extra += 3; if (T.by !== 'human') extra += 1.5; }
    if (expired || T.status === 'failed') P.errors++;
    const doneAt = S.t + extra;
    T.pitStep.forEach(st => { P.steps[st] = { ai: true, at: doneAt }; });
  }
  function finishStop(S) {
    const B = S.bike, P = B.pit, st = S.pit.set;
    const stationary = r1(S.t - P.stopStart);
    const oldCompound = B.compound;
    B.compound = P.prepared ? P.compound : 'medium';
    B.tireF = 100; B.tireR = 100; B.fuel = 100; B.stops++; B.pitted = true; S.teams[0].pitted = true;
    B.reliability = Math.min(100, B.reliability + 8); B.brakes = Math.min(100, B.brakes + 10);
    if (!P.prepared) { B.coldUntil = S.t + 25; err(S, 'unprepared_stop'); }
    else if (!P.validated) { B.coldUntil = S.t + 10; }
    if (P.ready < 35) err(S, 'unready_stop');
    if (!S.pit.equipmentOk) S.pit.equipmentOk = true;
    const quality = clamp(1 - (stationary - 4) / 10, 0, 1);
    S.M.stops.push({ t: r1(S.t - S.race0), lap: curLap(S), stationary, quality, prepared: P.prepared, validated: P.validated, readiness: P.ready, compound: B.compound, from: oldCompound, errors: P.errors });
    if (P.prepared) { S.M.transfers.total++; S.M.transfers.ok++; }
    log(S, 'pit_done', { s: stationary, c: B.compound }, 'pit');
    S.pit.set = { compound: S.controls.prep, progress: 0, validated: false };
    S.pit.readiness = Math.max(20, S.pit.readiness - 30);
  }

  // ------------------------------------------------------------------ phases
  function start(S) {
    if (S.phase !== 'lobby') return;
    if (!Object.keys(S.players).length) return;
    assignRolesIfEmpty(S);
    S.phase = 'prep'; S.phaseT0 = S.t;
    log(S, 'phase_prep', {});
    // preparation tasks for every human role-holder
    const prep = [
      { tag: 'eng.mapping', kind: 'balance', p: { duration: 4, band: 0.2, drift: 0.4, theme: 'warmup' }, fx: 'thermal' },
      { tag: 'eng.diagnostics', kind: 'grid', p: { size: 3, theme: 'sensor' }, fx: 'diag' },
      { tag: 'pit.tools', kind: 'drag', p: { items: ['gun', 'jack', 'stand'], theme: 'tools' }, fx: 'pit_ready' },
      { tag: 'pit.tyres', kind: 'drag', p: { items: ['tyre_f', 'tyre_r', 'blanket'], theme: 'tyres' }, fx: 'pit_ready' },
      { tag: 'pit.fuel', kind: 'hold', p: { target: 0.85, band: 0.08, theme: 'rig' }, fx: 'pit_ready' },
      { tag: 'data.weather', kind: 'spot', p: { channels: 3, theme: 'radar' }, fx: 'scan_weather' },
      { tag: 'data.track', kind: 'spot', p: { channels: 3, theme: 'grip' }, fx: 'scan_track' },
      { tag: 'rider.line', kind: 'balance', p: { duration: 4, band: 0.2, drift: 0.5, theme: 'line' }, fx: 'corner' },
      { tag: 'rider.brake', kind: 'timing', p: { speed: 0.9, zone: 0.17, hits: 2, theme: 'brake' }, fx: 'corner' },
      { tag: 'rc.director', kind: 'ack', p: { msg: 'brief_strategy' } },
    ];
    prep.forEach(sp => spawnTask(S, Object.assign({ ttl: S.prepSec - 8, phaseTask: 'prep' }, sp)));
  }
  function assignRolesIfEmpty(S) { if (!Object.values(S.owners).some(Boolean)) assignRoles(S); }

  function divReady(S, pid, div) {
    if (S.phase !== 'prep') return;
    const p = S.players[pid]; if (!p || !p.divs.includes(div)) return;
    if (!S.divReady[div]) { S.divReady[div] = r1(S.t - S.phaseT0); log(S, 'div_ready', { div }, div); S.M.handovers.total++; S.M.handovers.ok++; }
  }
  function lockStrategy(S, pid) {
    if (S.phase !== 'prep' || S.locked) return false;
    if (pid) { const p = S.players[pid]; if (!p || !p.roles.includes('rc.director')) return false; }
    const others = DIVS.filter(d => d !== 'rc');
    if (!others.every(d => S.divReady[d])) return false;
    S.locked = r1(S.t - S.phaseT0); S.divReady.rc = S.locked;
    log(S, 'strategy_locked', {}, 'rc');
    S.M.strategy.total++; S.M.strategy.ok++;
    return true;
  }
  function tickPrep(S) {
    // AI divisions report ready once their prep tasks are done
    DIVS.forEach(d => {
      if (S.divReady[d]) return;
      const open = Object.values(S.tasks).some(T => T.phaseTask === 'prep' && T.div === d && T.status === 'open');
      const allAI = aiShare(S, d) === 1;
      if (!open && (allAI || S.cfg.mode === 'solo')) { S.divReady[d] = r1(S.t - S.phaseT0); log(S, 'div_ready', { div: d }, d); }
    });
    if (!S.locked && isAI(S, 'rc.director')) lockStrategy(S, null);
    const el = S.t - S.phaseT0;
    const noOpen = !Object.values(S.tasks).some(T => T.phaseTask === 'prep' && T.status === 'open');
    if (el >= S.prepSec || (S.locked && noOpen && el > 10)) toQuali(S);
  }
  function toQuali(S) {
    Object.values(S.tasks).forEach(T => { if (T.phaseTask === 'prep' && T.status === 'open') expireTask(S, T); });
    if (!S.locked) { S.locked = false; log(S, 'strategy_unlocked', {}); S.M.strategy.total++; }
    S.phase = 'quali'; S.phaseT0 = S.t;
    log(S, 'phase_quali', {}); comment(S, 'quali', {});
    const prepQ = avg(S.prepQ, 0.5);
    S.bike.form = lerp(S.bike.form, prepQ, 0.5);
    S.pit.readiness = clamp(40 + prepQ * 50, 0, 100);
    S.bike.reliability = 92 + prepQ * 8;
    const q = [
      { tag: 'rider.apex', kind: 'timing', p: { speed: 1.1, zone: 0.14, hits: 3, theme: 'hotlap' } },
      { tag: 'eng.mapping', kind: 'balance', p: { duration: 4, band: 0.18, drift: 0.6, theme: 'qualimap' } },
      { tag: 'pit.warmers', kind: 'hold', p: { target: 0.8, band: 0.08, theme: 'warmer' } },
      { tag: 'data.gaps', kind: 'spot', p: { channels: 4, theme: 'tow' } },
      { tag: 'rc.strategist', kind: 'decision', opts: ['banker', 'glory'] },
    ];
    q.forEach(sp => spawnTask(S, Object.assign({ ttl: S.qualiSec - 12, phaseTask: 'quali' }, sp)));
    S.qualiSyncAt = S.t + S.qualiSec - 11;
  }
  function tickQuali(S) {
    const el = S.t - S.phaseT0;
    if (S.qualiSyncAt && S.t >= S.qualiSyncAt) { S.qualiSyncAt = null; startSync(S, 'launch', DIVS.map(d => { const rs = ROLE_NAMES[d].map(n => d + '.' + n); const h = rs.filter(r => !isAI(S, r)); return h[0] || rs[0]; }), 'launch'); }
    if (el >= S.qualiSec) toGrid(S);
  }
  function toGrid(S) {
    Object.values(S.tasks).forEach(T => { if (T.phaseTask === 'quali' && T.status === 'open') expireTask(S, T); });
    const glory = Object.values(S.tasks).find(T => T.phaseTask === 'quali' && T.choice === 'glory');
    const qq = avg(S.qualiQ, 0.4), pq = avg(S.prepQ, 0.5), sq = S.syncLaunch != null ? S.syncLaunch : 0.5;
    let score = 0.3 * pq + 0.5 * qq + 0.2 * sq + (glory ? (S.rng() - 0.35) * 0.3 : 0);
    const N = S.teams.length;
    // rivals' quali order by skill + noise; we slot in by score
    const ourQ = 0.93 + score * 0.11;
    const rivals = S.teams.slice(1).map(t => ({ t, q: t.skill + (S.rng() - 0.5) * 0.02 }));
    const all = rivals.concat([{ t: S.teams[0], q: ourQ }]).sort((a, b) => b.q - a.q);
    all.forEach((x, i) => { x.t.grid = i + 1; x.t.dist = -(i * 0.35) / S.lapT0; });
    S.gridPos = S.teams[0].grid; S.M.grid = S.gridPos;
    S.qualiScore = Math.round(score * 100);
    log(S, 'grid', { pos: S.gridPos }); comment(S, 'grid', { pos: S.gridPos });
    S.phase = 'grid'; S.phaseT0 = S.t; S.lights = 0;
    spawnTask(S, { tag: 'rider.launch', kind: 'timing', p: { speed: 1.4, zone: 0.14, hits: 1, theme: 'launch' }, ttl: 10, fx: 'launch' });
  }
  function tickGrid(S) {
    const el = S.t - S.phaseT0;
    S.lights = Math.min(5, Math.floor(el / 1.1));
    if (el >= 7) {
      S.phase = 'race'; S.phaseT0 = S.t; S.race0 = S.t; S.lights = 6;
      const launch = Object.values(S.tasks).find(T => T.fx === 'launch');
      const lq = launch && launch.status === 'done' ? launch.q : (launch && launch.status === 'open' ? null : 0.4);
      if (launch && launch.status === 'open') { launch.status = 'cancelled'; }
      const g = lq == null ? 0.45 : lq;
      S.teams[0].dist += (g - 0.5) * 0.9 / S.lapT0;
      log(S, 'race_start', {}); comment(S, 'lights_out', {});
      S.nextSync = S.t + 60 + S.rng() * 30;
      S.nextReq = S.t + 8;
      planEvents(S);
    }
  }
  function finishRace(S) {
    if (S.phase === 'finished') return;
    S.teams[0].finishT = S.t + S.bike.penalty;
    S.teams.forEach(t => { if (t.finishT == null) t.finishT = S.t + Math.max(0, S.laps - t.dist) * S.lapT0 / Math.max(0.8, t.skill || 1) + (t.inPit > 0 ? t.inPit : 0); });
    S.phase = 'finished'; S.phaseT0 = S.t;
    S.events.forEach(ev => { if (!ev.done) finishEvent(S, ev, EVENTS[ev.type].resolved ? EVENTS[ev.type].resolved(S, ev) : false); });
    Object.values(S.tasks).forEach(T => { if (T.status === 'open') T.status = 'cancelled'; });
    S.flag = null;
    S.results = computeResults(S);
    log(S, 'finish', { pos: S.results.pos }); comment(S, 'finish', { pos: S.results.pos });
  }

  // ------------------------------------------------------------------ main tick
  function tick(S, dt) {
    if (S.paused || S.phase === 'lobby' || S.phase === 'finished') return;
    S.t += dt; S.tickN = (S.tickN || 0) + 1;
    if (S.phase === 'prep') tickPrep(S);
    else if (S.phase === 'quali') tickQuali(S);
    else if (S.phase === 'grid') tickGrid(S);
    else if (S.phase === 'race') {
      tickEvents(S, dt);
      aiControls(S);
      tickRace(S, dt);
      tickPitAI(S);
      if (S.phase !== 'race') return;
      // recurring team sync, called by the timekeeper
      if (S.t >= S.nextSync && !S.finalLap) {
        S.nextSync = S.t + 75 + S.rng() * 30;
        if (isAI(S, 'rc.timekeeper')) startSync(S, 'sector_push', pickSyncParts(S), 'sector_push');
        else spawnTask(S, { tag: 'rc.timekeeper', kind: 'ack', p: { msg: 'call_sync' }, ttl: 12, fx: 'sync_call' });
      }
      // time cap safety: never overrun the session by more than 25%
      if (S.t - S.race0 > S.raceSec * 1.3) finishRace(S);
    }
    // syncs
    S.syncs.forEach(sy => {
      if (sy.done) return;
      sy.parts.forEach(pt => { if (pt.owner === 'AI' && pt.at == null && pt.aiAt != null && S.t >= pt.aiAt) pt.at = pt.aiAt; if (pt.owner !== 'AI' && pt.at == null && isAI(S, pt.tag)) { pt.owner = 'AI'; pt.aiAt = sy.t0 + (S.rng() - 0.5) * sy.win; } });
      if (S.t >= sy.t0 + sy.win / 2 + 0.6) resolveSync(S, sy);
    });
    tickTasks(S);
    tickComms(S);
  }

  function tickTasks(S) {
    Object.values(S.tasks).forEach(T => {
      if (T.status !== 'open') return;
      if (T.kind === 'sync') { if (S.t > T.deadline) T.status = 'expired'; return; }
      // re-route if owner disconnected
      if (T.owner !== 'AI' && isAI(S, T.tag)) { T.owner = 'AI'; T.aiAt = S.t + 2 + S.rng() * 2; }
      if (T.aiAt != null && S.t >= T.aiAt && !T.noAssist) {
        if (T.kind === 'config') {
          const ev = S.events.find(e => e.id === T.ev);
          const sd = ev && EVENTS[ev.type].steps.find(s => s.id === T.step);
          if (sd) aiApplyCond(S, sd.cond);
          T.aiAt = S.t + 3; return; // condition check completes it
        }
        let opt = null;
        if (T.kind === 'decision') opt = T.request ? (S.rng() < 0.75 ? 'approve' : 'hold') : T.opts[0];
        completeTask(S, T, aiQuality(S), T.owner === 'AI' ? 'ai' : 'assist', opt ? { option: opt } : null);
        return;
      }
      if (S.t > T.deadline) expireTask(S, T);
    });
    // recurring work for humans so nobody sits idle
    if ((S.phase === 'race' || S.phase === 'prep' || S.phase === 'quali') && !S.bike.pit) {
      Object.values(S.players).forEach(p => {
        if (!p.connected || !p.roles.length) return;
        const solo = S.cfg.mode === 'solo';
        const open = openTasksFor(S, p.id).length;
        const cadence = S.phase !== 'race' ? (solo ? 9 : 8) : (solo ? 3.5 : 6);
        if (open >= (S.phase !== 'race' ? (solo ? 3 : 1) : (solo ? 4 : 2)) || S.t - p.lastRecur < cadence) return;
        p.lastRecur = S.t;
        const tag = pickRecurring(S, p);
        if (!tag) return;
        const R = RECUR[tag];
        const spec = { tag, kind: R.kind, p: R.p, fx: R.fx, ttl: R.kind === 'decision' ? 16 : 14, recurring: true };
        if (R.fx === 'approve') { spec.request = makeRequest(S); spec.opts = ['approve', 'hold']; spec.p = { req: spec.request.k, from: spec.request.from }; }
        if (R.fx === 'sync_call') { spec.p = { msg: 'call_sync' }; }
        spawnTask(S, spec);
      });
    }
    // garbage-collect old tasks
    if (S.tickN % 100 === 0) { Object.values(S.tasks).forEach(T => { if (T.status !== 'open' && S.t - (T.doneAt || T.created) > 60) delete S.tasks[T.id]; }); }
  }
  function pickRecurring(S, p) {
    // rotate through the player's roles, preferring roles whose systems need attention now
    const B = S.bike;
    const weight = tag => {
      let w = 1;
      if (tag === 'rc.timekeeper') return 0; // driven by sync schedule
      if (tag.startsWith('eng.') && B.temp > 108 && (tag === 'eng.thermal' || tag === 'eng.mapping')) w += 3;
      if (tag === 'pit.tyres' || tag === 'pit.warmers') w += S.pit.set.progress < 1 ? 2 : 0;
      if (tag.startsWith('pit.') && S.pit.readiness < 50) w += 1;
      if (tag === 'rider.overtake') w += aheadGap(S) != null && aheadGap(S) < 1.4 ? 3 : -0.5;
      if (tag === 'rider.defense') w += behindGap(S) != null && behindGap(S) < 1.2 ? 3 : -0.5;
      if (tag === 'rider.wet') w += S.weather.wet > 0.3 ? 3 : -0.7;
      if (tag === 'data.gaps' || tag === 'data.rivals') w += S.t - S.fresh.gaps > 35 ? 1.5 : 0;
      if (tag === 'data.weather') w += S.t - S.fresh.weather > 50 ? 1.5 : 0;
      if (tag === 'eng.electrical') w += B.electrical < 80 ? 2 : 0;
      if (tag === 'eng.brakes') w += B.brakes < 80 ? 2 : 0;
      if (tag.startsWith('rc.') && p.roles.length > 10) w *= 0.6; // solo: don't flood RC cards
      p.rot = (p.rot || 0);
      return Math.max(0.05, w);
    };
    const roles = p.roles.filter(t => RECUR[t] && !Object.values(S.tasks).some(T => T.status === 'open' && T.tag === t && T.recurring));
    if (!roles.length) return null;
    const ws = roles.map(weight); const sum = ws.reduce((a, b) => a + b, 0);
    let x = S.rng() * sum;
    for (let i = 0; i < roles.length; i++) { x -= ws[i]; if (x <= 0) return roles[i]; }
    return roles[roles.length - 1];
  }
  function aiApplyCond(S, cond) {
    const set = (k, v) => setControl(S, k, v, null, true);
    if (cond === 'rain_setup') { set('susp', 'soft'); if (S.controls.map > 3) set('map', 3); }
    if (cond === 'boxed') set('box', true);
    if (cond === 'cool_pace') { set('pace', 'normal'); set('cooling', true); }
    if (cond === 'lean') set('mix', 'lean');
    if (cond === 'defend') set('stance', 'defend');
    if (cond === 'yellow') { set('pace', 'conserve'); set('stance', 'balanced'); }
  }
  function tickComms(S) {
    if (!S.comms.down && S.comms.queue.length) { S.comms.queue.forEach(id => { const it = S.intel.find(i => i.id === id); if (it) deliverIntel(S, it); }); S.comms.queue = []; }
    S.signals.forEach(sg => {
      if (sg.acked || !sg.needAck) return;
      if (aiShare(S, sg.to) === 1 && S.t - sg.t > 2.5) { sg.acked = r1(S.t); sg.ackBy = 'AI'; }
    });
  }

  // ------------------------------------------------------------------ player actions (authorised)
  function act(S, pid, a) {
    if (!a || typeof a !== 'object') return { ok: false };
    const p = S.players[pid];
    if (a.type === 'host') return host(S, a);
    if (!p) return { ok: false, err: 'unknown player' };
    switch (a.type) {
      case 'task': {
        const T = S.tasks[a.id];
        if (!T || T.status !== 'open') return { ok: false, err: 'task closed' };
        if (T.owner !== pid) return { ok: false, err: 'not your task' };
        if (T.kind === 'config') return { ok: false };
        return { ok: completeTask(S, T, a.q, 'human', { option: a.option }) };
      }
      case 'control': return { ok: setControl(S, a.key, a.value, pid) };
      case 'auto': setAuto(S, a.key, a.on); return { ok: true };
      case 'sync': syncPress(S, pid, a.id, +a.off); return { ok: true };
      case 'signal': {
        if (S.comms.down) return { ok: false, err: 'comms down' };
        if (!DIVS.includes(a.to) || !(a.code in SIGNALS)) return { ok: false };
        const recent = S.signals.filter(s => s.from === pid && S.t - s.t < 2).length;
        if (recent) return { ok: false, err: 'slow down' };
        const sg = { id: 'G' + (S.seq++), from: pid, name: p.name, fromDiv: p.divs[0] || 'rc', to: a.to, code: a.code, t: r1(S.t), needAck: !!SIGNALS[a.code], acked: null };
        S.signals.push(sg); if (S.signals.length > 80) S.signals.shift();
        S.M.signals.sent++;
        if (sg.needAck && aiShare(S, a.to) < 1) { S.M.acks.need++; }
        log(S, 'signal', { code: a.code, from: sg.fromDiv, to: a.to }, sg.fromDiv);
        return { ok: true };
      }
      case 'ack_signal': {
        const sg = S.signals.find(s => s.id === a.id);
        if (!sg || sg.acked || !p.divs.includes(sg.to)) return { ok: false };
        sg.acked = r1(S.t); sg.ackBy = p.name;
        if (sg.needAck && aiShare(S, sg.to) < 1) { S.M.acks.done++; S.M.acks.rt += S.t - sg.t; S.M.cross.total++; S.M.cross.ok++; }
        return { ok: true };
      }
      case 'ready': divReady(S, pid, a.div); return { ok: true };
      case 'lock': return { ok: lockStrategy(S, pid) };
      case 'call_sync': {
        const T = Object.values(S.tasks).find(t => t.status === 'open' && t.owner === pid && t.fx === 'sync_call');
        if (T) return { ok: completeTask(S, T, 1, 'human') };
        return { ok: false };
      }
    }
    return { ok: false };
  }
  function host(S, a) {
    switch (a.cmd) {
      case 'start': start(S); return { ok: S.phase !== 'lobby' };
      case 'pause': S.paused = true; return { ok: true };
      case 'resume': S.paused = false; return { ok: true };
      case 'end': if (S.phase === 'race') finishRace(S); else if (S.phase !== 'finished') { S.phase = 'finished'; S.results = computeResults(S); } return { ok: true };
      case 'trigger': if (S.phase !== 'race') return { ok: false }; return { ok: !!startEvent(S, a.event, true) };
      case 'assign': assignRoles(S, a.mode); return { ok: true };
      case 'setdiv': setPlayerDiv(S, a.player, a.div); return { ok: true };
      case 'skip': if (S.phase === 'prep') toQuali(S); else if (S.phase === 'quali') toGrid(S); return { ok: true };
    }
    return { ok: false };
  }

  // ------------------------------------------------------------------ scoring (transparent, 0–100)
  function avg(a, d) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : d; }
  function wavg(parts) { const v = parts.filter(p => p[0] != null); const w = v.reduce((s, p) => s + p[1], 0); return w ? v.reduce((s, p) => s + p[0] * p[1], 0) / w : 0; }
  function pct(ok, total) { return total ? 100 * ok / total : null; }

  function computeResults(S) {
    const M = S.M, N = S.teams.length;
    const order = sorted(S);
    const pos = order.indexOf(S.teams[0]) + 1;
    const grid = S.gridPos || N;
    // Race performance: finishing position (75%) + places gained from grid (25%)
    const race = 75 * (N - pos) / (N - 1) + 25 * clamp((grid - pos + 3) / 6, 0, 1);
    // Teamwork: cross-division task success (60%) + acknowledgement rate (40%)
    const crossRate = pct(M.cross.ok, M.cross.total);
    const ackRate = pct(M.acks.done, M.acks.need);
    const teamwork = wavg([[crossRate, 0.6], [ackRate, 0.4]]);
    // Coordination: sync accuracy (40%) + pit stop execution (30%) + strategy steps on time (30%)
    const syncAcc = M.syncs.length ? 100 * avg(M.syncs.map(s => s.q), 0) : null;
    const pitExec = M.stops.length ? 100 * avg(M.stops.map(s => s.quality * (s.prepared ? 1 : 0.6)), 0) : null;
    const stratRate = pct(M.strategy.ok, M.strategy.total);
    const coordination = wavg([[syncAcc, 0.4], [pitExec, 0.3], [stratRate, 0.3]]);
    // System integration: handovers (50%) + resource transfers (25%) + error-free operation (25%)
    const handRate = pct(M.handovers.ok, M.handovers.total);
    const transRate = pct(M.transfers.ok, M.transfers.total);
    const errFree = Math.max(0, 100 - M.errors.length * 12.5);
    const integration = wavg([[handRate, 0.5], [transRate, 0.25], [errFree, 0.25]]);
    // Crisis response: mean event score (resolved: 45 + 55·√speed; unresolved: 35 × share of required steps done)
    const crisis = M.events.length ? avg(M.events.map(e => e.score), 0) : null;
    const sc = { race: Math.round(race), teamwork: Math.round(teamwork), coordination: Math.round(coordination), integration: Math.round(integration), crisis: crisis == null ? null : Math.round(crisis) };
    const total = Math.round(wavg([[sc.race, 0.2], [sc.teamwork, 0.2], [sc.coordination, 0.2], [sc.integration, 0.25], [sc.crisis, 0.15]]));
    // division contributions
    const divs = {};
    DIVS.forEach(d => { const m = M.div[d]; divs[d] = { assigned: m.assigned, done: m.done, failed: m.failed, rate: m.assigned ? Math.round(100 * m.done / m.assigned) : null, q: m.done ? Math.round(100 * m.q / m.done) : null, rt: m.done ? r1(m.rt / m.done) : null, human: m.human, ai: aiShare(S, d) }; });
    const allDone = DIVS.reduce((s, d) => s + M.div[d].done, 0);
    const avgRT = allDone ? r1(DIVS.reduce((s, d) => s + M.div[d].rt, 0) / allDone) : null;
    // findings for the facilitator, all derived from logged events
    const findings = [];
    const cats = [['race', sc.race], ['teamwork', sc.teamwork], ['coordination', sc.coordination], ['integration', sc.integration], ['crisis', sc.crisis]].filter(c => c[1] != null).sort((a, b) => b[1] - a[1]);
    const best = cats[0], worst = cats[cats.length - 1];
    findings.push({ k: 'strength', p: { cat: best[0], v: best[1] } });
    if (worst[1] < 70) findings.push({ k: 'weakness', p: { cat: worst[0], v: worst[1] } });
    const collab = [], missed = [];
    M.events.forEach(e => {
      const det = e.steps.find(s => s.id === 'detect');
      const order = e.steps.filter(s => s.doneAt != null && s.status === 'done').sort((a, b) => a.doneAt - b.doneAt);
      const chain = order.map(s => ({ div: s.div, dt: r1(s.doneAt - e.t0) }));
      if (e.ok) collab.push({ ev: e.type, lap: e.lap, chain, secs: r1(e.end - e.t0), pre: e.pre });
      else {
        const failed = e.steps.filter(s => !s.opt && s.status !== 'done');
        missed.push({ ev: e.type, lap: e.lap, divs: [...new Set(failed.map(s => s.div))], detected: det ? det.status === 'done' : null, detAt: e.detected });
      }
      if (det && det.status === 'done' && e.detected != null && e.detected > 15) findings.push({ k: 'late_intel', p: { ev: e.type, lap: e.lap, s: e.detected } });
    });
    const slowStop = M.stops.slice().sort((a, b) => b.stationary - a.stationary)[0];
    if (slowStop && slowStop.stationary > 8) findings.push({ k: 'slow_stop', p: { lap: slowStop.lap, s: slowStop.stationary, prepared: slowStop.prepared, r: slowStop.readiness } });
    const fastStop = M.stops.slice().sort((a, b) => a.stationary - b.stationary)[0];
    if (fastStop && fastStop.stationary <= 6) findings.push({ k: 'fast_stop', p: { lap: fastStop.lap, s: fastStop.stationary } });
    const errCount = {}; M.errors.forEach(e => { errCount[e.code] = (errCount[e.code] || 0) + 1; });
    Object.entries(errCount).forEach(([code, n]) => findings.push({ k: 'error', p: { code, n } }));
    if (ackRate != null && ackRate < 60) findings.push({ k: 'low_ack', p: { v: Math.round(ackRate) } });
    if (syncAcc != null && syncAcc < 55) findings.push({ k: 'low_sync', p: { v: Math.round(syncAcc) } });
    const slowDiv = DIVS.filter(d => divs[d].rt != null).sort((a, b) => divs[b].rt - divs[a].rt)[0];
    if (slowDiv && divs[slowDiv].rt > 7) findings.push({ k: 'slow_div', p: { div: slowDiv, s: divs[slowDiv].rt } });
    if (pos < grid) findings.push({ k: 'gained', p: { n: grid - pos } });
    const discussion = [];
    const add = k => { if (!discussion.includes(k)) discussion.push(k); };
    if (missed.some(m => m.detected === false)) add('d_detect');
    if (findings.some(f => f.k === 'late_intel')) add('d_intel');
    if (ackRate != null && ackRate < 75) add('d_ack');
    if (findings.some(f => f.k === 'slow_stop')) add('d_pit');
    if (syncAcc != null && syncAcc < 70) add('d_sync');
    if (M.errors.length >= 3) add('d_errors');
    if (worst && worst[0] === 'crisis') add('d_crisis');
    if (collab.length) add('d_repeat');
    add('d_roles');
    return {
      pos, grid, N, total, sc, quali: S.qualiScore,
      parts: { crossRate, ackRate, syncAcc, pitExec, stratRate, handRate, transRate, errFree, crisis },
      counts: { cross: M.cross, acks: M.acks, handovers: M.handovers, transfers: M.transfers, strategy: M.strategy, syncs: M.syncs.length, errors: M.errors.length, stops: M.stops.length, signals: M.signals.sent },
      divs, avgRT, handoverRate: handRate == null ? null : Math.round(handRate),
      stops: M.stops, events: M.events, errors: M.errors, positions: M.positions,
      order: order.map((t, i) => ({ code: t.code, name: t.name, color: t.color, us: !!t.us, pos: i + 1, gap: i ? r1((order[0].dist - t.dist) * S.lapT0) : 0 })),
      findings, collab, missed, discussion,
      timeline: S.log.filter(l => /^(ev_|pit_|box_|sync_result|pos_|final_lap|race_start|err_|intel_(rain|heat|tyre_deg|fuel|brakes|attack|electrical|undercut|early_warning|opportunity)|strategy_locked|grid|finish)/.test(l.key)).slice(-60),
      meta: { duration: S.cfg.duration, difficulty: S.cfg.difficulty, laps: S.laps, players: Object.keys(S.players).length, mode: S.cfg.mode, team: S.cfg.teamName, seed: S.cfg.seed, at: Date.now() },
    };
  }

  // ------------------------------------------------------------------ role-filtered views
  function r1n(v) { return v == null ? null : r1(v); }
  function gapsVisible(S) { return S.t - S.fresh.gaps < 40; }
  function viewFor(S, pid) {
    const p = S.players[pid];
    const divs = p ? p.divs : [];
    const has = d => divs.includes(d);
    const B = S.bike, C = S.controls;
    const v = common(S);
    v.me = p ? { id: p.id, name: p.name, roles: p.roles, divs: p.divs } : null;
    v.controls = C; v.auto = S.auto;
    v.tasks = p ? openTasksFor(S, pid).map(slimTask) : [];
    v.recent = p ? Object.values(S.tasks).filter(T => T.owner === pid && T.status !== 'open' && S.t - T.doneAt < 4).map(T => ({ id: T.id, status: T.status, q: T.q, kind: T.kind })) : [];
    v.syncs = S.syncs.filter(s => !s.done && s.parts.some(pt => pt.owner === pid)).map(s => ({ id: s.id, t0: s.t0, win: s.win, label: s.label, n: s.parts.length, pressed: s.parts.some(pt => pt.owner === pid && pt.at != null) }));
    v.syncResults = S.M.syncs.slice(-3);
    v.signals = S.signals.filter(s => divs.includes(s.to) || s.from === pid).slice(-12);
    v.intel = S.intel.filter(i => i.delivered && i.to.some(has)).slice(-10);
    v.commsDown = S.comms.down;
    v.divReady = S.divReady; v.locked = S.locked;
    delete v.players;
    v.D = {};
    if (has('rc')) v.D.rc = { gapAhead: gapsVisible(S) ? r1n(aheadGap(S)) : null, gapBehind: gapsVisible(S) ? r1n(behindGap(S)) : null, fresh: r1(S.t - S.fresh.gaps), readiness: Math.round(S.pit.readiness), setReady: S.pit.set.progress >= 1 && S.pit.set.validated, setCompound: S.pit.set.compound, tyre: S.t - S.fresh.tyre < 40 ? tyreLapsLeft(S) : null, fuelLaps: S.t - S.fresh.fuel < 40 ? r1(B.fuel / fuelPerLap(S)) : null, lapsLeft: r1(lapsLeft(S)), compound: B.compound, health: Math.round((B.reliability + B.electrical + B.brakes) / 3) };
    if (has('rider')) v.D.rider = { speed: B.speed, grip: Math.round(gripNow(S) * 100), tyreFeel: B.tireR > 60 ? 'good' : B.tireR > 30 ? 'worn' : 'gone', brakesFeel: B.brakes > 70 ? 'good' : B.brakes > 45 ? 'soft' : 'fading', ahead: aheadGap(S) != null && aheadGap(S) < 3 ? r1n(aheadGap(S)) : null, behind: behindGap(S) != null && behindGap(S) < 3 ? r1n(behindGap(S)) : null, form: Math.round(B.form * 100), compound: B.compound };
    if (has('eng')) v.D.eng = { temp: Math.round(B.temp), reliability: Math.round(B.reliability), electrical: Math.round(B.electrical), brakes: Math.round(B.brakes), fuel: r1(B.fuel), fuelPerLap: r1(fuelPerLap(S)), limp: B.limp, boostCharge: B.boostCharge, boostOn: B.boostUntil > S.t, perf: Math.round(B.perf * 1000) / 10 };
    if (has('pit')) v.D.pit = { readiness: Math.round(S.pit.readiness), set: S.pit.set, equipmentOk: S.pit.equipmentOk, box: C.box, inPit: !!B.pit, pitStage: B.pit ? B.pit.stage : null, stops: S.M.stops.slice(-3), tyre: S.t - S.fresh.tyre < 40 ? { f: Math.round(B.tireF), r: Math.round(B.tireR) } : null };
    if (has('data')) v.D.data = { tireF: Math.round(B.tireF), tireR: Math.round(B.tireR), tyreLaps: tyreLapsLeft(S), fuel: r1(B.fuel), fuelLaps: r1(B.fuel / fuelPerLap(S)), lapsLeft: r1(lapsLeft(S)), temp: Math.round(B.temp), electrical: Math.round(B.electrical), forecast: S.weather.forecast.filter(f => f.until > S.t).map(f => ({ in: Math.round(f.at - S.t), dur: Math.round(f.until - f.at) })), wet: r1(S.weather.wet), trackTemp: S.weather.trackTemp, gapAhead: r1n(aheadGap(S)), gapBehind: r1n(behindGap(S)), rivals: sorted(S).map(t => ({ code: t.code, tire: Math.round(t.us ? B.tireR : t.tire), pitted: t.pitted, comp: t.us ? B.compound : t.compound })), grip: Math.round(gripNow(S) * 100), warnings: S.eventPlan.filter(e => e.pre != null && !e.started).map(e => e.type) };
    return v;
  }
  function slimTask(T) { return { id: T.id, kind: T.kind, tag: T.tag, div: T.div, p: T.p, opts: T.opts, created: T.created, deadline: T.deadline, ev: T.ev ? 1 : 0, cross: !!T.cross, request: T.request || null, title: T.title || null, recurring: !!T.recurring, pitStop: !!T.pitStop }; }

  function common(S) {
    const order = sorted(S);
    const lead = order[0];
    return {
      phase: S.phase, t: r1(S.t), paused: S.paused, cfg: { duration: S.cfg.duration, difficulty: S.cfg.difficulty, teamName: S.cfg.teamName, mode: S.cfg.mode, lang: S.cfg.lang },
      phaseLeft: S.phase === 'prep' ? Math.max(0, Math.round(S.prepSec - (S.t - S.phaseT0))) : S.phase === 'quali' ? Math.max(0, Math.round(S.qualiSec - (S.t - S.phaseT0))) : null,
      raceT: S.race0 != null ? r1(S.t - S.race0) : 0, raceSec: S.raceSec,
      laps: S.laps, lap: curLap(S), finalLap: !!S.finalLap, lights: S.lights, flag: S.flag,
      pos: position(S), grid: S.gridPos,
      wet: r1(S.weather.wet), raining: S.weather.wet > 0.25, weather: S.weather.base,
      teams: order.map((t, i) => ({ id: t.id, code: t.code, name: t.name, color: t.color, us: !!t.us, d: Math.round(t.dist * 10000) / 10000, gap: i ? r1((lead.dist - t.dist) * S.lapT0) : 0, pit: t.us ? (S.bike.pit ? S.bike.pit.stage : null) : (t.inPit > 0 ? 'stop' : null), comp: t.us ? S.bike.compound : t.compound })),
      comm: S.comm.slice(-6),
      banners: S.events.filter(e => !e.done && S.t >= e.symptomAt).map(e => e.type),
      team: teamIndicators(S),
      players: Object.values(S.players).map(p => ({ id: p.id, name: p.name, divs: p.divs, n: p.roles.length, on: p.connected })),
      results: S.results,
      speed: S.bike.speed, inPit: S.bike.pit ? S.bike.pit.stage : null,
    };
  }
  function teamIndicators(S) {
    const M = S.M;
    return {
      sync: M.syncs.length ? Math.round(100 * avg(M.syncs.slice(-5).map(s => s.q), 0)) : null,
      handover: M.handovers.total ? Math.round(100 * M.handovers.ok / M.handovers.total) : null,
      crisis: M.events.length ? Math.round(avg(M.events.map(e => e.score), 0)) : null,
      tasks: (() => { const d = DIVS.reduce((s, k) => s + M.div[k].done, 0), f = DIVS.reduce((s, k) => s + M.div[k].failed, 0); return d + f ? Math.round(100 * d / (d + f)) : null; })(),
      divLoad: Object.fromEntries(DIVS.map(d => [d, Object.values(S.tasks).filter(T => T.status === 'open' && T.div === d).length])),
    };
  }
  function screenView(S) { const v = common(S); v.syncs = S.syncs.filter(s => !s.done).map(s => ({ id: s.id, t0: s.t0, win: s.win, label: s.label, n: s.parts.length, hits: s.parts.filter(p => p.at != null).length })); v.syncResults = S.M.syncs.slice(-3); v.divReady = S.divReady; v.locked = S.locked; v.log = S.log.slice(-8); return v; }

  return {
    DIVS, ROLES, ROLE_NAMES, CONTROLS, EVENTS: Object.keys(EVENTS), SIGNALS: Object.keys(SIGNALS), DIFF, RECUR,
    create, addPlayer, addLate, removePlayer, setConnected, assignRoles, setPlayerDiv, tick, act, viewFor, screenView, computeResults,
  };
});
