/* ops.js — flight phase, landing score, gates, pushback, taxi route and ground services. Pure logic. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D = Math.PI / 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function phaseOf(s) {
    if (s.push) return 'pushback';
    if (s.onGround) {
      const landed = s.airTime > 5;
      if (landed && s.gs > 14) return 'landing';
      if (s.gs < 0.5) {
        if (s.engState !== 'running') return 'parked';
        if (F.physics.runwayAt(s.lat, s.lon) && !landed) return 'takeoff';
        return s.parking ? 'parked' : 'taxi';
      }
      if (!landed && (s.throttle >= 0.55 || s.gs > 22)) return 'takeoff';
      return 'taxi';
    }
    if (s.airTime < 90 && s.agl < 500 && s.vs > -2) return 'takeoff';
    if ((s.agl < 900 && s.vs < -1) || (s.flaps >= 2 && s.airTime > 60) || (s.gearDown && !s.spec.fixedGear && s.airTime > 60)) return 'landing';
    return 'flight';
  }

  /* ---------- landing score ---------- */
  function scoreLanding(t) {
    const on = !!t.runway;
    const parts = [
      { key: 'sPos', score: on ? 100 - Math.max(0, Math.abs(t.fromThreshold - 420) - 160) / 7 - t.offset * 2.2 : 0, detail: on ? Math.round(t.fromThreshold) + ' m · ↔ ' + t.offset.toFixed(1) + ' m' : '—', w: 0.25 },
      { key: 'sVs', score: 100 - Math.max(0, t.fpm - 170) / 6.5, detail: t.fpm + ' fpm', w: 0.3 },
      { key: 'sAlign', score: on ? 100 - Math.max(0, t.crab - 1) * 11 : 0, detail: on ? t.crab.toFixed(1) + '°' : '—', w: 0.15 },
      { key: 'sWind', score: on ? 100 - (t.offset * 3 + Math.max(0, t.crab - 1) * 7) * clamp(1 - t.xwind / 25, 0.45, 1) : 0, detail: Math.round(t.xwind * 1.944) + ' kt ⊥', w: 0.1 },
      { key: 'sSmooth', score: 100 - (t.bounces || 0) * 35 - Math.max(0, t.g - 1.3) * 80 - Math.max(0, t.bank - 2) * 6 - Math.max(0, Math.abs(t.ias - t.vref) - 6) * 3, detail: t.g.toFixed(2) + ' G' + (t.bounces ? ' · bounce ×' + t.bounces : ''), w: 0.2 }
    ];
    for (const p of parts) p.score = Math.round(clamp(p.score, 0, 100));
    const score = Math.round(parts.reduce((a, p) => a + p.score * p.w, 0));
    const grade = !on ? 'F' : score >= 93 ? 'A+' : score >= 85 ? 'A' : score >= 72 ? 'B' : score >= 58 ? 'C' : score >= 40 ? 'D' : 'F';
    return { score, grade, parts };
  }

  /* ---------- airport local frame: x = right of runway heading, z = along it ---------- */
  function toGeo(a, x, z) {
    const h = a.hdg * D, east = x * Math.cos(h) + z * Math.sin(h), north = -x * Math.sin(h) + z * Math.cos(h);
    return { lat: a.lat + north / F.geo.MLAT, lon: a.lon + east / (F.geo.MLON * Math.cos(a.lat * D)) };
  }
  /* apron layout shared by the 3D airport, the ground equipment and the taxi guidance (airport frame, metres):
     front = the airside face of the terminals; big airports have six gates at terminal A and three at B */
  function layout(a) {
    return a.type === 'real' || a.type === 'intl'
      ? { full: true, front: 356, gates: [-225, -135, -45, 45, 135, 225, 375, 465, 555], zMin: -640, zMax: 620 }
      : { full: false, front: 340, gates: [-30, 40], zMin: -100, zMax: 100 };
  }
  const stands = a => a.type === 'fiction' ? [] : layout(a).gates;
  function gateFor(a, spec, n) {
    const list = stands(a); if (!list.length) return null;
    const i = Math.abs(n | 0) % list.length, front = layout(a).front;
    return { n: i + 1, label: i < 6 ? 'A' + (i + 1) : 'B' + (i - 5), z: list[i], x: clamp(front - 8 - spec.len / 2, front - 86, front - 16) };
  }
  function parkedPose(a, gate) { const p = toGeo(a, gate.x, gate.z); return { lat: p.lat, lon: p.lon, hdg: (a.hdg + 90) % 360 }; }

  /* departure direction: +1 = take off along a.hdg (threshold at z = -len/2) */
  const depDir = (a, hdg) => Math.cos((hdg - a.hdg) * D) > 0 ? 1 : -1;

  function startPushback(s, a, gate, runwayHdg) {
    const dir = depDir(a, runwayHdg), from = { x: gate.x, z: gate.z };
    const endZ = gate.z + dir * 42;            // tail swings toward the far end, nose ends up facing the departure threshold
    s.parking = false;
    s.push = { a, t: 0, dur: 22, from, ctrl: { x: 142, z: gate.z }, to: { x: 142, z: endZ }, dir };
    return true;
  }
  function stepPushback(s, dt) {
    const p = s.push; if (!p) return false;
    p.t = Math.min(1, p.t + dt / p.dur);
    const e = p.t * p.t * (3 - 2 * p.t), m = 1 - e;
    const x = m * m * p.from.x + 2 * m * e * p.ctrl.x + e * e * p.to.x, z = m * m * p.from.z + 2 * m * e * p.ctrl.z + e * e * p.to.z;
    let dx = 2 * m * (p.ctrl.x - p.from.x) + 2 * e * (p.to.x - p.ctrl.x), dz = 2 * m * (p.ctrl.z - p.from.z) + 2 * e * (p.to.z - p.ctrl.z);
    const g = toGeo(p.a, x, z); s.lat = g.lat; s.lon = g.lon;
    s.psi = ((p.a.hdg * D + Math.atan2(-dx, -dz)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); // nose opposite to travel
    s.alt = F.geo.height(s.lat, s.lon) + s.spec.gearH;
    if (p.t >= 1) { s.push = null; s.parking = true; s.events.push({ type: 'pushbackDone' }); return false; }
    return true;
  }

  /* taxi route from the pushed-back position to line-up on the runway */
  function taxiRoute(a, gate, runwayHdg) {
    const dir = depDir(a, runwayHdg), zc = -dir * a.len * 0.4;
    const startZ = gate ? gate.z + dir * 42 : 0;
    return [[142, startZ], [142, zc], [0, zc], [0, zc + dir * 80]].map(q => { const g = toGeo(a, q[0], q[1]); return [g.lat, g.lon]; });
  }

  /* ---------- ground services ---------- */
  const SERVICES = { bridge: { drive: 6, work: 18 }, stairs: { drive: 8, work: 24 }, bus: { drive: 9, work: 12 }, fuel: { drive: 9, work: 20 }, baggage: { drive: 8, work: 18 } };
  function createServices() { const o = {}; for (const k in SERVICES) o[k] = { state: 'idle', t: 0, pos: 0, work: 0, done: false }; return o; }
  function request(services, key) {
    const v = services[key]; if (!v) return false;
    if (v.state === 'idle') { v.state = 'arriving'; v.work = 0; return true; }
    if (v.state === 'working' || v.state === 'arriving' || v.state === 'ready') { v.state = 'leaving'; return true; }
    return false;
  }
  /* onWork(key, fraction) is called with the share of the job finished during this step */
  function stepServices(services, dt, onWork) {
    for (const k in services) {
      const v = services[k], c = SERVICES[k];
      if (v.state === 'arriving') { v.pos = Math.min(1, v.pos + dt / c.drive); if (v.pos >= 1) v.state = 'working'; }
      else if (v.state === 'working') {
        const d = Math.min(1 - v.work, dt / c.work); v.work += d; if (onWork) onWork(k, d);
        if (v.work >= 1) { v.done = true; v.state = k === 'bridge' || k === 'stairs' ? 'ready' : 'leaving'; }
      } else if (v.state === 'leaving') { v.pos = Math.max(0, v.pos - dt / c.drive); if (v.pos <= 0) v.state = 'idle'; }
    }
  }
  const servicesClear = services => Object.values(services).every(v => v.state === 'idle');

  F.ops = { phaseOf, scoreLanding, toGeo, layout, stands, gateFor, parkedPose, depDir, startPushback, stepPushback, taxiRoute, createServices, request, stepServices, servicesClear, SERVICES };
  if (typeof module !== 'undefined') module.exports = F.ops;
})(typeof window !== 'undefined' ? window : globalThis);
