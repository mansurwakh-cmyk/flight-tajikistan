/* flight.js — the running flight: render loop, systems, ground handling, cameras, ATC, announcements. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, P = F.physics, O = F.ops, Cam = F.cameras, UI = F.controls, D = geo.D2R;
  const $ = id => document.getElementById(id);
  const kt = v => v * 1.94384, ft = v => v * 3.28084;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const LIGHTS = ['beacon', 'nav', 'strobe', 'landing', 'taxi', 'dome'];
  const fl = F.flight = { s: null, active: false, paused: false, cam: 'chase', rate: 1, lights: {}, doors: false, belts: false, wiper: false, panelLight: 0, model: null, info: null, phase: 'parked', services: null, stand: null, route: null };
  let world, terrain, fx, ground, deck = null, time = 0, msgTimer = 0, hudTick = 0, shadowed = null, camState = null, blend = null, lastRel = [0, 60, -120];
  const remote = new Map();

  fl.init = function (w, t) {
    world = w; terrain = t; camState = Cam.createState('chase');
    fx = F.fx.create($('fx')); ground = F.ground3d.create(world.scene);
    UI.init({
      action: a => fl.action(a), menu, active: () => fl.active && !fl.paused,
      override: () => { if (fl.s && fl.s.ap.on) { fl.s.ap.on = false; $('apPanel').classList.add('hidden'); say('AP OFF', 2000); } },
      throttle: v => setThrottle(v), nudge: d => fl.s && setThrottle(fl.s.throttle + d), brake: v => { if (fl.s) fl.s.brakeAxis = v; }
    });
    bindView();
  };

  function say(text, ms) { $('msg').textContent = text; msgTimer = (ms || 6000) / 1000; }
  fl.say = say;
  const apName = a => a.name[F.lang];
  const rwNum = hdg => String(Math.round(hdg / 10) || 36).padStart(2, '0');
  const windNow = () => { const wx = world.weatherInfo(), dir = (world.env.windDir + 180) * D; return [Math.sin(dir) * wx.wind, Math.cos(dir) * wx.wind]; };
  const depEnd = a => geo.bestRunway(a, world.env.windDir, world.weatherInfo().wind);
  const nearestAirport = (lat, lon) => { let best = null, bd = 1e12; for (const a of geo.airports) { const d = geo.haversine(lat, lon, a.lat, a.lon); if (d < bd) { bd = d; best = a; } } return { a: best, d: bd }; };

  function setThrottle(v) {
    const s = fl.s; if (!s) return; s.throttle = clamp(v, 0, 1); UI.throttle(s.throttle);
    if (s.ap.on) { s.ap.on = false; $('apPanel').classList.add('hidden'); say('AP OFF', 2000); }
  }

  /* ---------- emergencies: failure, MAYDAY, smoke, fire trucks ---------- */
  let emFx = null;
  function banner() {
    const em = fl.em, box = $('mayday');
    box.classList.toggle('hidden', !em && !(fl.info && fl.info.emergency));
    if (!em) { $('maydayText').textContent = 'MAYDAY · 7700'; $('bExt').classList.add('hidden'); $('bEmSkip').classList.add('hidden'); return; }
    $('maydayText').textContent = 'MAYDAY · ' + F.t(em.rescue ? 'em_rescue' : 'em_' + em.type) + ' · 7700';
    $('bExt').classList.toggle('hidden', !(em.fire && !em.out && !em.rescue));
    $('bEmSkip').classList.toggle('hidden', !em.rescue);
  }
  /* pick the airport to run to and tell everyone */
  function mayday(what) {
    const s = fl.s, I = fl.info;
    const list = geo.airports.concat(F.earth && F.earth.loaded ? F.earth.airportsNear(s.lat, s.lon, 300).map(x => x.a) : []);
    const port = F.emergency.nearest(list, s.lat, s.lon, fl.spec, geo.haversine) || fl.cfg.to;
    if (port.global && !geo.airports.includes(port)) { F.earth.pinned.push(port); F.earth.activate(s.lat, s.lon); }
    I.emergency = true;
    fl.cfg = Object.assign({}, fl.cfg, { to: port, orig: fl.cfg.orig || fl.cfg.to });
    s.ap.dest = port; s.ap.appr = null; if (s.ap.lat !== 'HDG' || s.ap.on) s.ap.lat = 'NAV';
    fl.route = null; fl.rate = 1;
    const call = 'MAYDAY MAYDAY MAYDAY, ' + callsign() + (what ? ', ' + F.t('em_' + what) : '');
    atcLine(call, true); F.audio.radio(); F.audio.speak(call, true, atcLang()); say(call, 4000);
    setTimeout(() => {
      if (!fl.active) return;
      const end = geo.bestRunway(port, world.env.windDir, world.weatherInfo().wind);
      const text = atcL(F.atcText.emerg).replace('{cs}', callsign()).replace('{ap}', apName(port)).replace('{rw}', rwNum(end.hdg));
      atcSpeak(text, 9000);
    }, 2600);
    banner();
  }
  fl.fail = function (type, side) {
    const s = fl.s;
    if (!fl.active || fl.em || s.crashed) return false;
    fl.em = F.emergency.start(type, side || (Math.random() < 0.5 ? -1 : 1)); fl.plan = null;
    F.emergency.apply(fl.em, s, fl.spec);
    F.audio.thud(true); F.audio.warn(F.emergency.TYPES[type].fire ? 'fire' : 'engine');
    mayday(type);
    return true;
  };
  fl.extinguish = () => { if (fl.em && F.emergency.extinguish(fl.em)) { say('🧯 ' + F.t('em_bottle'), 4000); F.audio.chime(); banner(); } };
  function rescue() {
    fl.em.rescue = { t: 0 }; fl.rate = 1;
    const s = fl.s; P.setEngines(s, false); s.throttle = 0; s.parking = true; UI.throttle(0);
    fl.setCamera('orbit', true); say('🚒 ' + F.t('em_rescue'), 8000); banner();
  }
  fl.skipRescue = () => { if (fl.em && fl.em.rescue) fl.em.rescue.t = Math.max(fl.em.rescue.t, F.emergency.DONE); };
  function stepEmergency(dt) {
    const s = fl.s, I = fl.info;
    if (fl.plan && !fl.paused && F.emergency.due(fl.plan, { agl: s.agl, airTime: s.airTime, took: I.took, onGround: s.onGround, dist: geo.haversine(s.lat, s.lon, fl.cfg.to.lat, fl.cfg.to.lon) })) fl.fail(fl.plan.type, fl.plan.side);
    const em = fl.em; if (!em) return;
    if (!fl.paused) {
      const was = em.fire + '|' + !!em.out;
      F.emergency.step(em, dt);
      if (was !== em.fire + '|' + !!em.out) banner();
      /* wheels down with a failure: full stop on the spot, no go-around */
      if (!em.rescue && I.took && I.landed && s.onGround) { s.ap.on = false; s.throttle = 0; s.brake = true; s.spoiler = 1; s.parking = false; if (s.gs < 1) rescue(); }
      if (em.rescue && !em.rescue.done && em.rescue.t >= F.emergency.DONE) {
        em.rescue.done = true; banner(); $('mayday').classList.add('hidden');
        const near = geo.airports.find(a => geo.haversine(s.lat, s.lon, a.lat, a.lon) < a.len / 2 + 600);
        if (!s.crashed) { F.app.achieve('mayday'); if (!fl.cfg.lesson) F.app.landed(near || null); }
        else F.app.crashed(fl.crashWhy);
      }
    }
  }

  /* cfg: {from, to, ac, airline, airborne, mission, pax, seat, payload, fuel, biz, start: 'gate'|'runway', gateN} */
  fl.start = function (cfg, settings) {
    fl.stop(); clearTraffic();
    const spec = F.getAircraft(cfg.ac), a = cfg.from, b = cfg.to;
    world.snapWeather(); // first: the runway in use depends on this flight's wind, not the last one's
    const end = depEnd(a), tripKm = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000;
    const fuel = cfg.fuel != null ? cfg.fuel : Math.min(spec.fuelMax, fl.fuelFor(spec, tripKm) * 1.4 + spec.fuelMax * (spec.prop ? 0.45 : 0.15));
    const gate = cfg.start === 'gate' && !cfg.airborne ? O.gateFor(a, spec, cfg.gateN || 0) : null;
    const bags = gate ? (cfg.pax || 0) * 20 : 0; // bags still on the apron when starting at the gate
    const o = { hdg: end.hdg, fuel, payload: Math.max(0, (cfg.payload || 0) - bags) };
    if (cfg.approach) { // on the final approach of the destination, 8 km out, gear and flaps down
      const land = depEnd(b), back = (land.hdg + 180) % 360, out = 8000, p = geo.offset(b.lat, b.lon, back, b.len / 2 + out);
      let alt = b.elev + 15 + (out + 300) * Math.tan(3 * D);
      for (let d = 1500; d <= out; d += 500) { const q = geo.offset(b.lat, b.lon, back, b.len / 2 + d); alt = Math.max(alt, geo.height(q.lat, q.lon) + 90 + d * 0.01); }
      Object.assign(o, { lat: p.lat, lon: p.lon, hdg: land.hdg, airborne: true, alt, speed: spec.prop ? 55 : 80 });
    } else if (cfg.airborne) {
      const brg = geo.bearing(a.lat, a.lon, b.lat, b.lon), p = geo.offset(a.lat, a.lon, brg, 3000);
      let top = a.elev; for (let d = 0; d < 30000; d += 2000) { const q = geo.offset(p.lat, p.lon, brg, d); top = Math.max(top, geo.height(q.lat, q.lon)); }
      Object.assign(o, { lat: p.lat, lon: p.lon, hdg: brg, airborne: true, alt: top + 700, speed: spec.prop ? 70 : 140 });
    } else if (gate) Object.assign(o, O.parkedPose(a, gate), { cold: true });
    else Object.assign(o, geo.offset(a.lat, a.lon, (end.hdg + 180) % 360, a.len / 2 - 50));
    const s = P.create(spec, o);
    const dist = geo.haversine(a.lat, a.lon, b.lat, b.lon);
    let top = cfg.routeTop || 0; if (cfg.routeTop == null) for (let i = 0; i <= 40; i++) { const q = geo.along(a.lat, a.lon, b.lat, b.lon, i / 40); top = Math.max(top, geo.height(q.lat, q.lon)); }
    const cruise = Math.min(spec.ceil, Math.round(Math.max(top + 900, Math.max(a.elev, b.elev) + Math.min(10500, dist * 0.03)) / 100) * 100);
    Object.assign(s.ap, { dest: b, alt: cruise, hdg: Math.round(geo.bearing(a.lat, a.lon, b.lat, b.lon)), spd: spec.prop ? 72 : Math.min(150, spec.cruise), lat: 'HDG', appr: null });
    if (cfg.airborne) s.ap.thrI = 0.6;
    if (cfg.approach) { s.gearDown = true; s.gearPos = 1; s.flaps = 3; s.flapPos = 30; s.theta = 2 * D; const v = P.vRef(s) + 5; s.vel = [Math.sin(s.psi) * v, -v * 0.05, Math.cos(s.psi) * v]; s.throttle = s.engine = 0.36; }
    Object.assign(fl, { s, cfg, spec, active: true, paused: false, rate: 1, belts: !cfg.airborne && !gate, wiper: false, stand: null, gate });
    fl.lights = { beacon: !gate, nav: true, strobe: !gate, landing: !gate, taxi: false, dome: false };
    fl.doors = !!gate;
    fl.services = O.createServices();
    if (gate) { const k = (a.type === 'real' || a.type === 'intl') && !spec.prop ? 'bridge' : 'stairs'; Object.assign(fl.services[k], { state: 'ready', pos: 1, work: 1, done: true }); fl.route = O.taxiRoute(a, gate, end.hdg); }
    else fl.route = null;
    fl.wp = 1;
    const lesson = cfg.lesson ? F.school.get(cfg.lesson) : null;
    fl.lesson = lesson ? F.school.start(lesson, s) : null;
    $('school').classList.toggle('hidden', !lesson); $('school').textContent = '';
    fl.discT = 0;
    fl.info = { startFuel: fuel, took: !!cfg.airborne, landed: null, ended: false, way: 0, maxClimb: 0, startAlt: s.alt, violations: 0, turbSaid: false, upSaid: false, downSaid: false,
      atc: cfg.airborne ? 3 : 0, emergency: false, startElev: a.elev, bags, fuelFrom: fuel, rotateSaid: !!cfg.airborne, lastRa: 1e9, beltsInTurb: true, arrivalGate: null, depEnd: end.hdg };
    fl.em = null; fl.crashWhy = ''; if (emFx) emFx.clear();
    fl.plan = cfg.emergency ? { type: cfg.emergency, phase: cfg.airborne ? 'cruise' : 'climb', at: cfg.airborne ? 20 : 250, side: 1 }
      : cfg.noEmergency ? null : F.emergency.plan(Math.random, settings.emergencies || 'rare', !!cfg.airborne);
    $('mayday').classList.add('hidden');
    world.menuMode = false; world.reserved = gate ? { id: a.id, z: gate.z } : null;
    fl.model = F.build3D(world.scene, spec, cfg.airline);
    shadowed = null; terrain.prime(s.lat, s.lon, s.alt);
    fl.lastStand = null; fl.setCamera('chase', true); world.resetObjects(); fx.reset(); UI.release(); UI.closePops();
    for (const id of ['atc', 'info', 'apPanel']) $(id).classList.add('hidden');
    $('atcLog').textContent = ''; $('gndBtns').dataset.sig = '';
    $('hud').classList.remove('hidden');
    fl.phase = O.phaseOf(s); update2d(true);
    if (gate) say(F.t('gateHelp').replace('{g}', gate.label), 14000);
    else say(cfg.airborne ? F.t('help') : F.L(F.paText.board).replace('{al}', cfg.airline.name).replace('{ap}', apName(b)) + ' · ' + F.t('help'), 12000);
    F.audio.chime();
  };
  fl.fuelFor = (spec, km) => F.planner.fuelFor(spec, km);

  fl.stop = function () {
    fl.active = false; fl.em = null; fl.plan = null; if (emFx) emFx.clear(); $('mayday').classList.add('hidden');
    if (deck) { deck.dispose(); deck = null; }
    if (fl.model) { fl.model.dispose(); fl.model = null; }
    if (ground) ground.dispose();
    if (gates) for (const g of gates) g.setEnabled(false);
    for (const [, r] of remote) r.model.dispose(); remote.clear();
    $('hud').classList.add('hidden'); document.body.classList.remove('deck'); $('cockpit').classList.add('hidden');
    if (fx) fx.reset();
    if (UI.release) UI.release();
    if (world) world.setLandingLight(null);
    F.audio.update(null); F.audio.stopSpeech();
  };

  /* ---------- 3D view gestures ---------- */
  function bindView() {
    $('bExt').onclick = () => fl.extinguish(); $('bEmSkip').onclick = () => fl.skipRescue();
    const view = $('view'), pts = new Map(); let pinchD = 0, lever = null;
    view.addEventListener('pointerdown', e => {
      F.audio.init();
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
      try { view.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ }
      pinchD = 0; lever = null;
      if (fl.active && deck && Cam.DECK[fl.cam] && pts.size === 1 && deck.pick(e.clientX, e.clientY) === 'throttle') lever = { y: e.clientY, v: fl.s.throttle };
    });
    view.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p || !fl.active) return;
      if (lever) { setThrottle(lever.v + (lever.y - e.clientY) / 130); return; }
      if (pts.size === 1) Cam.drag(camState, e.clientX - p.x, e.clientY - p.y);
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinchD && d) Cam.pinch(camState, pinchD / d); pinchD = d; p.multi = true; for (const q of pts.values()) q.multi = true; }
    });
    const up = e => {
      const p = pts.get(e.pointerId); pts.delete(e.pointerId); pinchD = 0; lever = null;
      if (!p || !fl.active || p.multi || e.type !== 'pointerup') return;
      if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 9 || performance.now() - p.t > 350) return;
      UI.closePops();
      if (deck && Cam.DECK[fl.cam]) {
        const hit = deck.pick(e.clientX, e.clientY);
        if (hit) { camState.lastTap = 0; if (hit !== 'throttle') { F.audio.click(); fl.action(hit.startsWith('act:') ? hit.slice(4) : hit); } return; }
      }
      Cam.tap(camState, performance.now() / 1000);
    };
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    $('mcp2').addEventListener('click', e => {
      const c = $('mcp2'), r = c.getBoundingClientRect(), hit = F.cockpit.regionAt(mcpRegions, (e.clientX - r.left) / r.width * 1024, (e.clientY - r.top) / r.height * 128);
      if (hit) { F.audio.click(); fl.action(hit.startsWith('act:') ? hit.slice(4) : hit); }
    });
  }

  /* ---------- actions ---------- */
  function apAction(k) {
    const s = fl.s, ap = s.ap;
    if (k === 'spd+') ap.spd = Math.min(fl.spec.vmo, ap.spd + 5); if (k === 'spd-') ap.spd = Math.max(P.vStall(s) * 1.2, ap.spd - 5);
    if (k === 'hdg+' || k === 'hdg-') { ap.hdg = (ap.hdg + (k === 'hdg+' ? 10 : 350)) % 360; ap.lat = 'HDG'; }
    if (k === 'alt+') ap.alt = Math.min(fl.spec.ceil, ap.alt + 250); if (k === 'alt-') ap.alt = Math.max(100, ap.alt - 250);
    if (k === 'hdgm') { ap.lat = 'HDG'; ap.hdg = Math.round(s.psi / D); }
    if (k === 'nav') { ap.lat = 'NAV'; ap.appr = null; }
    if (k === 'appr') { // away from the centre line the approach is only armed: NAV flies to the initial fix, clear of the mountains
      ap.appr = geo.bestRunway(ap.dest, world.env.windDir, world.weatherInfo().wind);
      if (P.onApproach(s, ap.dest, ap.appr)) ap.lat = 'APPR'; else { ap.lat = 'NAV'; say(F.t('apprArmed'), 4000); }
    }
    if (k !== 'spd+' && k !== 'spd-' && !ap.on && !s.onGround) engage();
  }
  function engage() { const s = fl.s; s.ap.on = true; s.ap.thrI = s.throttle; s.stick.x = s.stick.y = 0; s.rudder = 0; UI.release(); }

  fl.setCamera = function (c, instant) {
    const prev = fl.cam;
    if (!camState) camState = Cam.createState(c);
    Cam.set(camState, c); fl.cam = c;
    if (!instant && !Cam.INTERIOR[c] && !Cam.INTERIOR[prev] && c !== 'tower' && c !== 'cinema' && prev !== 'tower' && prev !== 'cinema') blend = { t: 0, from: lastRel.slice() };
    else { blend = null; if (!instant) { const f = $('fade'); f.style.transition = 'none'; f.style.opacity = '1'; requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = '0'; })); } }
    const isDeck = !!Cam.DECK[c];
    if (isDeck) $('apPanel').classList.add('hidden');
    if (fl.model) { fl.model.setCabin(c === 'cabin', fl.cfg.pax, fl.cfg.seat); if (isDeck) fl.model.parts.cabinHide.forEach(m => m.setEnabled(false)); }
    if (isDeck && fl.active && !deck && fl.model) deck = F.cockpit.build(world.scene, fl.spec, fl.model.root);
    if (deck) deck.setEnabled(isDeck);
    $('cockpit').classList.toggle('hidden', !(isDeck && F.settings().panel2d));
    document.body.classList.toggle('deck', isDeck);
  };

  const seatIndex = () => { if (fl.cfg.seat != null) return fl.cfg.seat; const n = F.seatColumns(fl.spec).length; return Math.floor(fl.spec.seats / n * 0.4) * n; };
  const seatName = () => { const i = seatIndex(), n = F.seatColumns(fl.spec).length; return (Math.floor(i / n) + 1) + 'ABCDEFGHJK'[i % n]; };
  const camName = c => F.t('cam_' + c) + (c === 'cabin' ? ' · ' + seatName() : '');

  fl.action = function (a) {
    const s = fl.s;
    if (a === 'map') return F.app.openMap(true);
    if (a === 'settings') return F.app.pause('settings');
    if (a === 'pause') return F.app.pause('pause');
    if (!s || s.crashed) return;
    const [cmd, arg] = a.split(':');
    if (cmd === 'camera') { fl.setCamera(Cam.LIST[(Cam.LIST.indexOf(fl.cam) + 1) % Cam.LIST.length]); say(camName(fl.cam), 1600); }
    else if (cmd === 'cam') { fl.setCamera(arg); say(camName(fl.cam), 1600); }
    else if (cmd === 'info') $('info').classList.toggle('hidden');
    else if (cmd === 'atc') {
      $('atc').classList.toggle('hidden'); atcButtons();
      const port = nearestAirport(fl.s.lat, fl.s.lon).a, line = '🗼 ' + apName(port) + ' · ' + F.atc.freqText(port);
      if (!$('atc').classList.contains('hidden') && !$('atcLog').textContent.includes(line)) { const d = document.createElement('div'); d.className = 'freq'; d.textContent = line; $('atcLog').appendChild(d); }
    }
    else if (cmd === 'gear') { if (s.spec.fixedGear || s.onGround) say(F.t('gear') + ' ✓ (' + F.t(s.spec.fixedGear ? 'fixed' : 'onGround') + ')', 2500); else { s.gearDown = !s.gearDown; F.audio.gear(); } }
    else if (cmd === 'flapsDn') setFlaps(s.flaps + 1);
    else if (cmd === 'flapsUp') setFlaps(s.flaps - 1);
    else if (cmd === 'flap') setFlaps(+arg);
    else if (cmd === 'flapLever') setFlaps((s.flaps + 1) % 4);
    else if (cmd === 'park' || cmd === 'brake') { s.parking = !(s.parking || s.brake); s.brake = false; if (s.parking && s.gs > 3) say(F.t('parkMoving'), 2500); F.audio.lever(); }
    else if (cmd === 'spoiler') { s.spoiler = s.spoiler ? 0 : 1; s.spoilerArm = false; F.audio.lever(); }
    else if (cmd === 'spd') { const i = +arg; s.spoiler = i === 3 ? 1 : i === 2 ? 0.5 : 0; s.spoilerArm = i === 1; F.audio.lever(); }
    else if (cmd === 'ap') {
      if (arg) apAction(arg);
      else if (s.ap.on) { s.ap.on = false; $('apPanel').classList.add('hidden'); }
      else if (s.onGround) say('AP: ' + atcL(F.atcText.gnd).replace('{cs}, ', ''), 3000);
      else { s.ap.hdg = Math.round(s.psi / D); s.ap.lat = 'HDG'; if (s.ap.alt < s.alt) s.ap.alt = Math.round(s.alt / 50) * 50; engage(); if (!Cam.DECK[fl.cam]) $('apPanel').classList.remove('hidden'); }
    }
    else if (cmd === 'light') { fl.lights[arg] = !fl.lights[arg]; F.audio.lever(); }
    else if (cmd === 'lights') { const on = !LIGHTS.some(k => fl.lights[k]); for (const k of ['beacon', 'nav', 'strobe', 'landing']) fl.lights[k] = on; if (!on) fl.lights.taxi = fl.lights.dome = false; }
    else if (cmd === 'panelLight') { fl.panelLight = fl.panelLight >= 1 ? 0 : fl.panelLight + 0.5; say(F.t('panelLight') + ' ' + Math.round(fl.panelLight * 100) + '%', 1500); }
    else if (cmd === 'wiper') fl.wiper = !fl.wiper;
    else if (cmd === 'belts') { fl.belts = !fl.belts; F.audio.chime(); if (fl.belts) announce('belts'); }
    else if (cmd === 'chime') F.audio.chime();
    else if (cmd === 'panel2d') { const set = F.settings(); set.panel2d = !set.panel2d; F.app.persist(); $('cockpit').classList.toggle('hidden', !(Cam.DECK[fl.cam] && set.panel2d)); }
    else if (cmd === 'mayday') { if (!fl.fail(Object.keys(F.emergency.TYPES)[Math.floor(Math.random() * 4)])) say('✗', 1500); }
    else if (cmd === 'engines') toggleEngines();
    else if (cmd === 'doors') toggleDoors();
    else if (cmd === 'svc') service(arg);
    else if (cmd === 'refuel') refuel();
    else if (cmd === 'pushback') pushback();
    else if (cmd === 'rate') fl.rate = fl.rate >= (fl.s.ap.on && fl.s.agl > 3000 ? 64 : 16) ? 1 : fl.rate * 2; // long flights: up to 64× high up on the autopilot
    else if (cmd === 'skip') skipCruise();
    UI.sync(s, statusNow()); UI.refreshPops(); groundPanel();
  };
  function setFlaps(i) { const s = fl.s, n = clamp(i, 0, 3); if (n !== s.flaps) { s.flaps = n; F.audio.lever(); } }
  const statusNow = () => ({ rate: fl.rate, anyLight: LIGHTS.some(k => fl.lights[k]) });

  function toggleEngines() {
    const s = fl.s;
    if (s.engState === 'off') { if (P.setEngines(s, true)) say(F.t('engStarting'), 4000); else say(F.t('lowFuel'), 2500); }
    else if (!s.onGround) say(F.t('engAir'), 3000);
    else if (s.gs > 2) say(F.t('stopFirst'), 2500);
    else P.setEngines(s, false);
  }
  function toggleDoors() { const s = fl.s; if (s.onGround && s.gs < 1 && !s.push) fl.doors = !fl.doors; else say(F.t('doors') + ': ✗ (' + F.t('stopFirst') + ')', 2500); }

  /* the stand the aircraft is parked on, if any (position and heading must match) */
  function findStand() {
    const s = fl.s; if (!s.onGround || s.gs > 0.6 || s.push) return null;
    const { a, d } = nearestAirport(s.lat, s.lon); if (!a || d > 1500 || a.type === 'fiction') return null;
    for (let i = 0; i < O.stands(a).length; i++) {
      const gate = O.gateFor(a, fl.spec, i), p = O.parkedPose(a, gate);
      if (geo.haversine(s.lat, s.lon, p.lat, p.lon) < 28 && Math.abs(wrap(s.psi - p.hdg * D)) < 25 * D) return { a, gate };
    }
    return null;
  }
  function service(key) {
    if (!fl.stand) return say(F.t('needStand'), 3000);
    if (key === 'fuel' && fl.services.fuel.state === 'idle') { fl.info.fuelFrom = fl.s.fuel; if (fl.s.fuel > fl.spec.fuelMax * 0.88) return say('⛽ ✓', 2000); }
    O.request(fl.services, key);
  }
  function refuel() {
    if (fl.stand) return service('fuel');
    const s = fl.s, ap = geo.airports.find(x => geo.haversine(s.lat, s.lon, x.lat, x.lon) < 2500 && x.type !== 'fiction');
    if (s.onGround && s.gs < 1 && ap) F.app.refuel(); else say(F.t('refuel') + ': ✗ (' + F.t('stopFirst') + ')', 3000);
  }
  function pushback() {
    const s = fl.s, st = fl.stand;
    if (!st) return say(F.t('needStand'), 3000);
    if (fl.doors) return say(F.t('closeDoors'), 3000);
    if (!O.servicesClear(fl.services)) return say(F.t('clearServices'), 3000);
    const end = depEnd(st.a);
    fl.route = O.taxiRoute(st.a, st.gate, end.hdg); fl.wp = 1; fl.info.depEnd = end.hdg; fl.stand = null;
    O.startPushback(s, st.a, st.gate, end.hdg); fl.lights.beacon = true;
    atcLine(atcL(F.atcText.push).replace('{cs}', callsign()).replace('{rw}', rwNum(end.hdg))); say(F.t('pushbackGo'), 5000); F.audio.radio();
  }

  async function skipCruise() {
    const b = fl.cfg.to, flying = fl.s;
    if (F.earth && F.earth.loaded) await F.earth.ensure(b.lat, b.lon, 150);
    if (!fl.active || fl.s !== flying) return;
    const s = fl.s;
    const end = geo.bestRunway(b, world.env.windDir, world.weatherInfo().wind), back = (end.hdg + 180) % 360;
    const d = fl.spec.prop ? 12000 : 25000, p = geo.offset(b.lat, b.lon, back, b.len / 2 + d);
    const rest = geo.haversine(s.lat, s.lon, p.lat, p.lon);
    if (s.onGround || rest < 20000) return say(F.t('skipCruise') + ': ✗', 2500);
    if (fl.cfg.mission && fl.cfg.mission.way && fl.info.way < fl.cfg.mission.way.length) return say(F.t('mission') + ': ✗ ⏭', 2500);
    s.fuel = Math.max(fl.spec.fuelMax * 0.08, s.fuel - fl.fuelFor(fl.spec, rest / 1000) * 0.8); s.distance += rest; s.time += rest / fl.spec.cruise; s.airTime += rest / fl.spec.cruise;
    s.lat = p.lat; s.lon = p.lon; s.alt = b.elev + d * 0.0524; s.psi = end.hdg * D; s.phi = s.theta = 0;
    const v = fl.spec.prop ? 70 : 110; s.vel = [Math.sin(s.psi) * v, 0, Math.cos(s.psi) * v];
    s.flaps = 1; s.flapPos = 5; Object.assign(s.ap, { dest: b, appr: end, lat: 'APPR', on: true, thrI: 0.4 });
    if (F.earth) F.earth.activate(s.lat, s.lon);
    terrain.prime(s.lat, s.lon, s.alt);
    say('NAV → APPR · ' + apName(b) + ' RWY ' + rwNum(end.hdg));
  }

  /* ---------- pop-up menus and the ground panel ---------- */
  function menu(id) {
    const s = fl.s; if (!s) return [];
    if (id === 'camPop') return Cam.LIST.map(c => ({ act: 'cam:' + c, label: F.t('cam_' + c), on: fl.cam === c, close: true }));
    if (id === 'lightPop') return LIGHTS.map(k => ({ act: 'light:' + k, label: F.t('lt_' + k), on: fl.lights[k] })).concat({ act: 'panelLight', label: F.t('panelLight') + ' ' + Math.round(fl.panelLight * 100) + '%', on: fl.panelLight > 0 });
    return [
      { act: 'engines', label: F.t(s.engState === 'off' ? 'engStart' : 'engStop'), on: s.engState !== 'off' },
      { act: 'doors', label: F.t('doors'), on: fl.doors }, { act: 'refuel', label: '⛽ ' + F.t('refuel') }, { act: 'wiper', label: F.t('wiper'), on: fl.wiper },
      { act: 'belts', label: F.t('belts'), on: fl.belts }, { act: 'panel2d', label: F.t('panel2d'), on: F.settings().panel2d }, { act: 'park', label: F.t('parkBrake'), on: s.parking }, { act: 'chime', label: F.t('chime') }, { act: 'mayday', label: '🚨 ' + F.t('em_test'), close: true }
    ];
  }
  function groundPanel() {
    const s = fl.s; if (!s || !(fl.phase === 'parked' || fl.phase === 'pushback')) return;
    if (s.push) return UI.ground(F.t('ph_pushback') + ' ' + Math.round(s.push.t * 100) + '%', [{ act: 'engines', label: F.t(s.engState === 'off' ? 'engStart' : s.engState === 'starting' ? 'engStarting' : 'engStop'), on: s.engState === 'running' }]);
    const st = fl.stand, list = [{ act: 'engines', label: F.t(s.engState === 'off' ? 'engStart' : s.engState === 'starting' ? 'engStarting' : 'engStop'), on: s.engState === 'running', busy: s.engState === 'starting' }];
    if (st) {
      const full = (st.a.type === 'real' || st.a.type === 'intl') && !fl.spec.prop;
      for (const k of full ? ['bridge', 'fuel', 'baggage'] : ['stairs', 'bus', 'fuel', 'baggage']) {
        const v = fl.services[k], mark = v.state === 'arriving' ? ' →' : v.state === 'working' ? ' ' + Math.round(v.work * 100) + '%' : v.state === 'leaving' ? ' ←' : v.done ? ' ✓' : '';
        list.push({ act: 'svc:' + k, label: F.t('sv_' + k) + mark, on: v.state === 'ready', busy: v.state === 'arriving' || v.state === 'working' || v.state === 'leaving' });
      }
      list.push({ act: 'doors', label: F.t(fl.doors ? 'doorsOpen' : 'doorsClosed'), on: fl.doors });
      list.push({ act: 'pushback', label: F.t('pushback') });
    } else list.push({ act: 'doors', label: F.t(fl.doors ? 'doorsOpen' : 'doorsClosed'), on: fl.doors }, { act: 'refuel', label: F.t('refuel') });
    UI.ground(F.t('ground') + (st ? ' · ' + F.t('gate') + ' ' + st.gate.label : ''), list);
  }

  /* ---------- ATC ---------- */
  /* the radio has its own language: English unless the player chose another */
  const atcLang = () => (F.settings && F.settings().atcLang) || 'en';
  const atcL = o => o[atcLang()] || o.en;
  function atcSpeak(text, ms) { atcLine(text); F.audio.radio(); F.audio.speak(text, true, atcLang()); say(text, ms); }
  const callsign = () => fl.cfg.airline.code + ' ' + (100 + (fl.cfg.from.id.charCodeAt(0) * 7) % 800);
  function atcButtons() {
    const row = $('atcBtns'); row.textContent = '';
    for (const [k, label] of [['clr', 'bClr'], ['taxi', 'bTaxi'], ['takeoff', 'bTo'], ['land', 'bLand'], ['alt', 'bAlt'], ['traffic', 'bTraffic'], ['emerg', 'bEm']]) {
      const b = document.createElement('button'); b.textContent = atcL(F.atcText[label]); b.onclick = () => atc(k); row.appendChild(b);
    }
  }
  function atcLine(text, me) { const d = document.createElement('div'); d.textContent = (me ? '▶ ' : '📻 ') + text; $('atcLog').appendChild(d); $('atcLog').scrollTop = 1e6; }
  function atc(k) {
    const s = fl.s, cs = callsign(), near = nearestAirport(s.lat, s.lon).a;
    const port = k === 'land' && geo.haversine(s.lat, s.lon, fl.cfg.to.lat, fl.cfg.to.lon) < 80000 ? fl.cfg.to : near;
    const rw = rwNum(depEnd(port).hdg);
    const fill = t => atcL(F.atcText[t]).replace('{cs}', cs).replace('{ap}', apName(port)).replace('{rw}', rw);
    if (k === 'alt' || k === 'traffic') {
      atcLine(cs + ' — ' + atcL(F.atcText[k === 'alt' ? 'bAlt' : 'bTraffic']), true); F.audio.radio();
      let text;
      if (k === 'alt') {
        if (s.onGround) text = fill('gnd');
        else {
          const dest = fl.cfg.to, x = F.atc.altitude(s.alt, s.ap.alt, geo.haversine(s.lat, s.lon, dest.lat, dest.lon) / 1000, dest.elev);
          text = fill('alt').replace('{alt}', x.feet).replace('{how}', atcL(F.atc.how[x.how])).replace('{hdg}', String(Math.round(geo.bearing(s.lat, s.lon, dest.lat, dest.lon))).padStart(3, '0'));
        }
      } else {
        const others = [...(ai ? ai.list : []), ...[...F.net.players.values()].filter(p => p.lat != null)];
        const x = F.atc.traffic({ lat: s.lat, lon: s.lon, hdg: s.psi / D }, others, geo);
        text = x ? fill('traffic').replace('{clock}', x.clock).replace('{nm}', x.nm).replace('{alt}', x.feet) : fill('clear');
      }
      setTimeout(() => { if (fl.active) atcSpeak(text); }, 900);
      return;
    }
    if (k !== 'emerg') { atcLine(cs + ' — ' + atcL(F.atcText[{ clr: 'bClr', taxi: 'bTaxi', takeoff: 'bTo', land: 'bLand' }[k]]), true); F.audio.radio(); }
    let reply = k;
    if (k === 'clr' || k === 'taxi' || k === 'takeoff') {
      const step = { clr: 0, taxi: 1, takeoff: 2 }[k];
      if (!s.onGround) reply = 'air'; else if (fl.info.atc < step) reply = 'order'; else fl.info.atc = Math.max(fl.info.atc, step + 1);
    } else if (k === 'land') { if (s.onGround) reply = 'gnd'; else if (geo.haversine(s.lat, s.lon, port.lat, port.lon) > 45000) reply = 'far'; else fl.info.landClr = port.id; }
    else return mayday(null);
    setTimeout(() => { if (fl.active) { const text = fill(reply); atcSpeak(text); } }, 900);
  }
  function announce(k) { const text = F.L(F.paText[k]).replace('{ap}', apName(fl.cfg.to)).replace('{al}', fl.cfg.airline.name); say(text); F.audio.speak(text); }

  /* ---------- events ---------- */
  function events() {
    const s = fl.s, I = fl.info;
    while (s.events.length) {
      const e = s.events.shift();
      if (e.type === 'liftoff') {
        if (I.atc < 3 && !I.took && !I.emergency) { I.violations++; const t = atcL(F.atcText.viol).replace('{cs}', fl.cfg.airline.code); atcLine(t); say(t); }
        I.took = true; I.landed = null; F.app.achieve('takeoff');
      }
      if (e.type === 'touchdown') {
        F.audio.thud(e.fpm > 600); F.audio.screech(); I.landed = e;
        say(F.t('landingRate') + ': ' + e.fpm + ' fpm' + (e.runway ? ' · ' + e.runway : ''));
        if (e.runway) { F.app.achieve('landing'); if (e.fpm < 180) F.app.achieve('butter'); arrivalGate(); }
      }
      if (e.type === 'bounce') F.audio.thud(false);
      if (e.type === 'flameout') say(F.t('lowFuel'), 5000);
      if (e.type === 'pushbackDone') say(F.t('pushbackDone'), 7000);
      if (e.type === 'fault') F.report('physics', 'flight state reset after a non-finite value', fl.spec.id + ' alt ' + Math.round(s.alt));
      if (e.type === 'crash') { F.audio.thud(true); const key = { gear: 'gearC', bank: 'bankC' }[e.why] || e.why; fl.crashWhy = F.t(key);
        /* a wreck burns until the fire brigade is done; then the report */
        if (!fl.em) fl.em = F.emergency.start('engfire', 1);
        fl.em.fire = true; fl.em.rescue = { t: 0 }; fl.plan = null; fl.setCamera('orbit', true); say(F.t(key), 8000); banner(); }
    }
  }
  /* after landing: assign a stand and draw the way to it */
  function arrivalGate() {
    const s = fl.s, { a } = nearestAirport(s.lat, s.lon);
    const gate = O.gateFor(a, fl.spec, (a.id.charCodeAt(0) + fl.cfg.from.id.charCodeAt(1)) % 4);
    if (!gate) return;
    const along = geo.rwyCoords(a, s.lat, s.lon).along, dir = Math.cos(s.psi - a.hdg * D) > 0 ? 1 : -1;
    const exits = [-0.4, 0, 0.4].map(k => k * a.len).filter(z => (z - along) * dir > 250).sort((p, q) => (p - q) * dir);
    const z = exits.length ? exits[0] : dir * 0.4 * a.len;
    fl.route = [[0, along], [0, z], [142, z], [142, gate.z], [gate.x, gate.z]].map(q => { const g = O.toGeo(a, q[0], q[1]); return [g.lat, g.lon]; });
    fl.wp = 1; fl.info.arrivalGate = gate.label; fl.services = O.createServices(); world.reserved = { id: a.id, z: gate.z };
    atcLine(atcL(F.atcText.gateAssign).replace('{cs}', callsign()).replace('{g}', gate.label));
  }
  /* the flight school: the current step on screen, ticked when the aircraft really does it */
  let lessonShown = '';
  function lessonStep(dt) {
    const a = fl.lesson, s = fl.s, I = fl.info; if (!a) return;
    if (!s.crashed && a.step(dt, s, { landed: I.landed, mayday: !!fl.em, dist: (la, lo) => geo.haversine(s.lat, s.lon, la, lo) })) {
      F.audio.chime();
      if (a.done) { const score = a.score(I.landed); fl.lesson = null; $('school').classList.add('hidden'); setTimeout(() => { if (fl.active) F.app.lessonDone(a.lesson.id, score); }, 1200); return; }
    }
    const st = a.lesson.steps[a.i], text = '🎓 ' + (a.i + 1) + '/' + a.lesson.steps.length + ' · ' + F.L(st.text);
    if (text !== lessonShown || !$('school').textContent) $('school').textContent = lessonShown = text;
  }
  /* what the aircraft flies over for the first time */
  function explore(dt) {
    if ((fl.discT -= dt) > 0) return;
    fl.discT = 3;
    const s = fl.s; if (s.onGround) return;
    const found = F.app.discover(s.lat, s.lon);
    if (found.length) say('🧭 ' + found.slice(0, 3).map(x => F.L(x.name)).join(' · '), 4000);
    if (Math.abs(s.lat) > 66.5) F.app.achieve('arctic');
  }
  function progress(dt) {
    const s = fl.s, I = fl.info, m = fl.cfg.mission;
    explore(dt / (fl.rate || 1));
    I.maxClimb = Math.max(I.maxClimb, s.alt - I.startAlt);
    const nearTo = (lat, lon, r) => !s.onGround && geo.haversine(s.lat, s.lon, lat, lon) < r;
    if (nearTo(38.388, 69.325, 5000)) F.app.achieve('norak');
    if (nearTo(37.7108, 68.8311, 4000)) F.app.achieve('vakhsh');
    if (m && m.way && I.way < m.way.length) {
      const w = m.way[I.way];
      if (nearTo(w.lat, w.lon, w.r) && (!m.minAlt || s.alt > m.minAlt)) { I.way++; F.audio.chime(); say(F.t('mission') + ' ✓ ' + I.way + '/' + m.way.length); }
    }
    const dest = fl.cfg.to, dist = geo.haversine(s.lat, s.lon, dest.lat, dest.lon);
    const pa = k => { F.audio.chime(); announce(k); };
    if (I.took && !I.upSaid && s.agl > 600) { I.upSaid = true; fl.belts = false; pa('up'); }
    if (I.upSaid && !I.downSaid && dist < 30000 && s.vs < -1) { I.downSaid = true; fl.belts = true; pa('down'); }
    if (!I.turbSaid && !s.onGround && world.weatherInfo().turb > 0.5) { I.turbSaid = true; pa('turb'); }
    if (!s.onGround && s.shake > 0.2 && world.weatherInfo().turb > 0.5 && !fl.belts) I.beltsInTurb = false;
    /* call-outs */
    const ra = ft(s.agl);
    if (!s.onGround && s.vs < -0.5 && I.airborneLong) for (const h of [500, 100, 50, 40, 30, 20, 10]) if (I.lastRa > h && ra <= h) F.audio.callout(String(h));
    I.lastRa = ra; if (s.agl > 200) I.airborneLong = true;
    if (s.onGround && !I.rotateSaid && !I.took && s.ias >= P.vRotate(s)) { I.rotateSaid = true; F.audio.callout('rotate'); say('VR — ' + F.t('vrRotate'), 2500); }
    if (I.took && s.onGround && s.gs < 1 && I.landed && !I.ended && !fl.em && !fl.cfg.lesson) {
      I.ended = true; fl.rate = 1;
      const near = geo.airports.find(a => geo.haversine(s.lat, s.lon, a.lat, a.lon) < a.len / 2 + 600);
      pa('bye'); setTimeout(() => { if (fl.active) F.app.landed(near || null); }, 1500);
    }
    if (!s.onGround) I.ended = false;
    /* ground services */
    fl.stand = findStand();
    O.stepServices(fl.services, dt, (key, share) => {
      if (key === 'fuel') { const add = share * Math.max(0, fl.spec.fuelMax * 0.9 - I.fuelFrom); F.app.addFuel(add); }
      if (key === 'baggage' && I.bags > 0) s.payload += share * I.bags;
      if ((key === 'bridge' || key === 'stairs' || key === 'bus') && fl.services[key].work >= 1 && fl.doors) say(F.t('boarded'), 3000);
    });
    if (fl.services.baggage.done) I.bags = 0;
    /* chocks in: the aircraft cannot move while equipment is still attached */
    if (!O.servicesClear(fl.services) && s.onGround && !s.push) {
      if (s.gs < 3) { if (!s.parking || s.throttle > 0.25) { s.parking = true; if (s.throttle > 0.25) setThrottle(0.25); say(F.t('clearServices'), 2500); } }
      else fl.services = O.createServices();
    }
    if (fl.doors && s.gs > 3) fl.doors = false;
    /* taxi guidance */
    if (fl.route && fl.wp < fl.route.length && s.onGround && !s.push && geo.haversine(s.lat, s.lon, fl.route[fl.wp][0], fl.route[fl.wp][1]) < 25) fl.wp++;
    if (!s.onGround) fl.route = null;
  }

  /* ---------- guidance: localizer / glide slope, centre line, taxi arrow ---------- */
  function ilsNow() {
    const s = fl.s, dest = s.ap.dest || fl.cfg.to;
    if (s.onGround) return null;
    const d = geo.haversine(s.lat, s.lon, dest.lat, dest.lon); if (d > 30000 || s.alt - dest.elev > 2000) return null;
    const end = s.ap.appr || depEnd(dest), c = geo.rwyCoords({ lat: dest.lat, lon: dest.lon, hdg: end.hdg }, s.lat, s.lon);
    const x = -dest.len / 2 + 300 - c.along;
    if (x < -600 || Math.abs(wrap(s.psi - end.hdg * D)) > 100 * D) return null;
    const h = s.alt - s.spec.gearH - dest.elev;
    return { loc: -c.across / (Math.max(400, x + dest.len) * Math.tan(2.5 * D)), gs: x > 100 ? (Math.atan2(h, x) / D - 3) / 0.7 : null, across: c.across, x, id: dest.id, rw: rwNum(end.hdg) };
  }
  function guideNow(ils) {
    const s = fl.s;
    if (ils && fl.phase === 'landing') return { loc: ils.loc, gs: ils.gs, text: 'ILS ' + ils.id + ' RWY ' + ils.rw + ' · ' + (ils.x / 1000).toFixed(1) + ' km' };
    if (!s.onGround) return null;
    const rw = P.runwayAt(s.lat, s.lon);
    if (rw && (fl.phase === 'takeoff' || fl.phase === 'landing')) {
      const dir = Math.cos(s.psi - rw.hdg * D) > 0 ? 1 : -1, c = geo.rwyCoords(rw, s.lat, s.lon), off = c.across * dir, left = dir > 0 ? rw.len / 2 - c.along : rw.len / 2 + c.along;
      return { loc: -off / (rw.width / 2), gs: null, text: (Math.abs(off) < 1 ? '│ ' : off > 0 ? '← ' : '→ ') + Math.round(Math.abs(off)) + ' m · ' + Math.round(Math.max(0, left)) + ' m ▸' };
    }
    if (fl.route && fl.wp < fl.route.length && (fl.phase === 'taxi' || fl.phase === 'pushback')) {
      const p = fl.route[fl.wp], rel = wrap(geo.bearing(s.lat, s.lon, p[0], p[1]) * D - s.psi) / D, d = geo.haversine(s.lat, s.lon, p[0], p[1]);
      const arrow = Math.abs(rel) < 15 ? '↑' : rel > 135 ? '↷' : rel < -135 ? '↶' : rel > 0 ? '↱' : '↰';
      return { loc: rel / 60, gs: null, text: F.t('ph_taxi') + ' ' + arrow + ' ' + Math.round(d) + ' m · ' + Math.round(kt(s.gs)) + ' kt' + (s.gs > 13 ? ' ⚠︎' : '') };
    }
    return null;
  }

  /* landing help: the advice under the needles, and gates in the sky along the glide path */
  function helped(ils) {
    const s = fl.s;
    if (!ils || s.onGround || fl.phase === 'takeoff' || fl.phase === 'climb') return guideNow(ils);
    const dest = s.ap.dest || fl.cfg.to;
    const tips = F.approach.advice({ x: ils.x, h: s.alt - s.spec.gearH - dest.elev, across: ils.across, ias: s.ias, vref: P.vRef(s), vs: s.vs, gear: s.gearDown, flaps: s.flapPos });
    return { loc: ils.loc, gs: ils.gs, text: (s.ap.on ? 'AP · ' : tips.map(k => F.t('tip_' + k)).join(' · ') + ' · ') + 'RWY ' + ils.rw + ' · ' + Math.max(0, ils.x / 1000).toFixed(1) + ' km' };
  }
  let gates = null, gateMat = null;
  function gateMeshes() {
    if (gates) return gates;
    gateMat = new BABYLON.StandardMaterial('gateMat', world.scene);
    gateMat.disableLighting = true; gateMat.alpha = 0.75; gateMat.fogEnabled = false;
    gates = Array.from({ length: 9 }, () => {
      const root = new BABYLON.TransformNode('gate', world.scene);
      for (const [w, h, x, y] of [[64, 1.6, 0, 18], [64, 1.6, 0, -18], [1.6, 36, -32, 0], [1.6, 36, 32, 0]]) {
        const bar = BABYLON.MeshBuilder.CreateBox('gateBar', { width: w, height: h, depth: 1.6 }, world.scene);
        bar.parent = root; bar.position.set(x, y, 0); bar.material = gateMat; bar.isPickable = false;
      }
      return root;
    });
    return gates;
  }
  function updateGates() {
    const s = fl.s, set = F.settings(), ils = set.hudGates !== false && fl.phase !== 'takeoff' && fl.phase !== 'climb' ? ilsNow() : null;
    if (!ils) { if (gates) for (const g of gates) g.setEnabled(false); return; }
    const dest = s.ap.dest || fl.cfg.to, hdg = (s.ap.appr || depEnd(dest)).hdg, cos = Math.cos(s.lat * D), list = F.approach.gates(geo, dest, hdg), meshes = gateMeshes();
    const on = Math.abs(ils.loc) < 0.4 && ils.gs != null && Math.abs(ils.gs) < 0.6;
    gateMat.emissiveColor = on ? new BABYLON.Color3(0.15, 0.95, 0.35) : new BABYLON.Color3(1, 0.72, 0.1);
    list.forEach((g, i) => {
      const m = meshes[i], ahead = g.out < ils.x - 80;
      m.setEnabled(ahead); if (!ahead) return;
      m.position.set((((g.lon - s.lon + 540) % 360) - 180) * geo.MLON * cos, g.y + s.spec.gearH, (g.lat - s.lat) * geo.MLAT); // the eye follows the aircraft's centre, a little above its wheels
      m.rotation.y = hdg * D;
    });
  }

  let worldTick = 0;
  /* ---------- per frame ---------- */
  fl.frame = function (dt) {
    time += dt;
    const s = fl.s, wx = world.weatherInfo(), wind = windNow();
    if (!fl.paused) {
      UI.frame(dt, s);
      const parked = s.onGround && s.gs < 0.5 && s.parking && !s.push; // time may run faster while waiting at the stand
      if (s.agl < 250 && !s.ap.on && !parked && fl.rate > 2) fl.rate = 1;
      const nearRidge = s.agl < 1200 && s.ground > 1500 ? 0.15 : 0;
      if (F.net.status === 'online' && F.net.players.size) fl.rate = 1; // flying with others: everyone shares the same clock
      const env = { wind, turb: Math.min(1, wx.turb + nearRidge * (wx.wind / 8)), gust: wx.gust, shear: wx.shear, surface: world.surface() };
      for (let i = 0; i < fl.rate; i++) { if (s.push) O.stepPushback(s, dt); P.advance(s, dt, env); }
      world.env.hour = (world.env.hour + dt * fl.rate / 3600) % 24; // the sun moves with the flight clock: sunrise and sunset happen en route
      events(); progress(dt * fl.rate); lessonStep(dt * fl.rate);
      if (s.ap.on) UI.throttle(s.throttle);
      F.net.sendState(s, fl.spec.id);
    }
    fl.phase = O.phaseOf(s);
    if (F.earth && F.earth.loaded && (worldTick -= dt) <= 0) { // ground and airports ahead
      worldTick = 2;
      F.earth.ensure(s.lat, s.lon, 350).then(fresh => { if (fresh) terrain.invalidate(); });
      F.earth.activate(s.lat, s.lon);
      if (F.tiles && s.alt < 7000) F.tiles.ensure(s.lat, s.lon).then(fresh => { if (fresh) terrain.invalidate(); }); // higher up the fine ground cannot be seen
    }
    stepEmergency(dt);
    if (fl.em && !emFx) emFx = F.emergency.createFx(world.scene, geo);
    if (emFx) emFx.frame({ em: fl.em, s, spec: fl.spec, dt: fl.paused ? 0 : dt, rate: fl.rate, time });
    terrain.setShadow(world.cloudShadow);
    terrain.update(s.lat, s.lon, s.alt, 7);
    world.update(s.lat, s.lon, s.alt, s.agl, dt, time, wind);
    placeModel(fl.model, s, 0, 0);
    if (world.shadows && shadowed !== world.shadows) { shadowed = world.shadows; fl.model.root.getChildMeshes().forEach(m => { if (!(m.metadata && m.metadata.deck)) shadowed.addShadowCaster(m); }); }
    fl.model.update(s, time, fl.lights, fl.doors, dt);
    updateGates();
    const landingOn = fl.lights.landing && s.gearPos > 0.5 || fl.lights.taxi && s.onGround;
    world.setLandingLight(landingOn ? { psi: s.psi, pitch: s.theta, y: s.alt - s.spec.gearH * 0.3, ahead: fl.spec.len * 0.5 + 2, wide: !fl.lights.landing } : null);
    updateRemote(dt); updateTraffic(fl.paused ? 0 : dt * fl.rate);
    /* draw the ground equipment of the stand we are on, or have just left */
    const near = nearestAirport(s.lat, s.lon), here = fl.stand || (s.push && fl.lastStand) || null;
    if (here) fl.lastStand = here;
    const show = here || (fl.lastStand && s.onGround && near.a === fl.lastStand.a ? fl.lastStand : null);
    ground.update({ s, a: show && show.a, gate: show && show.gate, spec: fl.spec, services: fl.services, t: time, lat: s.lat, lon: s.lon, doors: fl.doors, pax: fl.cfg.pax || 0 });
    updateCamera(dt, near.a);
    const inside = fl.cam === 'cabin' ? 'cabin' : Cam.DECK[fl.cam] ? 'deck' : null;
    const rain = world.env.weather === 'rain' || world.env.weather === 'storm' ? 1 : 0;
    fx.frame(dt, { weather: world.env.weather, tas: s.tas, alt: s.alt, deck: inside === 'deck', inside, wiper: fl.wiper, flash: world.env.flash, time, onThunder: d => F.audio.thunder(d) });
    const warns = P.warnings(s);
    F.audio.update(fl.paused || s.crashed ? null : { s, rain, inside, wiper: fl.wiper, braking: (s.brake || s.brakeAxis > 0) && s.onGround && s.gs > 8 });
    if (!fl.paused && warns.length) F.audio.warn(warns[0]);
    if (msgTimer > 0 && (msgTimer -= dt) <= 0) $('msg').textContent = '';
    hudTick++;
    if (deck && Cam.DECK[fl.cam]) { deck.setLighting(world.night, fl.panelLight, fl.lights.dome); deckUpdate(dt, warns); }
    if (hudTick % 4 === 0) hud(warns);
    update2d(false, warns);
  };

  function context(warns) {
    const s = fl.s, dest = fl.cfg.to, dist = geo.haversine(s.lat, s.lon, dest.lat, dest.lon);
    return { s, spec: fl.spec, cfg: fl.cfg, dest, dist, eta: s.gs > 20 ? Math.round(dist / s.gs / 60) : null, fuelPct: Math.round(s.fuel / fl.spec.fuelMax * 100), fd: P.director(s), warn: warns || P.warnings(s), ils: ilsNow(),
      lights: fl.lights, doors: fl.doors, belts: fl.belts, wiper: fl.wiper, panelLight: fl.panelLight, panel2d: F.settings().panel2d, emergency: fl.info.emergency,
      taxi: s.onGround && s.gs < 30 && (fl.phase === 'taxi' || fl.phase === 'parked' || fl.phase === 'pushback'), route: s.onGround ? fl.route : null, windDir: world.env.windDir, windKt: kt(world.weatherInfo().wind) };
  }
  function deckUpdate(dt, warns) {
    const E = Cam.eyePoint(fl.spec), x = fl.cam === 'captain' ? -0.5 : fl.cam === 'fo' ? 0.5 : 0, back = fl.cam === 'cockpit';
    deck.update(context(warns), dt, { base: E, eye: [x, back ? 0.06 : 0, back ? -0.28 : 0], time });
  }
  let mcpRegions = [], t2d = 0;
  function update2d(force, warns) {
    if ($('cockpit').classList.contains('hidden') && !force) return;
    if (!force && ++t2d % 6) return;
    if ($('cockpit').classList.contains('hidden')) return;
    const c = context(warns), I = F.instruments;
    I.pfd($('pfd').getContext('2d'), c); I.nd($('nd').getContext('2d'), c); I.eicas($('eicas').getContext('2d'), c); mcpRegions = I.mcp($('mcp2').getContext('2d'), c);
  }

  function placeModel(model, st, x, z) {
    model.root.position.set(x, st.alt, z);
    if (!model.root.rotationQuaternion) model.root.rotationQuaternion = new BABYLON.Quaternion();
    BABYLON.Quaternion.RotationYawPitchRollToRef(st.psi, -st.theta, -st.phi, model.root.rotationQuaternion);
  }
  /* computer-flown traffic: the nearest few are drawn, all are on the maps and known to ATC */
  let ai = null;
  const aiModels = new Map();
  function updateTraffic(dt) {
    const s = fl.s, level = (F.settings && F.settings().traffic) || 'low';
    if (!ai) ai = F.traffic.create({ geo, airports: () => geo.airports, aircraft: F.aircraft, airlines: F.airlines });
    ai.step(dt, s, level);
    const cos = Math.cos(s.lat * D), limit = { low: 1, medium: 2, high: 3, ultra: 5 }[(F.settings && F.settings().quality) || 'medium'] || 2;
    const near = ai.list.map(p => ({ p, d: geo.haversine(s.lat, s.lon, p.lat, p.lon) })).filter(x => x.d < 12000).sort((a, b) => a.d - b.d).slice(0, limit).map(x => x.p);
    for (const [id, r] of aiModels) if (!near.some(p => p.id === id)) { r.dispose(); aiModels.delete(id); }
    for (const p of near) {
      let m = aiModels.get(p.id);
      if (!m) { m = F.build3D(world.scene, p.spec, p.airline); aiModels.set(p.id, m); break; } // one new model a frame
      placeModel(m, p, (((p.lon - s.lon + 540) % 360) - 180) * geo.MLON * cos, (p.lat - s.lat) * geo.MLAT);
      m.update({ gearPos: p.gear ? 1 : 0, flapPos: p.kind === 'arrival' ? 30 : 0, p: 0, q: 0, rudder: 0, spoiler: 0, engine: 0.6, stick: { x: 0, y: 0 } }, time, true, false, dt);
    }
  }
  function clearTraffic() { for (const r of aiModels.values()) r.dispose(); aiModels.clear(); ai = null; }
  fl.traffic = () => (ai ? ai.list : []);
  fl.zoom = ratio => Cam.pinch(camState, ratio);
  function updateRemote(dt) {
    const s = fl.s, cos = Math.cos(s.lat * D);
    for (const [id, p] of F.net.players) {
      if (p.lat == null) continue;
      let r = remote.get(id);
      if (!r) { r = { model: F.build3D(world.scene, F.getAircraft(p.ac), F.airlines.find(a => a.name === p.airline) || { name: p.airline || 'Pilot', code: String(p.airline || '??').slice(0, 2).toUpperCase(), c1: '#2450a4', c2: '#e8b93c', shape: 'wing' }), lat: p.lat, lon: p.lon, alt: p.alt }; remote.set(id, r); }
      const k = Math.min(1, dt * 6); r.lat += (p.lat - r.lat) * k; r.lon += (p.lon - r.lon) * k; r.alt += (p.alt - r.alt) * k;
      placeModel(r.model, { alt: r.alt, psi: p.psi, theta: p.theta, phi: p.phi }, (r.lon - s.lon) * geo.MLON * cos, (r.lat - s.lat) * geo.MLAT);
      r.model.update({ gearPos: p.gear, flapPos: 0, p: 0, q: 0, rudder: 0, spoiler: 0, engine: 0.5, stick: { x: 0, y: 0 } }, time, true, false, dt);
    }
    for (const [id, r] of remote) if (!F.net.players.has(id)) { r.model.dispose(); remote.delete(id); }
  }

  function updateCamera(dt, best) {
    const s = fl.s, cam = world.camera, V = p => new BABYLON.Vector3(p[0], p[1], p[2]);
    const seat = F.seatPos(fl.spec, seatIndex());
    const p = Cam.pose(camState, s, fl.spec, { seat, time, best, ground: geo.height });
    const shake = fl.paused ? 0 : s.shake * (p.interior ? 0.025 : 0.1), jitter = () => (Math.random() - 0.5) * shake;
    cam.fov = p.fov; cam.minZ = p.minZ;
    if (!p.interior && fl.cam !== 'tower' && best && best.type !== 'fiction') keepOutside(p.pos, best);
    if (p.interior) {
      const q = BABYLON.Quaternion.RotationYawPitchRoll(s.psi, -s.theta, -s.phi);
      cam.position.set(p.pos[0] + jitter(), p.pos[1] + jitter(), p.pos[2] + jitter());
      cam.rotationQuaternion = q.multiply(BABYLON.Quaternion.RotationYawPitchRoll(p.lookYaw, p.lookPitch, 0));
      cam.updateUpVectorFromRotation = true;
      return;
    }
    cam.rotationQuaternion = null; cam.updateUpVectorFromRotation = false; cam.upVector = V([0, 1, 0]);
    let rel = [p.pos[0], p.pos[1] - s.alt, p.pos[2]];
    if (blend) { blend.t += dt / 0.7; if (blend.t >= 1) blend = null; else { const e = blend.t * blend.t * (3 - 2 * blend.t); rel = rel.map((v, i) => blend.from[i] + (v - blend.from[i]) * e); } }
    lastRel = rel;
    cam.position.copyFrom(V([rel[0] + jitter(), rel[1] + s.alt + jitter(), rel[2] + jitter()])); cam.setTarget(V(p.target));
  }

  /* an outside camera near the terminals stays on the airside of them */
  function keepOutside(pos, a) {
    const s = fl.s, limit = O.layout(a).front - 12;
    const g = geo.rwyCoords(a, s.lat + pos[2] / geo.MLAT, s.lon + pos[0] / (geo.MLON * Math.cos(s.lat * D))), me = geo.rwyCoords(a, s.lat, s.lon);
    if (g.across <= limit || me.across > limit || pos[1] > a.elev + 32 || Math.abs(g.along) > 660) return;
    const k = (limit - me.across) / (g.across - me.across);
    pos[0] *= k; pos[2] *= k; pos[1] = s.alt + (pos[1] - s.alt) * k + (1 - k) * 9; // closer, and a little higher
  }

  /* ---------- HUD ---------- */
  function hud(warns) {
    const s = fl.s, dest = fl.cfg.to, dist = geo.haversine(s.lat, s.lon, dest.lat, dest.lon), hdg = Math.round(s.psi / D) % 360, set = F.settings();
    const fuelPct = Math.round(s.fuel / fl.spec.fuelMax * 100), eta = s.gs > 20 ? Math.round(dist / s.gs / 60) : null, t = Math.floor(s.time);
    UI.setPhase(fl.phase, set.hudCtx, !!Cam.DECK[fl.cam]);
    UI.hud({
      hSpd: String(Math.round(kt(s.onGround ? Math.max(s.ias, s.gs) : s.ias))), hAlt: String(Math.round(ft(s.alt))), hHdg: String(hdg).padStart(3, '0'),
      hVs: (s.vs >= 0 ? '+' : '−') + Math.abs(Math.round(ft(s.vs) * 6) * 10), hVspd: s.onGround ? 'VR ' + Math.round(kt(P.vRotate(s))) : 'GS ' + Math.round(kt(s.gs)),
      hAgl: s.onGround ? 'GND' : 'AGL ' + Math.round(ft(s.agl)), hMach: 'M ' + s.mach.toFixed(2), hDist: dest.id + ' ' + String(Math.round(geo.bearing(s.lat, s.lon, dest.lat, dest.lon))).padStart(3, '0') + '°',
      cFuel: '⛽' + fuelPct + '%', cEng: 'ENG ' + (s.engState === 'running' ? Math.round(s.engine <= 0.05 ? 21 : 21 + (s.engine - 0.05) / 0.95 * 79) + '%' : s.engState === 'starting' ? '…' : 'OFF'),
      cWind: '🌬' + String(world.env.windDir).padStart(3, '0') + '°/' + Math.round(kt(world.weatherInfo().wind)), cTime: '⏱' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'),
      cDist: (dist / 1000).toFixed(dist < 20000 ? 1 : 0) + ' km', cEta: 'ETA ' + (eta == null ? '—' : eta + ' min'), phase: F.t('ph_' + fl.phase)
    });
    $('mini').classList.toggle('hidden', !set.hudMap); $('pfdTop').classList.toggle('hidden', !set.hudData); $('chips').classList.toggle('hidden', !set.hudExtra); $('phase').classList.toggle('hidden', !set.hudData);
    let warn = '';
    if (warns.length) warn = F.t(warns[0]);
    $('warn').textContent = warn;
    UI.guide(set.hudGuide ? helped(ilsNow()) : null);
    UI.sync(s, statusNow()); UI.refreshPops(); groundPanel();
    $('bSkip').classList.toggle('hidden', s.onGround || dist < 45000);
    if (hudTick % 12 === 0 && set.hudMap) UI.miniMap({ s, dest, route: fl.route, traffic: [...F.net.players.values()].filter(p => p.lat != null) });
    if (!$('info').classList.contains('hidden')) {
      $('info').textContent = '';
      for (const line of [fl.spec.name + ' · ' + fl.cfg.airline.name, apName(fl.cfg.from) + ' → ' + apName(dest), 'ETA ' + (eta == null ? '—' : eta) + ' min · GS ' + Math.round(kt(s.gs)) + ' kt · M' + s.mach.toFixed(2),
        'FUEL ' + Math.round(s.fuel) + ' kg (' + fuelPct + '%)', 'GW ' + (P.mass(s) / 1000).toFixed(1) + ' t · PAX ' + (fl.cfg.pax || 0), 'WIND ' + world.env.windDir + '° / ' + Math.round(kt(world.weatherInfo().wind)) + ' kt',
        'VS1 ' + Math.round(kt(P.vStall(s))) + ' · VR ' + Math.round(kt(P.vRotate(s))) + ' · VREF ' + Math.round(kt(P.vRef(s))), s.lat.toFixed(4) + '°N ' + s.lon.toFixed(4) + '°E']) {
        const d = document.createElement('div'); d.textContent = line; $('info').appendChild(d);
      }
    }
    for (const [id, v] of [['aSpd', 'SPD ' + Math.round(kt(s.ap.spd))], ['aHdg', 'HDG ' + String(Math.round(s.ap.hdg)).padStart(3, '0')], ['aAlt', 'ALT ' + Math.round(ft(s.ap.alt))]]) $(id).textContent = v;
  }
  fl.sync = function () { if (fl.s) { hud(P.warnings(fl.s)); $('cockpit').classList.toggle('hidden', !(Cam.DECK[fl.cam] && F.settings().panel2d)); } };
  fl.deck = () => deck;
})();
