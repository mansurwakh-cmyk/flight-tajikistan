/* physics.js — aerodynamics, wind and shear, ground handling, engines, warnings and autopilot. No DOM / no Babylon. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D = Math.PI / 180, g = 9.81, IDLE = 0.05;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const FLAPS = [{ deg: 0, cl: 0, cd: 0 }, { deg: 5, cl: 0.4, cd: 0.012 }, { deg: 15, cl: 0.7, cd: 0.035 }, { deg: 30, cl: 1.1, cd: 0.08 }];
  const SURFACE = { dry: { roll: 0.018, brake: 0.36 }, wet: { roll: 0.02, brake: 0.22 }, snow: { roll: 0.035, brake: 0.13 } };

  function create(spec, o) {
    const geo = F.geo;
    const s = {
      spec, lat: o.lat, lon: o.lon, alt: 0, vel: [0, 0, 0], psi: (o.hdg || 0) * D, theta: 0, phi: 0, p: 0, q: 0, r: 0,
      throttle: 0, engine: IDLE, engState: 'running', n2: 0.6, flaps: 0, flapPos: 0, gearDown: true, gearPos: 1,
      brake: false, brakeAxis: 0, parking: true, spoiler: 0, spoilerArm: false, spoilerPos: 0,
      fuel: o.fuel != null ? o.fuel : spec.fuelMax * 0.4, payload: o.payload || 0,
      stick: { x: 0, y: 0 }, rudder: 0, gammaHold: 0, onGround: true, crashed: null, stall: false, overspeed: false, push: null,
      time: 0, airTime: 0, liftT: -99, events: [], maxG: 1, gload: 1, maxBank: 0, distance: 0, bounces: 0, shake: 0,
      windNow: [0, 0, 0], shearNow: 0,
      ap: { on: false, lat: 'HDG', hdg: o.hdg || 0, alt: 3000, spd: spec.cruise * 0.7, dest: null, appr: null, thrI: 0.5 },
      ias: 0, tas: 0, vs: 0, aoa: 0, beta: 0, agl: 0, gs: 0, track: (o.hdg || 0), mach: 0, ground: 0
    };
    if (o.cold) { s.engState = 'off'; s.engine = 0; s.n2 = 0; }
    s.ground = geo.height(s.lat, s.lon); s.alt = s.ground + spec.gearH;
    if (o.airborne) {
      s.alt = o.alt; s.onGround = false; s.parking = false;
      s.gearDown = !!spec.fixedGear; s.gearPos = spec.fixedGear ? 1 : 0;
      const v = o.speed || spec.cruise; s.vel = [Math.sin(s.psi) * v, 0, Math.cos(s.psi) * v];
      s.throttle = s.engine = 0.6; s.n2 = 0.84; s.theta = 3 * D; s.tas = v;
    }
    return s;
  }

  const mass = s => s.spec.oew + s.fuel + s.payload;
  const rho = alt => 1.225 * Math.exp(-Math.max(0, alt) / 8500);
  const stallAlpha = s => (15 - s.flapPos / 30 * 1.5) * D;
  function vStall(s, flapIdx) { // indicated, m/s
    const i = flapIdx == null ? s.flaps : flapIdx, cl = 0.2 + 5.2 * (15 - FLAPS[i].deg / 30 * 1.5) * D + FLAPS[i].cl;
    return Math.sqrt(2 * mass(s) * g / (1.225 * s.spec.S * cl));
  }
  const vRotate = s => vStall(s, Math.max(1, s.flaps)) * 1.12;
  const vRef = s => vStall(s, 3) * 1.3;

  function airportNear(lat, lon) {
    const wide = 0.06 / Math.max(0.25, Math.cos(lat * D));
    for (const a of F.geo.airports) if (Math.abs(a.lat - lat) < 0.05 && Math.abs(F.geo.wrap180(a.lon - lon)) < wide) return a;
    return null;
  }
  function runwayAt(lat, lon) {
    const wide = 0.06 / Math.max(0.25, Math.cos(lat * D));
    const on = a => { const c = F.geo.rwyCoords(a, lat, lon); return Math.abs(c.along) < a.len / 2 + 60 && Math.abs(c.across) < a.width / 2 + 8; };
    for (const a of F.geo.airports) {
      if (Math.abs(a.lat - lat) > 0.09 || Math.abs(F.geo.wrap180(a.lon - lon)) > wide * 1.6) continue;
      if (on(a)) return a;
      if (a.extra) for (const r of a.extra) if (on(r)) return r;
    }
    return null;
  }
  /* runway, taxiway, connectors and apron are all hard surfaces */
  function pavedAt(lat, lon) {
    if (runwayAt(lat, lon)) return true;
    const a = airportNear(lat, lon); if (!a || a.type === 'fiction') return false;
    const c = F.geo.rwyCoords(a, lat, lon), x = c.across, z = c.along;
    const big = a.type === 'real' || a.type === 'intl';
    if (x > 125 && x < (big ? 358 : 342) && z > (big ? -640 : -100) && z < (big ? 620 : 100)) return true; // apron
    if (big && x > -143 && x < -117 && Math.abs(z) < a.len * 0.4 + 30) return true;                   // second taxiway
    if (x > 126 && x < 158 && Math.abs(z) < a.len * 0.4 + 30) return true;                          // parallel taxiway
    return x > 0 && x < 150 && [-0.4, 0, 0.4].some(k => Math.abs(z - a.len * k) < 30);               // connectors
  }

  /* ---------- wind: boundary layer, gusts, wind shear ---------- */
  function windAt(env, s) {
    const base = env.wind || [0, 0], agl = s.agl, t = s.time, geo = F.geo;
    const k = agl < 10 ? 0.6 : agl < 500 ? 0.6 + 0.4 * (agl - 10) / 490 : 1 + clamp((s.alt - 3000) / 7000, 0, 1) * 0.9;
    let x = base[0] * k, z = base[1] * k, y = 0;
    const gust = env.gust || 0;
    if (gust) { x += (geo.noise(t * 0.45, 5) - 0.5) * 2 * gust; z += (geo.noise(t * 0.45, 17) - 0.5) * 2 * gust; }
    let shear = 0;
    if (env.shear && agl > 5 && agl < 500) {
      const w = Math.sin(s.distance / 420), strength = env.shear * clamp(agl / 60, 0, 1);
      x += Math.sin(s.psi) * w * 8 * strength; z += Math.cos(s.psi) * w * 8 * strength;
      y -= Math.max(0, Math.cos(s.distance / 420)) * 4 * strength;
      shear = Math.abs(Math.cos(s.distance / 420)) * strength;
    }
    return { v: [x, y, z], shear };
  }

  /* ---------- autopilot: returns body rate commands, sets throttle ---------- */
  /* is the aircraft close enough to the extended centre line to fly the approach directly? */
  function onApproach(s, a, end) {
    const c = F.geo.rwyCoords({ lat: a.lat, lon: a.lon, hdg: end.hdg }, s.lat, s.lon), x = -a.len / 2 + 300 - c.along;
    const reach = s.spec.prop ? 14000 : 30000;
    return x > 600 && x < reach && Math.abs(c.across) < Math.max(700, x * 0.2) && Math.abs(wrap(s.track * D - end.hdg * D)) < 75 * D && s.alt - a.elev < 150 + x * 0.09;
  }

  function autopilot(s, dt, V, gamma) {
    const ap = s.ap, geo = F.geo, sp = s.spec;
    let hdg = ap.hdg * D, vsCmd = null, spd = ap.spd, altT = ap.alt;
    const bankMax = 25 * D;
    if (ap.lat === 'NAV' && ap.dest) {
      const a = ap.dest, end = ap.appr || (ap.appr = geo.bestRunway(a, 0, 0));
      const iafD = sp.prop ? 7000 : 15000;
      const iaf = geo.offset(a.lat, a.lon, (end.hdg + 180) % 360, a.len / 2 + iafD);
      const dist = geo.haversine(s.lat, s.lon, iaf.lat, iaf.lon);
      hdg = geo.bearing(s.lat, s.lon, iaf.lat, iaf.lon) * D;
      const iafAlt = a.elev + iafD * 0.0524 + 60;
      let floor = 0; // terrain look-ahead
      for (let d = 0; d <= Math.min(30000, dist); d += 2500) { const p = geo.offset(s.lat, s.lon, hdg / D, d); floor = Math.max(floor, geo.height(p.lat, p.lon)); }
      const descent = iafAlt + Math.max(0, dist - 2000) * (sp.prop ? 0.06 : 0.05);
      altT = Math.min(ap.alt, descent);
      if (dist > 8000) altT = Math.max(altT, floor + (sp.prop ? 350 : 500));
      spd = dist < 25000 ? Math.min(ap.spd, vStall(s, 1) * 1.45) : ap.spd;
      if (dist < 25000 && !sp.prop) s.flaps = Math.max(s.flaps, 1);
      const c = geo.rwyCoords({ lat: a.lat, lon: a.lon, hdg: end.hdg }, s.lat, s.lon);
      if (dist < 3500 || (c.along < -a.len / 2 - 2000 && c.along > -a.len / 2 - iafD && Math.abs(c.across) < 1200 && Math.abs(wrap(s.track * D - end.hdg * D)) < 60 * D && s.alt < iafAlt + 600)) { ap.lat = 'APPR'; s.events.push({ type: 'appr' }); }
    }
    if (ap.lat === 'APPR' && ap.dest) {
      const a = ap.dest, end = ap.appr || (ap.appr = geo.bestRunway(a, 0, 0));
      const c = geo.rwyCoords({ lat: a.lat, lon: a.lon, hdg: end.hdg }, s.lat, s.lon);
      const x = -a.len / 2 + 300 - c.along; // metres before aim point
      const y = c.across;
      hdg = end.hdg * D - clamp(y * 0.09, -40, 40) * D;
      const h = s.alt - sp.gearH - a.elev;
      const tan = 0.0524, target = Math.max(0, x) * tan;
      vsCmd = clamp(-s.gs * tan + (target - h) * 0.18, -9, 6);
      if (x > 12000) vsCmd = clamp((a.elev + 12000 * tan - s.alt) * 0.08, -8, 6);
      const extra = Math.min(12, (s.gustEnv || 0) * 0.8 + (s.shearEnv || 0) * 6); // carry extra speed in gusts and wind shear
      const approachSpd = vRef(s) + 3 + extra;
      spd = x > 10000 ? Math.max(approachSpd, vStall(s, 1) * 1.4) : approachSpd;
      if (x < 14000) s.flaps = Math.max(s.flaps, 1);
      if (x < 10000) { s.flaps = Math.max(s.flaps, 2); s.gearDown = true; }
      if (x < 7000) { s.flaps = 3; if (!sp.prop) s.spoilerArm = true; }
      const flareH = sp.len > 55 ? 22 : 14; // big jets start the flare higher
      if (h < flareH && x < 500) { vsCmd = -clamp(h * 0.18, 0.8, 2.5); spd = extra > 3 && h > 4 ? vRef(s) + extra * 0.5 : 0; }
      if (!s.onGround && h < 8) s.rudder = clamp(wrap(end.hdg * D - s.psi) * 5, -1, 1); // de-crab in the flare
      if (s.onGround) {
        s.brake = true; s.spoiler = 1; s.throttle = 0; s.parking = false;
        const look = end.hdg * D - clamp(y * 0.5, -10, 10) * D;
        s.rudder = clamp(wrap(look - s.psi) * 8, -1, 1);
        if (s.gs < 1) { ap.on = false; s.parking = true; s.brake = false; s.rudder = 0; }
        return { p: 0, q: 0 };
      }
    }
    // speed: a selected speed too close to the stall is raised, otherwise stall protection would descend into the ground
    if (spd > 0 && ap.lat !== 'APPR') spd = Math.max(spd, vStall(s) * 1.32);
    if (spd <= 0) { s.throttle = 0; }
    else {
      const e = spd - s.ias; ap.thrI = clamp(ap.thrI + e * 0.008 * dt, 0, 1);
      s.throttle = clamp(ap.thrI + e * 0.06, 0, 1);
      s.spoiler = e < -15 && s.throttle < 0.05 && !sp.prop ? 1 : 0;
    }
    if (!s.onGround && s.ias < vStall(s) * 1.18 && !(ap.lat === 'APPR' && s.agl < 3)) s.throttle = 1; // speed protection: never let the autopilot stall
    // lateral
    const err = wrap(hdg - (ap.lat === 'APPR' ? s.track * D : s.psi));
    const bank = clamp(err * 1.6, -bankMax, bankMax);
    const p = clamp((bank - s.phi) * 1.5, -sp.pmax * D, sp.pmax * D);
    // vertical
    if (vsCmd === null) { const lim = sp.prop ? 6 : 14; vsCmd = clamp((altT - s.alt) * 0.07, -lim, lim); }
    let gc = Math.asin(clamp(vsCmd / Math.max(V, 20), -0.25, 0.22));
    if (s.ias < vStall(s) * 1.25 && ap.lat !== 'APPR') gc = Math.min(gc, -0.03);
    s.gammaHold = gc;
    let q = clamp((gc - gamma) * 1.1, -sp.qmax * D, sp.qmax * D);
    if (ap.lat === 'APPR' && s.agl < 15 && s.theta < -2.5 * D) q = Math.max(q, Math.min(sp.qmax * D, (-2.5 * D - s.theta) * 2)); // never arrive nose first
    return { p, q };
  }

  /* flight director: the bank and pitch a pilot should fly to follow the selected targets */
  function director(s) {
    const geo = F.geo, ap = s.ap; let hdg = ap.hdg * D, vs = clamp((ap.alt - s.alt) * 0.07, -12, 12);
    if (ap.dest && ap.lat !== 'HDG') hdg = geo.bearing(s.lat, s.lon, ap.dest.lat, ap.dest.lon) * D;
    if (ap.dest && ap.appr && ap.lat === 'APPR') {
      const a = ap.dest, c = geo.rwyCoords({ lat: a.lat, lon: a.lon, hdg: ap.appr.hdg }, s.lat, s.lon);
      const x = -a.len / 2 + 300 - c.along;
      hdg = ap.appr.hdg * D - clamp(c.across * 0.09, -40, 40) * D;
      vs = clamp(-s.gs * 0.0524 + (Math.max(0, x) * 0.0524 - (s.alt - s.spec.gearH - a.elev)) * 0.18, -9, 6);
    }
    const bank = clamp(wrap(hdg - s.psi) * 1.6, -25 * D, 25 * D);
    const pitch = Math.asin(clamp(vs / Math.max(s.tas, 40), -0.25, 0.22)) + clamp(s.aoa, -0.05, 0.2);
    return { bank, pitch };
  }

  function engines(s, dt) {
    const sp = s.spec;
    if (s.fuel <= 0 && s.engState !== 'off') { s.engState = 'off'; s.events.push({ type: 'flameout' }); }
    if (s.engState === 'starting') {
      s.n2 = Math.min(0.6, s.n2 + dt * 0.6 / sp.startTime);
      s.engine = s.n2 > 0.25 ? Math.min(IDLE, s.engine + dt * IDLE / (sp.startTime * 0.5)) : 0;
      if (s.n2 >= 0.6) { s.engState = 'running'; s.engine = IDLE; s.events.push({ type: 'engineRunning' }); }
    } else if (s.engState === 'running') {
      const target = IDLE + (1 - IDLE) * s.throttle;
      s.engine += clamp(target - s.engine, -sp.spool * 1.3 * dt, sp.spool * (0.45 + 0.75 * s.engine) * dt); // jets spool slowly from idle
      s.n2 = 0.6 + 0.4 * (s.engine - IDLE) / (1 - IDLE);
    } else { s.engine = Math.max(0, s.engine - 0.12 * dt); s.n2 = Math.max(0, s.n2 - 0.09 * dt); }
  }
  function setEngines(s, on) {
    if (on) { if (s.engState !== 'off' || s.fuel <= 0) return false; s.engState = 'starting'; s.events.push({ type: 'engineStart' }); }
    else { if (s.engState === 'off') return false; s.engState = 'off'; s.events.push({ type: 'engineStop' }); }
    return true;
  }

  function step(s, dt, env) {
    if (s.crashed) return;
    const geo = F.geo, sp = s.spec;
    env = env || {};
    const turb = env.turb || 0, surf = SURFACE[env.surface] || SURFACE.dry;
    s.gustEnv = env.gust || 0; s.shearEnv = env.shear || 0;
    s.time += dt; if (!s.onGround) s.airTime += dt;
    s.shake = Math.max(0, s.shake - dt * 2);
    s.flapPos += clamp(FLAPS[s.flaps].deg - s.flapPos, -4 * dt, 4 * dt);
    if (s.onGround || sp.fixedGear) s.gearDown = true;
    s.gearPos += clamp((s.gearDown ? 1 : 0) - s.gearPos, -0.17 * dt, 0.17 * dt);
    s.spoilerPos += clamp(s.spoiler - s.spoilerPos, -1.6 * dt, 1.6 * dt);
    engines(s, dt);
    if (s.push) { s.vel = [0, 0, 0]; s.gs = s.ias = s.tas = s.vs = 0; return; } // the tug moves the aircraft (ops.js)

    const cp = Math.cos(s.theta), sn = Math.sin(s.theta), cy = Math.cos(s.psi), sy = Math.sin(s.psi), cr = Math.cos(s.phi), sr = Math.sin(s.phi);
    const f = [sy * cp, sn, cy * cp];
    const r0 = [cy, 0, -sy], u0 = [-sy * sn, cp, -cy * sn];
    const r = [r0[0] * cr - u0[0] * sr, r0[1] * cr - u0[1] * sr, r0[2] * cr - u0[2] * sr];
    const u = [u0[0] * cr + r0[0] * sr, u0[1] * cr + r0[1] * sr, u0[2] * cr + r0[2] * sr];
    const w = windAt(env, s); s.windNow = w.v; s.shearNow = w.shear;
    const wk = s.onGround ? 0.5 : 1;
    const va = [s.vel[0] - w.v[0] * wk, s.vel[1] - (s.onGround ? 0 : w.v[1]), s.vel[2] - w.v[2] * wk];
    const V = Math.hypot(va[0], va[1], va[2]);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const vh = V > 1 ? [va[0] / V, va[1] / V, va[2] / V] : f;
    const alpha = V > 5 ? Math.atan2(-dot(va, u), dot(va, f)) : 0;
    const beta = V > 5 ? Math.asin(clamp(dot(va, r) / V, -1, 1)) : 0;
    const gamma = V > 5 ? Math.asin(clamp((s.vel[1]) / Math.max(V, 1), -1, 1)) : 0;
    const air = rho(s.alt), qbar = 0.5 * air * V * V;
    const as = stallAlpha(s);
    const flapCl = s.flapPos <= 5 ? s.flapPos / 5 * 0.4 : s.flapPos <= 15 ? 0.4 + (s.flapPos - 5) / 10 * 0.3 : 0.7 + (s.flapPos - 15) / 15 * 0.4;
    const flapCd = s.flapPos / 30 * 0.08 * (s.flapPos / 30);
    let CL = 0.2 + 5.2 * clamp(alpha, -0.25, as) + flapCl;
    if (alpha > as) CL *= Math.max(0.45, 1 - (alpha - as) * 3);
    CL *= 1 - s.spoilerPos * (s.onGround ? 0.6 : 0.15);
    /* ground effect: more lift and much less induced drag within about one wingspan of the ground */
    const hb = clamp((s.onGround ? 0 : s.agl) + sp.gearH, 0.5, 1e6) / sp.span;
    const ge = (16 * hb) ** 2 / (1 + (16 * hb) ** 2), geLift = hb < 1 ? 1 + 0.07 * (1 - hb) : 1;
    CL *= geLift;
    const AR = sp.span * sp.span / sp.S, k = 1 / (Math.PI * AR * 0.8) * ge;
    const mach = V / Math.max(295, 340 - s.alt * 0.0041);
    let CD = sp.cd0 + s.gearPos * 0.018 * (sp.fixedGear ? 0 : 1) + Math.max(flapCd, s.flapPos / 30 * 0.02) + s.spoilerPos * 0.06 + k * CL * CL + Math.abs(beta) * 0.12;
    if (mach > 0.82) CD += 25 * (mach - 0.82) ** 2;
    CD += (s.damage || 0) * 0.012 + (s.ice || 0) * 0.015;
    CL *= 1 - (s.ice || 0) * 0.2;
    CD += Math.sin(clamp(alpha, -1.4, 1.4)) ** 2 * (alpha > as ? 1.1 : 0);
    /* ground effect: within about one wingspan of the ground induced drag falls and lift rises a little */
    const hOverB = s.onGround ? 0.12 : Math.max(0.12, (s.agl + sp.gearH * 0.5) / sp.span);
    if (hOverB < 1) { const phi = (16 * hOverB) ** 2 / (1 + (16 * hOverB) ** 2), near = 1 - hOverB; CD -= k * CL * CL * (1 - phi) * near; if (!s.onGround) CL *= 1 + 0.06 * near * near; }

    const lost = s.dead || 0; // engines out (fire, bird strike, failure): see emergency.js
    let T = (1 - lost / sp.engines) * sp.thrust * s.engine * Math.pow(air / 1.225, 0.7) * (sp.prop ? Math.max(0.15, 1 - V / (sp.vprop || 150)) : 1 - 0.22 * Math.min(1, V / 280));
    if (s.alt > sp.ceil) T *= Math.max(0.2, 1 - (s.alt - sp.ceil) / 1500);
    if (s.engState !== 'off') s.fuel = Math.max(0, s.fuel - sp.tsfc * (T + 0.03 * sp.thrust) * (sp.burn || 1) * dt);

    const m = mass(s), L = qbar * sp.S * CL, Dg = qbar * sp.S * CD, side = -qbar * sp.S * 0.9 * beta;
    const d = dot(u, vh); let n = [u[0] - vh[0] * d, u[1] - vh[1] * d, u[2] - vh[2] * d];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const acc = [0, 1, 2].map(i => (T * f[i] + L * n[i] - Dg * vh[i] + side * r[i]) / m);
    s.gload = dot(acc, u) / g; acc[1] -= g;
    if (turb && !s.onGround) {
      const t = s.time, amp = turb * (sp.prop ? 1.6 : sp.len > 55 ? 0.7 : 1);
      acc[1] += (geo.noise(t * 1.7, 3) - 0.5) * 5 * amp; acc[0] += (geo.noise(t * 1.1, 11) - 0.5) * 2 * amp; acc[2] += (geo.noise(t * 1.3, 23) - 0.5) * 2 * amp;
      s.phi += (geo.noise(t * 2.3, 41) - 0.5) * 0.12 * amp * dt; s.theta += (geo.noise(t * 2.9, 57) - 0.5) * 0.04 * amp * dt;
      s.gload += (geo.noise(t * 1.7, 3) - 0.5) * 0.5 * amp;
      s.shake = Math.max(s.shake, turb * 0.3);
    }
    for (let i = 0; i < 3; i++) s.vel[i] += acc[i] * dt;

    const eff = clamp((V / sp.vctrl) ** 2, 0, 1);
    s.stall = !s.onGround && (alpha > as - 1.5 * D || s.ias < vStall(s) * 1.03);
    let cmd = null;
    if (s.ap.on) cmd = autopilot(s, dt, V, gamma);
    if (!s.onGround) {
      const qTurn = g / Math.max(V, 30) * Math.sin(s.phi) * Math.tan(clamp(s.phi, -1.1, 1.1));
      let qc, pc;
      if (cmd) { qc = cmd.q + qTurn; pc = cmd.p; }
      else {
        if (Math.abs(s.stick.y) > 0.06) { qc = s.stick.y * Math.abs(s.stick.y) * sp.qmax * 1.4 * D + qTurn * 0.6; s.gammaHold = clamp(gamma, -0.26, 0.35); if (s.time - s.liftT < 8 && s.throttle > 0.5 && s.stick.y > 0) s.gammaHold = Math.max(s.gammaHold, 7 * D); }
        else qc = clamp((s.gammaHold - gamma) * 0.9, -sp.qmax * D * 0.7, sp.qmax * D * 0.7) + qTurn;
        const hold = (sp.fbw ? 33 : 30) * D;
        if (Math.abs(s.stick.x) > 0.06) pc = s.stick.x * Math.abs(s.stick.x) * sp.pmax * 1.3 * D;
        else pc = Math.abs(s.phi) < 8 * D ? -s.phi * 0.8 : Math.abs(s.phi) > hold ? -(s.phi - Math.sign(s.phi) * hold) * 1.2 : 0;
        const bankLim = (s.agl < 150 ? 30 : sp.fbw ? 55 : 62) * D;
        if (Math.abs(s.phi) > bankLim && Math.sign(pc) === Math.sign(s.phi)) pc = -(Math.abs(s.phi) - bankLim) * Math.sign(s.phi);
        if (Math.abs(s.stick.y) <= 0.06) qc = Math.min(qc, (as - 3 * D - alpha) * 1.2);
        if (sp.fbw && alpha > as - 2.5 * D) qc = Math.min(qc, (as - 2.5 * D - alpha) * 2); // alpha protection
      }
      pc += -beta * 0.7; // dihedral effect: rudder also rolls
      if (alpha > as) { qc -= (alpha - as) * 2 + 0.04; pc += Math.sin(s.time * 5) * 0.12; s.gammaHold = Math.min(s.gammaHold, 0); }
      const rc = g / Math.max(V, 30) * Math.sin(s.phi) * cp + beta * 1.6 + s.rudder * sp.rud + (s.yawPull || 0);
      s.q += (qc * eff - (1 - eff) * 0.12 - s.q) * Math.min(1, dt * sp.kq);
      s.p += (pc * eff - s.p) * Math.min(1, dt * sp.kp);
      s.r += (rc - s.r) * Math.min(1, dt * sp.kr);
      const q = s.q, rr = s.r, c2 = Math.cos(s.phi), s2 = Math.sin(s.phi);
      s.theta = clamp(s.theta + (q * c2 - rr * s2) * dt, -1.3, 1.3);
      s.psi += (q * s2 + rr * c2) / Math.max(0.3, Math.cos(s.theta)) * dt;
      s.phi = clamp(s.phi + (s.p + (q * s2 + rr * c2) * Math.tan(s.theta)) * dt, -1.45, 1.45);
    } else {
      s.phi *= Math.max(0, 1 - dt * 8); s.p = s.q = s.r = 0;
      const hv = Math.hypot(s.vel[0], s.vel[2]);
      const steer = s.rudder || (s.ap.on ? 0 : (hv < 40 ? s.stick.x * 0.8 : s.stick.x * 0.3));
      s.psi += steer * 0.45 * Math.min(1, hv / 6) * Math.min(1, 25 / Math.max(hv, 1)) * dt;
      s.psi += beta * 0.05 * clamp((hv - 15) / 30, 0, 1) * dt;                     // weathercocking in a crosswind
      if (sp.torque) s.psi -= sp.torque * s.engine * clamp(hv / 10, 0, 1) * clamp(1 - hv / 60, 0, 1) * dt;
      const maxPitch = (sp.len > 55 ? 10 : 12) * D;
      if (s.stick.y > 0.08 && eff > 0.45 && !s.ap.on) s.theta += s.stick.y * sp.qmax * D * eff * dt;
      else s.theta += clamp(-s.theta, -0.05 * dt, 0.05 * dt);
      s.theta = clamp(s.theta, 0, maxPitch);
    }
    s.psi = (s.psi % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);

    s.lat = clamp(s.lat + s.vel[2] * dt / geo.MLAT, -89, 89);
    s.lon = geo.wrap180(s.lon + s.vel[0] * dt / (geo.MLON * Math.max(0.02, Math.cos(s.lat * D))));
    s.alt += s.vel[1] * dt;
    s.distance += Math.hypot(s.vel[0], s.vel[2]) * dt;

    const water = s.onGround || s.agl < 1500 ? geo.waterAt(s.lat, s.lon) : null; // coastline tests are only needed low down
    let ground = geo.height(s.lat, s.lon);
    if (water && Number.isFinite(water.level)) ground = Math.max(ground, water.level); // surveyed water has no level of its own: the terrain is its surface
    s.ground = ground;
    const bottom = s.alt - sp.gearH * (0.55 + 0.45 * s.gearPos);
    const hs = Math.hypot(s.vel[0], s.vel[2]);
    if (!s.onGround && bottom <= ground) touchdown(s, env, ground, water, hs, w.v);
    if (s.onGround) {
      const lift = s.vel[1] > 0.4 && s.theta > 2 * D && bottom > ground - 0.2;
      if (lift && s.alt - sp.gearH > ground + 0.3) {
        s.onGround = false; s.liftT = s.time; s.gammaHold = s.throttle > 0.5 ? Math.max(gamma, 7 * D) : gamma;
        s.events.push({ type: 'liftoff', runway: (runwayAt(s.lat, s.lon) || {}).id || null });
      } else {
        const weightOn = clamp(1 - L / (m * g), 0, 1);
        if (!lift) { s.alt = ground + sp.gearH; if (s.vel[1] < 0) s.vel[1] = 0; }
        const fw = s.vel[0] * sy + s.vel[2] * cy, lat = s.vel[0] * cy - s.vel[2] * sy;
        const paved = pavedAt(s.lat, s.lon);
        const pedal = Math.max(s.brake || s.parking ? 1 : 0, s.brakeAxis);
        const dec = g * (surf.roll + pedal * surf.brake + (paved ? 0 : 0.05)) * weightOn * dt;
        const nf = Math.sign(fw) * Math.max(0, Math.abs(fw) - dec), nl2 = lat * Math.exp(-6 * weightOn * dt * (env.surface === 'snow' ? 0.35 : env.surface === 'wet' ? 0.7 : 1));
        s.vel[0] = nf * Math.sin(s.psi) + nl2 * Math.cos(s.psi); s.vel[2] = nf * Math.cos(s.psi) - nl2 * Math.sin(s.psi);
        if (Math.abs(nf) < 0.15 && T / m < g * 0.02) s.vel[0] = s.vel[2] = 0;
        if (s.parking && s.throttle < 0.35) s.vel[0] = s.vel[2] = 0;
        s.shake = Math.max(s.shake, clamp(hs / 90, 0, 1) * (paved ? 0.25 : 0.9));
      }
    }
    s.tas = V; s.ias = Math.max(0, dot(va, f)) * Math.sqrt(air / 1.225); s.vs = s.vel[1]; s.aoa = alpha; s.beta = beta; s.mach = mach;
    s.gs = Math.hypot(s.vel[0], s.vel[2]); s.agl = Math.max(0, s.alt - sp.gearH - ground);
    s.track = s.gs > 3 ? (Math.atan2(s.vel[0], s.vel[2]) / D + 360) % 360 : s.psi / D;
    s.overspeed = s.ias > sp.vmo;
    s.maxG = Math.max(s.maxG, Math.abs(s.gload)); if (!s.onGround) s.maxBank = Math.max(s.maxBank, Math.abs(s.phi) / D);
  }

  function touchdown(s, env, ground, water, hs, wind) {
    const geo = F.geo, sp = s.spec, sink = -s.vel[1];
    const rw = runwayAt(s.lat, s.lon);
    const ahead = geo.offset(s.lat, s.lon, s.psi / D, 120), sidep = geo.offset(s.lat, s.lon, s.psi / D + 90, 60);
    const slope = rw || pavedAt(s.lat, s.lon) ? 0 : Math.max(Math.abs(geo.height(ahead.lat, ahead.lon) - ground) / 120, Math.abs(geo.height(sidep.lat, sidep.lon) - ground) / 60);
    let why = null;
    if (water) why = 'water'; else if (s.gearPos < 0.95) why = 'gear'; else if (sink > 6) why = 'hard';
    else if (Math.abs(s.phi) > 14 * D) why = 'bank'; else if (s.theta < -5 * D) why = 'nose'; else if (slope > 0.14 && hs > 15) why = 'terrain';
    else if (!rw && hs > 110) why = 'terrain';
    if (why) { s.crashed = why; s.events.push({ type: 'crash', why }); s.vel = [0, 0, 0]; s.alt = ground + 1; return; }
    const first = s.bounces === 0 || s.time - s.lastTouch > 12;
    if (first) s.bounces = 0;
    s.lastTouch = s.time;
    s.shake = Math.min(2.5, 0.4 + sink * 0.6);
    if (first) {
      const info = { type: 'touchdown', fpm: Math.round(sink * 197), runway: rw ? rw.id : null, offset: null, fromThreshold: null, crab: 0, xwind: 0,
        g: 1 + sink * 0.35, ias: s.ias, vref: vRef(s), bank: Math.abs(s.phi) / D, rwyLen: rw ? rw.len : 0 };
      if (rw) {
        const forward = Math.abs(wrap(s.psi - rw.hdg * D)) < Math.PI / 2, dir = (rw.hdg + (forward ? 0 : 180)) * D;
        const c = geo.rwyCoords(rw, s.lat, s.lon);
        info.offset = Math.abs(c.across); info.fromThreshold = forward ? c.along + rw.len / 2 : rw.len / 2 - c.along;
        info.crab = Math.abs(wrap(s.psi - dir)) / D;
        info.xwind = Math.abs(wind[0] * Math.cos(dir) - wind[2] * Math.sin(dir));
      }
      s.events.push(info);
      if (s.spoilerArm) s.spoiler = 1;
    }
    if (sink > 2.2 && s.bounces < 2) { s.bounces++; s.vel[1] = sink * 0.26; s.alt = ground + sp.gearH + 0.05; s.events.push({ type: 'bounce' }); return; }
    s.onGround = true; s.vel[1] = 0;
  }

  /* cockpit warnings, in priority order */
  function warnings(s) {
    const sp = s.spec, out = [];
    if (s.crashed) return out;
    if (s.stall) out.push('stall');
    if (s.shearNow > 0.35) out.push('windshear');
    if (!s.onGround && s.vs < -12 && s.agl < -s.vs * 18) out.push('pullup');
    else if (!s.onGround && s.agl < 400 && s.vs < -8) out.push('sink');
    if (s.overspeed) out.push('overspeed');
    if (s.flaps && s.ias > sp.vfe[s.flaps]) out.push('flapSpeed');
    if (!sp.fixedGear && s.gearPos > 0.05 && s.ias > sp.vle) out.push('gearSpeed');
    if (!s.onGround && !s.gearDown && s.agl < 150 && s.vs < -1) out.push('gearW');
    if (!s.onGround && s.gearDown && s.agl < 120 && s.vs < -2 && s.flaps < 2) out.push('flapsW');
    if (Math.abs(s.phi) > 40 * D && !s.onGround) out.push('bankW');
    if (s.onGround && s.throttle > 0.5 && s.parking) out.push('parkW');
    if (s.onGround && s.throttle > 0.7 && s.flaps === 0 && !sp.prop && s.gs > 3) out.push('configW');
    if (s.fuel < sp.fuelMax * 0.06) out.push('lowFuel');
    return out;
  }

  /* if a step ever produces something that is not a number, the last good state is kept and the fault is noted */
  const KEEP = ['lat', 'lon', 'alt', 'psi', 'theta', 'phi', 'p', 'q', 'r', 'fuel', 'engine', 'n2', 'throttle', 'gammaHold', 'ias', 'tas', 'vs', 'gs', 'agl', 'ground', 'track', 'distance', 'gload', 'maxG', 'maxBank', 'aoa', 'beta', 'mach', 'shake', 'flapPos', 'gearPos', 'spoilerPos'];
  const good = new Float64Array(KEEP.length + 3);
  function clean(s) { // controls
    for (const k of ['rudder', 'brakeAxis', 'throttle']) if (!Number.isFinite(s[k])) s[k] = 0;
    if (!Number.isFinite(s.stick.x)) s.stick.x = 0; if (!Number.isFinite(s.stick.y)) s.stick.y = 0;
    for (const k of ['thrI', 'alt', 'spd', 'hdg']) if (!Number.isFinite(s.ap[k])) s.ap[k] = k === 'thrI' ? 0.5 : k === 'alt' ? Math.round(s.alt) : k === 'spd' ? s.spec.cruise * 0.7 : Math.round(s.psi / D);
  }
  function guarded(s, dt, env) {
    clean(s);
    for (let i = 0; i < KEEP.length; i++) good[i] = s[KEEP[i]];
    for (let i = 0; i < 3; i++) good[KEEP.length + i] = s.vel[i];
    step(s, dt, env);
    if (Number.isFinite(s.lat + s.lon + s.alt + s.psi + s.theta + s.phi + s.vel[0] + s.vel[1] + s.vel[2] + s.fuel + s.engine + s.ias + s.agl + s.q + s.p + s.r)) return;
    for (let i = 0; i < KEEP.length; i++) s[KEEP[i]] = good[i];
    for (let i = 0; i < 3; i++) s.vel[i] = good[KEEP.length + i];
    s.faults = (s.faults || 0) + 1; if (s.faults === 1) s.events.push({ type: 'fault' });
  }
  /* advance by real dt using fixed sub-steps */
  function advance(s, dt, env) { if (!(dt > 0)) return; const n = Math.max(1, Math.ceil(dt / (1 / 60))); for (let i = 0; i < n; i++) guarded(s, dt / n, env); }

  F.physics = { create, step, advance, onApproach, mass, vStall, vRotate, vRef, runwayAt, pavedAt, airportNear, windAt, director, warnings, setEngines, FLAPS, SURFACE, IDLE };
  if (typeof module !== 'undefined') module.exports = F.physics;
})(typeof window !== 'undefined' ? window : globalThis);
