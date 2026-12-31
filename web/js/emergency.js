/* emergency.js — things that go wrong in flight (version 5.00): an engine fire or failure, a bird strike, smoke in
   the cabin; the MAYDAY, the smoke and flames, and the fire trucks after touchdown. The rules are plain functions
   (tested in Node); only createFx() needs Babylon. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};

  const TYPES = {
    engfire: { engine: true, fire: true },
    engfail: { engine: true, fire: false },
    birds: { engine: true, fire: false },
    smoke: { engine: false, fire: true }
  };
  const CHANCE = { off: 0, rare: 0.08, often: 0.5 };
  const E = F.emergency = { TYPES, CHANCE };

  /* what will go wrong on this flight, if anything. rnd: () -> 0..1 */
  E.plan = function (rnd, setting, airborne) {
    if (!(rnd() < (CHANCE[setting] || 0))) return null;
    const type = Object.keys(TYPES)[Math.floor(rnd() * 4) % 4];
    const phases = airborne ? ['cruise', 'approach'] : ['climb', 'climb', 'cruise', 'approach'];
    const phase = phases[Math.floor(rnd() * phases.length) % phases.length];
    const at = phase === 'climb' ? 120 + rnd() * 600 : phase === 'cruise' ? 40 + rnd() * 300 : 9000 + rnd() * 12000;
    return { type, phase, at, side: rnd() < 0.5 ? -1 : 1 };
  };

  /* has the planned moment come? f: { agl, airTime (s), took, onGround, dist (m to the destination) } */
  E.due = function (plan, f) {
    if (!plan || f.onGround || !f.took) return false;
    if (plan.phase === 'climb') return f.agl > plan.at;
    if (plan.phase === 'cruise') return f.airTime > plan.at && f.agl > 600;
    return f.dist < plan.at && f.agl > 250 && f.airTime > 45;
  };

  /* a failure as it now stands; side: -1 left, +1 right */
  E.start = (type, side) => ({ type, side: side || 1, t: 0, fire: TYPES[type].fire, out: 0, rescue: null });

  /* what it does to the aircraft state (physics reads dead, damage, yawPull) */
  E.apply = function (em, s, spec) {
    if (TYPES[em.type].engine) {
      s.dead = 1; s.damage = 1;
      s.yawPull = em.side * 0.028 / (spec.engines || 2); // the nose swings towards the dead engine
    } else s.damage = 0.3;
  };

  /* the fire bottle: flames go out after a few seconds, the engine stays shut */
  E.extinguish = em => { if (!em.fire || em.out) return false; em.out = 3; return true; };
  E.step = function (em, dt) {
    em.t += dt;
    if (em.out > 0 && (em.out -= dt) <= 0) { em.out = 0; em.fire = false; }
    if (em.rescue) {
      em.rescue.t += dt;
      if (em.rescue.t > E.FIRE_OUT) em.fire = false;
    }
  };

  /* the nearest airport this aircraft can use; longer and paved runways count as closer */
  E.nearest = function (airports, lat, lon, spec, haversine) {
    let best = null, score = Infinity;
    for (const a of airports) {
      if (!a || a.type === 'fiction') continue;
      const fits = a.len >= spec.minRwy * 0.95, d = haversine(lat, lon, a.lat, a.lon) + (fits ? 0 : 5e6) + (a.len < spec.minRwy * 1.2 ? 8000 : 0);
      if (d < score) { score = d; best = a; }
    }
    return best;
  };

  /* ---------- after touchdown: fire trucks drive in, spray, and leave ---------- */
  E.ARRIVE = 9; E.SPRAY_END = 21; E.FIRE_OUT = 17; E.DONE = 31;
  E.TRUCKS = 3;
  const SPOTS = [[24, 10], [30, -12], [20, 27]], HOME = 230;
  const ease = x => x * x * (3 - 2 * x);
  /* truck k at time t: metres right of and ahead of the aircraft, heading against the aircraft's, spraying */
  E.truck = function (k, t, side) {
    const [r, f] = SPOTS[k % SPOTS.length], far = HOME + k * 35;
    let right = r, yaw = -Math.PI / 2, moving = false;
    if (t < E.ARRIVE) { const x = Math.max(0, (t - k * 0.6) / (E.ARRIVE - k * 0.6)); right = far + (r - far) * ease(Math.max(0, x)); moving = true; }
    else if (t > E.SPRAY_END + 1) { const x = Math.min(1, (t - E.SPRAY_END - 1 - k * 0.5) / (E.DONE - E.SPRAY_END - 3)); right = r + (far - r) * ease(Math.max(0, x)); yaw = Math.PI / 2; moving = true; }
    return { right: right * side, fwd: f, yaw: yaw * side, moving, spraying: t >= E.ARRIVE && t <= E.SPRAY_END };
  };
  /* aircraft frame -> east and north metres */
  E.place = (psi, right, fwd) => ({ x: right * Math.cos(psi) + fwd * Math.sin(psi), z: -right * Math.sin(psi) + fwd * Math.cos(psi) });
  /* 0..1: how thick the smoke is */
  E.smoke = em => !em ? 0 : em.rescue ? (em.fire ? 1 : Math.max(0, 1 - (em.rescue.t - E.FIRE_OUT) / 8)) * 1 : em.fire ? 1 : TYPES[em.type].engine ? 0.5 : TYPES[em.type].fire ? 0.15 : 0;

  /* ---------- drawing ---------- */
  E.createFx = function (scene, geo) {
    const C = (r, g, b) => new BABYLON.Color3(r, g, b);
    function source(name, color, alpha, glow) {
      const m = BABYLON.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 5 }, scene), mat = new BABYLON.StandardMaterial(name + 'M', scene);
      mat.diffuseColor = color; mat.emissiveColor = glow ? color : color.scale ? color.scale(0.35) : color; mat.specularColor = C(0, 0, 0); mat.alpha = alpha; mat.disableLighting = !!glow;
      m.material = mat; m.isVisible = false; m.isPickable = false; return m;
    }
    const SRC = { smoke: source('emSmoke', C(0.22, 0.22, 0.23), 0.42), fire: source('emFire', C(1, 0.46, 0.08), 0.8, true), water: source('emWater', C(0.82, 0.9, 1), 0.55, true) };
    const LIFE = { smoke: 3.2, fire: 0.4, water: 0.9 }, MAX = { smoke: 70, fire: 22, water: 90 };
    const pool = { smoke: [], fire: [], water: [] };
    let trucks = null;
    function spawn(kind, o) {
      let p = pool[kind].find(q => q.age >= q.life);
      if (!p) { if (pool[kind].length >= MAX[kind]) return; const mesh = SRC[kind].createInstance(kind + pool[kind].length); mesh.isPickable = false; p = { mesh }; pool[kind].push(p); }
      Object.assign(p, { age: 0, life: LIFE[kind] * (0.75 + Math.random() * 0.5) }, o);
      p.mesh.setEnabled(true);
    }
    function mat(name, color, glow) { const m = new BABYLON.StandardMaterial(name, scene); m.diffuseColor = color; m.specularColor = C(0.1, 0.1, 0.1); if (glow) m.emissiveColor = color; return m; }
    function makeTruck(n) {
      const root = new BABYLON.TransformNode('fireTruck' + n, scene), red = mat('ftRed', C(0.82, 0.08, 0.05)), dark = mat('ftDark', C(0.08, 0.08, 0.09)), glass = mat('ftGlass', C(0.35, 0.55, 0.7)), white = mat('ftWhite', C(0.92, 0.92, 0.9)), blue = mat('ftBlue', C(0.1, 0.35, 1), true);
      const box = (w, h, d, x, y, z, m) => { const b = BABYLON.MeshBuilder.CreateBox('ft', { width: w, height: h, depth: d }, scene); b.parent = root; b.position.set(x, y, z); b.material = m; b.isPickable = false; return b; };
      box(2.6, 1.9, 6.4, 0, 1.9, -0.8, red); box(2.6, 2.3, 2.3, 0, 2.1, 3.55, red); box(2.45, 0.8, 0.1, 0, 2.7, 4.72, glass); box(2.62, 0.25, 6.4, 0, 1.6, -0.8, white);
      for (const x of [-1.25, 1.25]) for (const z of [-3, -1.2, 3.4]) box(0.45, 1.1, 1.1, x, 0.55, z, dark);
      box(0.3, 0.3, 2.6, 0, 3.1, -0.4, white);
      const lamps = [box(0.5, 0.28, 0.4, -0.8, 3.4, 3.6, blue), box(0.5, 0.28, 0.4, 0.8, 3.4, 3.6, blue)];
      return { root, lamps };
    }
    const fx = {
      /* o: { em, s (flight state), spec, dt, rate, time } — the aircraft is at x = z = 0 */
      frame(o) {
        const { em, s, spec, dt, time } = o, rate = o.rate || 1, level = E.smoke(em);
        const engine = em && TYPES[em.type].engine;
        const at = E.place(s.psi, engine ? em.side * spec.span * 0.17 : 0, engine ? -1 : -spec.len * 0.15);
        const y = s.alt - (engine ? spec.gearH * 0.45 : -1.5), size = Math.max(1, spec.len / 30);
        if (level > 0 && dt > 0) {
          const n = level * dt * 24;
          for (let i = Math.floor(n + Math.random()); i > 0; i--) spawn('smoke', { x: at.x + (Math.random() - 0.5) * 2, y, z: at.z + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 2, vy: s.onGround ? 3 + Math.random() * 2 : 1, vz: (Math.random() - 0.5) * 2, s0: 1.4 * size, s1: (s.onGround ? 9 : 7) * size });
          if (em.fire) for (let i = Math.floor(dt * 45 + Math.random()); i > 0; i--) spawn('fire', { x: at.x + (Math.random() - 0.5) * 1.5 * size, y: y + Math.random(), z: at.z + (Math.random() - 0.5) * 1.5 * size, vx: 0, vy: 2, vz: 0, s0: 2.1 * size, s1: 0.5 * size });
        }
        const r = em && em.rescue;
        if (r && r.t < E.DONE) {
          if (!trucks) trucks = Array.from({ length: E.TRUCKS }, (_, k) => makeTruck(k));
          trucks.forEach((tr, k) => {
            const q = E.truck(k, r.t, em.side), p = E.place(s.psi, q.right, q.fwd);
            const lat = s.lat + p.z / geo.MLAT, lon = s.lon + p.x / (geo.MLON * Math.cos(s.lat * geo.D2R)), g = geo.height(lat, lon);
            tr.root.setEnabled(true); tr.root.position.set(p.x, g, p.z); tr.root.rotation.y = s.psi + q.yaw;
            tr.lamps.forEach((l, i) => l.setEnabled(Math.floor(time * 6 + i + k) % 2 === 0));
            if (q.spraying && dt > 0) for (let i = Math.floor(dt * 30 + Math.random()); i > 0; i--) {
              const flight = 0.8, g9 = 14, jx = at.x + (Math.random() - 0.5) * 3, jz = at.z + (Math.random() - 0.5) * 3, y0 = g + 3.6;
              spawn('water', { x: p.x, y: y0, z: p.z, vx: (jx - p.x) / flight, vy: (y - y0) / flight + g9 * flight / 2, vz: (jz - p.z) / flight, gy: g9, s0: 0.4, s1: 2.6 });
            }
          });
        } else if (trucks) for (const tr of trucks) tr.root.setEnabled(false);
        const moved = [(s.vel[0] || 0) * dt * rate, (s.vel[2] || 0) * dt * rate];
        for (const kind in pool) for (const p of pool[kind]) {
          if (p.age >= p.life) continue;
          p.age += dt;
          if (p.age >= p.life) { p.mesh.setEnabled(false); continue; }
          p.x += p.vx * dt - moved[0]; p.z += p.vz * dt - moved[1]; p.vy -= (p.gy || 0) * dt; p.y += p.vy * dt;
          p.mesh.position.set(p.x, p.y, p.z); p.mesh.scaling.setAll(p.s0 + (p.s1 - p.s0) * p.age / p.life);
        }
      },
      clear() {
        for (const kind in pool) for (const p of pool[kind]) { p.age = p.life; p.mesh.setEnabled(false); }
        if (trucks) for (const tr of trucks) tr.root.setEnabled(false);
      }
    };
    return fx;
  };

  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
