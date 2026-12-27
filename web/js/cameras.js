/* cameras.js — camera positions and gesture state. Pure maths (testable in Node).
   World frame relative to the aircraft: x = east, y = absolute altitude, z = north. Body frame: x right, y up, z forward. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D = Math.PI / 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const LIST = ['chase', 'cockpit', 'captain', 'fo', 'cabin', 'wing', 'engine', 'tail', 'orbit', 'landing', 'cinema', 'tower'];
  const INTERIOR = { cockpit: 1, captain: 1, fo: 1, cabin: 1 };
  const DECK = { cockpit: 1, captain: 1, fo: 1 };

  /* body -> world, same order as Babylon RotationYawPitchRoll(psi, -theta, -phi) */
  function toWorld(s, v) {
    const cr = Math.cos(-s.phi), sr = Math.sin(-s.phi), cp = Math.cos(-s.theta), sp = Math.sin(-s.theta), cy = Math.cos(s.psi), sy = Math.sin(s.psi);
    const x1 = v[0] * cr - v[1] * sr, y1 = v[0] * sr + v[1] * cr, z1 = v[2];
    const y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp;
    return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy];
  }
  const eyePoint = spec => [0, spec.dia * 0.22, spec.len * 0.5 + 0.8];
  function engineAnchor(spec) {
    const prop = !!spec.prop, half = spec.span / 2, f = spec.engines === 4 ? 0.57 : prop ? 0.3 : 0.31, sweep = prop ? 0 : Math.tan(27 * D), R = spec.dia / 2;
    const d = prop ? 0.8 : spec.dia * (spec.engines === 4 ? 0.42 : spec.len > 55 ? 0.55 : 0.5);
    const wy = spec.highWing ? R * 0.95 : -R * 0.55;
    return { d, p: [-half * f, wy + half * f * (prop ? 0.02 : 0.1) - (prop ? 0 : d * 0.75), spec.len * 0.1 - half * f * sweep + d * 0.35] };
  }

  const defaults = c => ({ yaw: c === 'orbit' ? 2.4 : c === 'cinema' ? 0 : 0, pitch: c === 'orbit' ? 0.2 : INTERIOR[c] ? 0 : 0.14, zoom: 1 });
  function createState(cam) { return { cam: cam || 'chase', view: defaults(cam || 'chase'), cine: null, lastTap: 0 }; }
  function set(st, cam) { st.cam = cam; st.view = defaults(cam); st.cine = null; }
  const reset = st => { st.view = defaults(st.cam); };
  function drag(st, dx, dy) {
    const v = st.view, inside = INTERIOR[st.cam];
    v.yaw += dx * (inside ? 0.005 : 0.008); v.pitch += dy * (inside ? 0.004 : 0.006);
    if (inside) { v.yaw = clamp(v.yaw, -2.6, 2.6); v.pitch = clamp(v.pitch, -0.85, 0.95); }
    else v.pitch = clamp(v.pitch, -0.5, 1.35);
  }
  function pinch(st, ratio) { st.view.zoom = clamp(st.view.zoom * ratio, INTERIOR[st.cam] ? 0.45 : 0.4, INTERIOR[st.cam] ? 1.35 : 6); }
  /* returns true when this tap completes a double tap */
  function tap(st, now) { const dbl = now - st.lastTap < 0.32; st.lastTap = dbl ? 0 : now; if (dbl) reset(st); return dbl; }

  /* env: { seat:{x,z}, seatY, time, best (nearest airport), ground(lat,lon) } */
  function pose(st, s, spec, env) {
    const cam = st.cam, v = st.view, geo = F.geo, origin = [0, s.alt, 0];
    const add = p => { const w = toWorld(s, p); return [w[0], w[1] + s.alt, w[2]]; };
    if (INTERIOR[cam]) {
      const E = eyePoint(spec);
      if (cam === 'cabin') {
        const p = env.seat || { x: -1, z: 0 };
        return { interior: true, pos: add([p.x, -spec.dia / 2 * 0.45 + 1.44, p.z]), lookYaw: v.yaw + (p.x > 0 ? 0.55 : -0.55), lookPitch: v.pitch - 0.1, fov: 1.15 * v.zoom, minZ: 0.1 };
      }
      const x = cam === 'captain' ? -0.5 : cam === 'fo' ? 0.5 : 0, z = cam === 'cockpit' ? -0.28 : 0;
      return { interior: true, pos: add([E[0] + x, E[1] + (cam === 'cockpit' ? 0.06 : 0), E[2] + z]), lookYaw: v.yaw, lookPitch: v.pitch + (cam === 'cockpit' ? 0.2 : 0.17), fov: 1.08 * v.zoom, minZ: 0.8 };
    }
    let pos, target = origin, fov = 0.95;
    const R = spec.dia / 2, z = v.zoom;
    if (cam === 'wing') { pos = add([spec.span * 0.62 * z, spec.dia * 0.8 + v.pitch * 8 - 1, -spec.len * 0.18 - v.yaw * 8]); target = add([0, 0, spec.len * 0.12]); }
    else if (cam === 'engine') {
      const e = engineAnchor(spec);
      pos = add([e.p[0] - e.d * 3.4 * z, e.p[1] + e.d * (0.3 + v.pitch * 2), e.p[2] + e.d * (2.6 * z) - v.yaw * e.d * 4]);
      target = add([e.p[0], e.p[1], e.p[2] - e.d * 0.6]); fov = 0.85;
    } else if (cam === 'tail') {
      const fh = spec.prop ? spec.len * 0.2 : spec.len * 0.17, fz = -spec.len * 0.3 - fh * (spec.prop ? 0.4 : 0.8);
      pos = add([v.yaw * 6, R * 0.7 + fh + (1.2 + (v.pitch - 0.14) * 8) * z + 0.8, fz - 5 * z]); target = add([0, R, spec.len * 0.35]);
    } else if (cam === 'landing') {
      pos = add([0, -R - 0.55, spec.len * 0.4]);
      const dir = [Math.sin(v.yaw), -0.12 - (v.pitch - 0.14), Math.cos(v.yaw)];
      target = add([dir[0] * 40, -R - 0.55 + dir[1] * 40, spec.len * 0.4 + dir[2] * 40]); fov = 1.1 * z;
    } else if (cam === 'tower') {
      const a = env.best, t = geo.offset(a.lat, a.lon, a.hdg + 90, 260);
      pos = [(t.lon - s.lon) * geo.MLON * Math.cos(s.lat * D), a.elev + 55, (t.lat - s.lat) * geo.MLAT];
      const dist = Math.hypot(pos[0], pos[1] - s.alt, pos[2]); fov = clamp(spec.len * 4 / Math.max(50, dist) * z, 0.03, 0.9);
    } else if (cam === 'cinema') {
      /* alternate between a fly-past from a fixed point and a slow sweep around the aircraft */
      let c = st.cine;
      const gdist = c && c.kind === 'fly' ? geo.haversine(s.lat, s.lon, c.lat, c.lon) : 0;
      if (!c || env.time - c.t0 > 9 || gdist > Math.max(700, s.gs * 7)) {
        const n = c ? c.n + 1 : 0, kind = n % 2 === 0 && s.gs > 15 ? 'fly' : 'sweep';
        c = st.cine = { n, kind, t0: env.time };
        if (kind === 'fly') {
          const p = geo.offset(s.lat, s.lon, s.track + ((n / 2) % 2 ? 14 : -14), clamp(s.gs * 4.5, 150, 600));
          c.lat = p.lat; c.lon = p.lon; c.alt = Math.max(env.ground(p.lat, p.lon) + 6, s.alt - 8 + (n % 3) * 9);
        }
      }
      if (c.kind === 'fly') { pos = [(c.lon - s.lon) * geo.MLON * Math.cos(s.lat * D), c.alt, (c.lat - s.lat) * geo.MLAT]; fov = clamp(spec.len * 3 / Math.max(40, Math.hypot(pos[0], pos[1] - s.alt, pos[2])) * z, 0.12, 1.0); }
      else {
        const a = s.psi + (c.n % 4 < 2 ? 0.5 : 3.6) + (env.time - c.t0) * 0.09 + v.yaw, d = (Math.max(spec.len, spec.span) * 1.15 + 6) * z;
        pos = [Math.sin(a) * d, s.alt + d * (0.06 + 0.1 * (c.n % 3)), Math.cos(a) * d]; fov = 0.75;
      }
    } else { // chase and orbit
      const dist = Math.max(spec.len, spec.span) * 1.35 * z + 8, yaw = s.psi + Math.PI + v.yaw;
      pos = [Math.sin(yaw) * Math.cos(v.pitch) * dist, s.alt + Math.sin(v.pitch) * dist + spec.dia, Math.cos(yaw) * Math.cos(v.pitch) * dist];
      target = [0, s.alt + spec.dia * 0.6, 0];
    }
    /* never put an outside camera under the ground */
    if (cam !== 'landing' && cam !== 'wing' && cam !== 'engine' && cam !== 'tail') {
      const g = env.ground(s.lat + pos[2] / geo.MLAT, s.lon + pos[0] / (geo.MLON * Math.cos(s.lat * D)));
      if (pos[1] < g + 2) pos[1] = g + 2;
    }
    return { interior: false, pos, target, fov, minZ: cam === 'engine' || cam === 'landing' ? 0.5 : 1.5 };
  }

  F.cameras = { LIST, INTERIOR, DECK, toWorld, eyePoint, engineAnchor, createState, set, reset, drag, pinch, tap, pose, defaults };
  if (typeof module !== 'undefined') module.exports = F.cameras;
})(typeof window !== 'undefined' ? window : globalThis);
