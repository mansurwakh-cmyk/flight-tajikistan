/* ground3d.js — what moves around a parked aircraft: jet bridge, stairs, fuel truck, baggage train, bus,
   pushback tug and ground crew. Positions follow the service states from ops.js. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, D = geo.D2R;
  const lerp = (a, b, t) => a + (b - a) * t;

  F.ground3d = {
    create(scene) {
      const mats = {};
      function M(name, r, g, b, glow) {
        if (mats[name]) return mats[name];
        const m = new BABYLON.StandardMaterial('gnd_' + name, scene); m.diffuseColor = new BABYLON.Color3(r, g, b); m.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);
        if (glow) m.emissiveColor = new BABYLON.Color3(r * glow, g * glow, b * glow);
        return (mats[name] = m);
      }
      const node = (name, parent) => { const n = new BABYLON.TransformNode(name, scene); n.parent = parent || null; return n; };
      function put(m, material, parent, x, y, z) { m.material = material; m.parent = parent; m.position.set(x, y, z); m.isPickable = false; return m; }
      const box = (p, w, h, d, material, x, y, z) => put(BABYLON.MeshBuilder.CreateBox('g', { width: w, height: h, depth: d }, scene), material, p, x, y, z);
      const cyl = (p, d, h, material, x, y, z, tess) => put(BABYLON.MeshBuilder.CreateCylinder('gc', { diameter: d, height: h, tessellation: tess || 10 }, scene), material, p, x, y, z);
      function wheels(p, len, wid, d) { for (const x of [-len / 2, len / 2]) for (const z of [-wid / 2, wid / 2]) { const w = cyl(p, d, 0.35, M('tyre', 0.07, 0.07, 0.08), x, d / 2, z, 12); w.rotation.x = Math.PI / 2; } }
      /* vehicles are built facing +x */
      function truck(parent, color, len, body) {
        const n = node('truck', parent); wheels(n, len * 0.7, 2.3, 0.95);
        box(n, len, 0.5, 2.2, M('chassis', 0.18, 0.19, 0.22), 0, 0.9, 0);
        box(n, 1.8, 1.7, 2.3, color, len / 2 - 0.9, 2.0, 0); box(n, 0.1, 0.8, 2.1, M('gglass', 0.15, 0.3, 0.45, 0.3), len / 2 + 0.02, 2.3, 0);
        cyl(n, 0.3, 0.25, M('amber', 1, 0.65, 0.05, 0.9), len / 2 - 0.9, 3.0, 0, 8);
        if (body) body(n);
        return n;
      }
      const folk = F.people.of(scene);
      const human = (parent, o) => folk.make(Object.assign({ parent, shadow: '#4a4e55' }, o));
      /* passengers walking from the apron up the stairs into the aircraft */
      function boarding(o, v, dt) {
        const b = o.board, open = v.doors && o.stairsUp && !v.s.push;
        if (!open) { for (const q of b.list) q.p.dispose(); b.list = []; b.left = null; b.greeter.show(false); return; }
        b.greeter.show(true); b.greeter.animate(v.t, b.list.length ? 'talk' : 'stand');
        if (b.left == null) b.left = Math.min(v.pax || 0, 60);
        b.gap -= dt;
        if (b.left > 0 && b.gap <= 0 && b.list.length < 14) {
          b.gap = 1.3 + geo.hash(b.n, 7) * 1.2; b.n++; b.left--;
          const p = human(o.local, { role: 'passenger', seed: b.n * 13 + o.gate.n });
          b.list.push({ p, i: 0, lane: (geo.hash(b.n, 11) - 0.5) * 0.5 });
          p.root.position.set(o.path[0][0], o.path[0][1], o.path[0][2]);
        }
        for (let k = b.list.length - 1; k >= 0; k--) {
          const q = b.list[k], to = o.path[q.i + 1], at = q.p.root.position;
          const dx = to[0] + (q.i < 1 ? q.lane : 0) - at.x, dy = to[1] - at.y, dz = to[2] - at.z, d = Math.hypot(dx, dy, dz), step = (q.i ? 0.8 : 1.35) * dt;
          if (d <= step) { at.set(at.x + dx, to[1], to[2]); if (++q.i >= o.path.length - 1) { q.p.dispose(); b.list.splice(k, 1); continue; } }
          else { at.set(at.x + dx / d * step, at.y + dy / d * step, at.z + dz / d * step); if (Math.abs(dx) + Math.abs(dz) > 0.02) q.p.face(Math.atan2(dx, dz), dt); }
          q.p.animate(v.t, 'walk');
        }
      }

      let cur = null, tug = null, tugKey = '';
      function dispose() { if (cur) { cur.root.dispose(); cur = null; } }
      function build(a, gate, spec) {
        dispose();
        const root = node('gndroot'), inner = node('gndinner', root); inner.rotation.y = a.hdg * D;
        const local = node('gndlocal', inner); // airport frame: x right of the runway, z along it
        const L = spec.len, R = spec.dia / 2, prop = !!spec.prop, full = a.type === 'real' || a.type === 'intl';
        const dx0 = F.ops.layout(a).front - 308, doorY = Math.max(0.6, spec.gearH - R * 0.45), front = gate.x + (prop ? -0.2 : 0.34) * L, rear = gate.x - 0.28 * L, side = gate.z + R + 0.5;
        const o = { root, inner, local, a, gate, spec, key: a.id + gate.n + spec.id, units: {} };
        const orange = M('gorange', 0.95, 0.5, 0.05), white = M('gwhite', 0.9, 0.9, 0.88), blue = M('gblue', 0.12, 0.32, 0.72), yellow = M('gyellow', 0.95, 0.75, 0.05), steel = M('gsteel', 0.6, 0.64, 0.7);
                /* jet bridge: rotunda by the terminal, telescoping tunnel and cab */
        if (full && !prop) {
          const rot = [284 + dx0, gate.z + 24], g = node('jb', local);
          cyl(g, 5, 3.4, steel, rot[0], doorY + 1.5, rot[1], 14);
          const tube = box(g, 1, 2.8, 3, white, 0, doorY + 1.45, 0), cab = node('cab', g);
          box(cab, 3.6, 3.2, 3.8, steel, 0, doorY + 1.45, 0); box(cab, 0.2, 2.2, 2.2, M('bellows', 0.08, 0.08, 0.09), -1.9, doorY + 1.3, 0);
          const post = box(g, 0.6, 1, 2.2, steel, 0, 0, 0);
          o.units.bridge = pos => {
            const ex = lerp(270 + dx0, front + 1.9, pos), ez = lerp(gate.z + 24, side + 1.6, pos);
            const dx = ex - rot[0], dz = ez - rot[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz) - Math.PI / 2;
            tube.position.x = rot[0] + dx / 2; tube.position.z = rot[1] + dz / 2; tube.scaling.x = len; tube.rotation.y = yaw;
            cab.position.set(ex, 0, ez); cab.rotation.y = yaw + Math.PI;
            post.position.set(ex + 3, (doorY) / 2, ez + dz / len * -3); post.scaling.y = doorY;
          };
          o.units.bridge(0);
        }
        const route = (n, path) => pos => { // drive along a path, facing the direction of travel
          const seg = Math.min(path.length - 2, Math.floor(pos * (path.length - 1))), t = pos * (path.length - 1) - seg, p = path[seg], q = path[seg + 1];
          n.position.x = lerp(p[0], q[0], t); n.position.z = lerp(p[1], q[1], t);
          n.rotation.y = Math.atan2(q[0] - p[0], q[1] - p[1]) - Math.PI / 2;
          n.setEnabled(pos > 0.001);
        };
        /* passenger stairs */
        { const n = node('stairs', local), steps = 8, rise = doorY;
          wheels(n, 3, 2, 0.8); box(n, 4.6, 0.4, 1.9, blue, 0, 0.75, 0);
          for (let i = 0; i < steps; i++) box(n, 0.55, 0.14, 1.5, white, -2.2 + i * 0.55, 0.9 + (rise - 0.9) * (i + 1) / steps, 0);
          for (const s of [-1, 1]) { const r = box(n, Math.hypot(4.4, rise), 0.08, 0.08, steel, 0, (rise + 0.9) / 2 + 1.0, s * 0.78); r.rotation.z = Math.atan2(rise - 0.9, 4.4); }
          box(n, 1.1, 0.12, 1.6, white, 2.6, rise, 0); box(n, 0.8, 0.9, 1.6, blue, -2.6, 1.1, 0);
          const tx = full && !prop ? rear : front, drive = route(n, [[tx - 25, gate.z + 40], [tx, side + 16], [tx, side + 3.1]]);
          o.units.stairs = pos => { drive(pos); o.stairsUp = pos > 0.999; if (o.stairsUp) n.rotation.y = Math.PI / 2; }; // climbs towards the door (-z)
          o.units.stairs(0);
          /* where boarding passengers walk: across the apron, up the steps, through the door */
          o.path = [[tx + 7, 0, side + 17], [tx, 0, side + 7.5], [tx, 0.9, side + 5.3], [tx, doorY, side + 1.1], [tx, doorY, gate.z + R * 0.55]];
          const greeter = human(local, { role: 'crew', seed: gate.n + 3, female: true, colour: '#0f7a5a', accent: '#e8b93c', shadow: null });
          greeter.root.position.set(tx + 0.5, doorY + 0.06, side + 0.6); greeter.show(false);
          o.board = { list: [], greeter, gap: 0, n: 0, left: null }; }
        /* fuel truck and hose */
        { const n = truck(local, red(), 7, p => { const t = cyl(p, 2.1, 4.4, white, -1.1, 2.25, 0, 16); t.rotation.z = Math.PI / 2; box(p, 4.4, 0.25, 2.14, red(), -1.1, 2.25, 0); });
          const fz = gate.z - Math.min(spec.span * 0.27, 13), fx = gate.x - L * 0.04;
          const hose = box(local, 0.12, 0.12, 2.6, M('hose', 0.05, 0.05, 0.05), fx, 0.2, fz + 2.4), drive = route(n, [[168, gate.z - 62], [fx - 14, fz - 9], [fx, fz]]);
          o.units.fuel = (pos, state) => { drive(pos); hose.setEnabled(state === 'working'); }; o.units.fuel(0); }
        /* baggage tractor, carts and belt loader */
        { const n = truck(local, yellow, 3.6);
          for (let i = 0; i < 3; i++) { const c = node('cart', n); c.position.x = -3.4 - i * 2.9; wheels(c, 1.5, 1.5, 0.6); box(c, 2.3, 0.15, 1.7, steel, 0, 0.75, 0);
            for (let k = 0; k < 4; k++) box(c, 0.85, 0.5 + geo.hash(i, k) * 0.35, 0.65, k % 2 ? blue : M('bag' + (i + k) % 3, 0.25 + 0.2 * ((i + k) % 3), 0.2, 0.2 + 0.1 * (k % 2)), -0.5 + (k % 2) * 0.95, 1.15, -0.4 + (k > 1 ? 0.8 : 0)); }
          const belt = node('belt', local), bx = gate.x + L * 0.2, bz = gate.z - R - 4.2;
          wheels(belt, 2, 1.4, 0.7); box(belt, 3, 0.5, 1.4, yellow, 0, 0.8, 0); const ramp = box(belt, 0.9, 0.18, 6, M('beltm', 0.12, 0.12, 0.14), 0, Math.max(1, spec.gearH - R) * 0.75, 1.6); ramp.rotation.x = -Math.atan2(Math.max(0.2, spec.gearH - R - 0.6), 6);
          const d1 = route(n, [[262 + dx0, gate.z - 42], [bx + 6, bz - 10], [bx - 5, bz - 7]]), d2 = pos => { belt.position.set(bx, 0, lerp(bz - 12, bz, pos)); belt.setEnabled(pos > 0.001); };
          o.units.baggage = pos => { d1(pos); d2(pos); }; o.units.baggage(0); }
        /* apron bus */
        { const n = node('bus', local); wheels(n, 7.5, 2.4, 1); box(n, 11, 2.3, 2.7, blue, 0, 1.9, 0); box(n, 11.05, 0.9, 2.75, M('gglass', 0.15, 0.3, 0.45, 0.3), 0, 2.4, 0); box(n, 11, 0.25, 2.7, white, 0, 3.2, 0);
          const drive = route(n, [[282 + dx0, gate.z + 66], [front + 12, side + 20], [front - 4, side + 11]]);
          o.units.bus = drive; o.units.bus(0); }
        /* ground crew: walk between jobs, then bend to them */
        const crew = [];
        for (let i = 0; i < 6; i++) { const p = human(local, { role: 'ground', seed: 31 + i }), c = { p, x: gate.x + [-6, 4, L * 0.2, L * 0.44, -L * 0.2, L * 0.55][i], z: gate.z + [-R - 9, -R - 3.5, -R - 6.5, R + 5, R + 7, -3][i], w: 2 + geo.hash(i, 3) * 3, at: i * 3.1 }; p.root.position.set(c.x, 0, c.z); crew.push(c); }
        const marsh = human(local, { role: 'ground', seed: 41, wands: true });
        marsh.root.position.set(gate.x + L / 2 + 9, 0, gate.z); marsh.root.rotation.y = -Math.PI / 2;
        /* the first officer's walk-round before engine start */
        const fo = human(local, { role: 'fo', seed: 52 }), hw = L / 2 + 2.5, hs = Math.min(spec.span * 0.36, 17);
        const round = [[gate.x + hw, gate.z + 2], [gate.x + L * 0.1, gate.z + hs], [gate.x - hw, gate.z + 3], [gate.x - hw, gate.z - 3], [gate.x + L * 0.1, gate.z - hs], [gate.x + hw, gate.z - 2]];
        let leg = 0, rest = 2; fo.root.position.set(round[0][0], 0, round[0][1]);
        o.people = (t, busy, dt, parked) => {
          crew.forEach((c, i) => {
            const job = Math.floor((t + c.at) / (busy ? 11 : 23)), tx = c.x + (geo.hash(job, i) - 0.5) * c.w * 2, tz = c.z + (geo.hash(job, i + 9) - 0.5) * 2.4;
            const at = c.p.root.position, dx = tx - at.x, dz = tz - at.z, d = Math.hypot(dx, dz), step = Math.min(d, 1.2 * dt);
            if (d > 0.15) { at.x += dx / d * step; at.z += dz / d * step; c.p.face(Math.atan2(dx, dz), dt); c.p.animate(t, 'walk'); }
            else c.p.animate(t, busy ? (i % 3 === 2 ? 'talk' : 'work') : 'stand');
          });
          marsh.animate(t, 'wave');
          fo.show(parked);
          if (!parked) return;
          if (rest > 0) { rest -= dt; fo.animate(t, 'stand'); return; }
          const to = round[(leg + 1) % round.length], at = fo.root.position, dx = to[0] - at.x, dz = to[1] - at.z, d = Math.hypot(dx, dz), step = 1.2 * dt;
          if (d <= step) { leg = (leg + 1) % round.length; rest = 1.5 + geo.hash(leg, 2) * 2; }
          else { at.x += dx / d * step; at.z += dz / d * step; fo.face(Math.atan2(dx, dz), dt); }
          fo.animate(t, 'walk');
        };
        cur = o; return o;
      }
      function red() { return M('gred', 0.8, 0.12, 0.1); }

      function buildTug(spec) {
        if (tug) tug.dispose();
        tug = node('tug'); const body = node('tugbody', tug), yellow = M('gyellow', 0.95, 0.75, 0.05), big = spec.len > 55;
        const w = big ? 3.4 : 2.6;
        wheels(body, 3.2, w, 1.1); box(body, 4.8, 1.1, w, yellow, 0, 1.15, 0); box(body, 1.5, 1.2, w * 0.8, yellow, 1.4, 2.2, 0); box(body, 0.1, 0.6, w * 0.75, M('gglass', 0.15, 0.3, 0.45, 0.3), 0.62, 2.4, 0);
        cyl(body, 0.3, 0.25, M('amber', 1, 0.65, 0.05, 0.9), 1.4, 2.95, 0, 8); const bar = spec.len * 0.16 + 1.6; // from the tug back to the nose wheel
        box(body, bar, 0.18, 0.18, M('chassis', 0.18, 0.19, 0.22), -(2.4 + bar / 2), 0.8, 0);
        const driver = human(body, { role: 'ground', seed: 61, shadow: null }); driver.root.position.set(-0.1, 1.25, 0); driver.root.rotation.y = Math.PI / 2; driver.animate(0, 'sit');
      }

      let last = 0;
      return {
        /* v: { s, a, gate, spec, services, t, lat, lon, doors, pax }; a/gate null when not near a stand */
        update(v) {
          const s = v.s;
          if (v.a && v.gate) {
            if (!cur || cur.key !== v.a.id + v.gate.n + v.spec.id) build(v.a, v.gate, v.spec);
            const cos = Math.cos(v.lat * D), a = v.a;
            cur.root.position.set((a.lon - v.lon) * geo.MLON * cos, a.elev + 0.14, (a.lat - v.lat) * geo.MLAT);
            cur.root.scaling.x = cos / Math.cos(a.lat * D);
            let busy = false;
            for (const k in cur.units) { const sv = v.services[k]; cur.units[k](sv ? sv.pos : 0, sv ? sv.state : 'idle'); if (sv && sv.state !== 'idle') busy = true; }
            const dt = Math.max(0, Math.min(0.1, v.t - last)); last = v.t;
            cur.people(v.t, busy, dt, s.engState === 'off' && s.onGround && !s.push && s.gs < 0.5);
            boarding(cur, v, dt);
          } else dispose();
          /* the tug is attached to the nose while pushing back, and drives away afterwards */
          if (s.push) {
            if (tugKey !== v.spec.id) { buildTug(v.spec); tugKey = v.spec.id; }
            const d = v.spec.len * 0.5 + 4;
            tug.setEnabled(true); tug.position.set(Math.sin(s.psi) * d, s.ground, Math.cos(s.psi) * d);
            tug.rotation.y = s.psi - Math.PI / 2; // the tow bar (-x) points back at the nose wheel
          } else if (tug) tug.setEnabled(false);
        },
        dispose() { dispose(); if (tug) { tug.dispose(); tug = null; tugKey = ''; } }
      };
    }
  };
})();
