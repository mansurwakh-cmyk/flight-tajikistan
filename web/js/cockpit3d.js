/* cockpit3d.js — a narrow-body (737-style) flight deck with live displays and working switches.
   Dimensions are metres from the point between the pilots' eyes (x right, y up, z forward). The whole deck is
   drawn K times larger and K times further away, which looks identical and keeps it clear of the near plane. */
(function () {
  'use strict';
  const F = window.FST, I = F.instruments;
  const K = 3, PI = Math.PI;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  F.cockpit = {
    K,
    build(scene, spec, parent) {
      const V = (x, y, z) => new BABYLON.Vector3(x, y, z), C = h => BABYLON.Color3.FromHexString(h);
      const root = new BABYLON.TransformNode('deck', scene); root.parent = parent; root.scaling.setAll(K);
      const mats = [], textures = [], meshes = [];
      const airbus = spec.maker === 'Airbus';
      function mat(hex, opts) {
        const m = new BABYLON.StandardMaterial('deckM', scene); m.diffuseColor = C(hex); m.specularColor = new BABYLON.Color3(0.08, 0.08, 0.09); m.backFaceCulling = false; m.fogEnabled = false;
        m.metadata = { base: C(hex), lamp: !!(opts && opts.lamp) }; mats.push(m); return m;
      }
      const shell = mat(airbus ? '#3f4f63' : '#4b4f55'), dark = mat('#23262b'), black = mat('#0d0f12'), panelM = mat(airbus ? '#5a7089' : '#6a675f'),
        knobM = mat('#cfd3da'), yellow = mat('#d8a017'), red = mat('#b01722'), seatM = mat('#2c3441'), floorM = mat('#2a2c30');

      function add(m, material, x, y, z, p) {
        m.parent = p || root; m.position.set(x, y, z); if (material) m.material = material;
        m.renderingGroupId = 1; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.metadata = { deck: true }; meshes.push(m); return m;
      }
      const box = (w, h, d, material, x, y, z, p) => add(BABYLON.MeshBuilder.CreateBox('d', { width: w, height: h, depth: d }, scene), material, x, y, z, p);
      const cyl = (d, h, material, x, y, z, p, tess) => add(BABYLON.MeshBuilder.CreateCylinder('c', { diameter: d, height: h, tessellation: tess || 12 }, scene), material, x, y, z, p);
      const ball = (d, material, x, y, z, p) => add(BABYLON.MeshBuilder.CreateSphere('s', { diameter: d, segments: 8 }, scene), material, x, y, z, p);
      /* square bar from a to b */
      function beam(a, b, t, material) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(d[0], d[1], d[2]);
        const m = box(t, t, len, material, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        m.rotation.y = Math.atan2(d[0], d[2]); m.rotation.x = -Math.atan2(d[1], Math.hypot(d[0], d[2])); return m;
      }
      const act = (m, name) => { m.isPickable = true; m.metadata.act = name; return m; };

      /* a flat screen or switch panel painted on a canvas */
      function screenMat(w, h) {
        const tex = new BABYLON.DynamicTexture('deckT', { width: w, height: h }, scene, false); textures.push(tex);
        const m = new BABYLON.StandardMaterial('deckS', scene); m.disableLighting = true; m.emissiveTexture = tex; m.backFaceCulling = false; m.fogEnabled = false; mats.push(m);
        return { tex, m };
      }
      const screens = {};
      function screen(name, rate, cw, ch, draw) {
        const s = screenMat(cw, ch);
        screens[name] = { tex: s.tex, m: s.m, w: cw, h: ch, draw, rate, t: Math.random() * rate, regions: [] };
        return screens[name];
      }
      function show(sc, w, h, x, y, z, tilt, pickable) {
        const p = add(BABYLON.MeshBuilder.CreatePlane('scr', { width: w, height: h }, scene), sc.m, x, y, z);
        p.rotation.x = tilt || 0; if (pickable) { p.isPickable = true; p.metadata.screen = sc; }
        return p;
      }

      /* ---------- shell: floor, walls, ceiling, window frames ---------- */
      box(2.2, 0.04, 2.0, floorM, 0, -1.22, -0.05);
      for (const s of [-1, 1]) {
        box(0.05, 0.98, 1.6, shell, s * 1.07, -0.72, -0.05);                 // side wall below the windows
        box(0.14, 0.05, 1.3, dark, s * 1.0, -0.22, 0.05);                    // window sill
        box(0.05, 0.62, 0.5, shell, s * 1.07, 0.05, -0.62);                  // wall behind the side windows
        beam([s * 0.62, -0.19, 0.93], [s * 0.55, 0.36, 0.56], 0.05, dark);   // windshield side post
        beam([s * 1.02, -0.2, 0.48], [s * 0.9, 0.38, 0.3], 0.055, dark);     // side window post
        beam([s * 1.05, -0.2, -0.36], [s * 0.93, 0.4, -0.36], 0.07, shell);
        beam([s * 0.55, 0.36, 0.56], [s * 0.93, 0.4, -0.36], 0.06, dark);    // top rail
        box(0.3, 0.06, 0.45, shell, s * 0.86, -0.62, 0.22);                  // side console
      }
      beam([0, -0.19, 1.04], [0, 0.34, 0.66], 0.032, dark);                  // centre post
      beam([-0.57, 0.36, 0.57], [0, 0.34, 0.66], 0.06, dark); beam([0, 0.34, 0.66], [0.57, 0.36, 0.57], 0.06, dark);
      box(1.9, 0.04, 1.15, shell, 0, 0.47, -0.25);                           // ceiling
      box(2.2, 1.75, 0.05, shell, 0, -0.35, -0.92);                          // aft wall
      box(0.62, 1.5, 0.02, dark, 0, -0.45, -0.89);                           // flight deck door
      act(box(0.05, 0.02, 0.02, knobM, 0.2, -0.45, -0.87), 'chime');

      /* ---------- glareshield and main panel ---------- */
      box(1.96, 0.055, 0.22, dark, 0, -0.215, 0.775);
      box(1.94, 0.012, 0.3, black, 0, -0.182, 0.83);
      const back = box(1.94, 0.33, 0.03, panelM, 0, -0.405, 0.815); back.rotation.x = 0.18;
      const lower = box(0.62, 0.27, 0.03, panelM, 0, -0.66, 0.745); lower.rotation.x = 0.55;
      for (const s of [-1, 1]) { box(0.62, 0.3, 0.03, black, s * 0.66, -0.73, 0.9); box(0.05, 0.5, 0.05, dark, s * 0.34, -0.82, 0.82); }

      const sc = {
        pfd: screen('pfd', 0.066, 400, 400, (g, c) => I.pfd(g, c)),
        nd: screen('nd', 0.2, 400, 400, (g, c) => I.nd(g, c)),
        eicas: screen('eicas', 0.12, 400, 400, (g, c) => I.eicas(g, c)),
        systems: screen('systems', 0.25, 400, 400, (g, c) => I.systems(g, c)),
        standby: screen('standby', 0.12, 600, 200, (g, c) => I.standby(g, c)),
        mcp: screen('mcp', 0.2, 1024, 128, (g, c) => I.mcp(g, c)),
        radio: screen('radio', 0.5, 512, 256, (g, c) => I.radio(g, c)),
        over: screen('overhead', 0.33, 512, 384, (g, c) => I.overhead(g, c))
      };
      for (const s of [-1, 1]) {
        show(sc.pfd, 0.2, 0.2, s * 0.68, -0.375, 0.778, 0.18);
        show(sc.nd, 0.2, 0.2, s * 0.465, -0.375, 0.778, 0.18);
      }
      show(sc.standby, 0.21, 0.07, -0.235, -0.31, 0.787, 0.18);
      show(sc.eicas, 0.19, 0.19, -0.015, -0.375, 0.778, 0.18);
      show(sc.systems, 0.19, 0.19, 0, -0.64, 0.712, 0.55);
      show(sc.mcp, 0.76, 0.095, 0, -0.212, 0.659, 0, true);

      /* gear lever with three lamps */
      const lampOff = mat('#1a2a20', { lamp: true }), lampG = mat('#23d16b', { lamp: true }), lampR = mat('#ff2b36', { lamp: true });
      const lamps = [[0.235, -0.262], [0.208, -0.292], [0.262, -0.292]].map(([x, y]) => ball(0.019, lampOff, x, y, 0.775));
      const gearPiv = new BABYLON.TransformNode('gp', scene); gearPiv.parent = root; gearPiv.position.set(0.235, -0.385, 0.79);
      act(box(0.02, 0.02, 0.11, knobM, 0, 0, -0.055, gearPiv), 'gear');
      const gearKnob = act(cyl(0.062, 0.03, black, 0, 0, -0.12, gearPiv), 'gear'); gearKnob.rotation.z = PI / 2;
      act(box(0.07, 0.17, 0.01, dark, 0.235, -0.385, 0.792), 'gear');

      /* ---------- centre pedestal ---------- */
      box(0.46, 0.34, 0.68, shell, 0, -0.93, 0.36);
      box(0.44, 0.012, 0.66, dark, 0, -0.752, 0.36);
      const radio = show(sc.radio, 0.34, 0.17, 0, -0.742, 0.16, PI / 2, true);
      radio.position.y = -0.742;
      const levers = [], n = spec.engines;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * (n === 4 ? 0.042 : 0.065);
        const piv = new BABYLON.TransformNode('tl', scene); piv.parent = root; piv.position.set(x, -0.77, 0.47);
        act(box(0.016, 0.2, 0.022, knobM, 0, 0.1, 0, piv), 'throttle'); act(box(n === 4 ? 0.038 : 0.058, 0.045, 0.06, black, 0, 0.215, 0, piv), 'throttle');
        levers.push(piv);
      }
      box(0.3, 0.02, 0.26, black, 0, -0.74, 0.47);
      const spdPiv = new BABYLON.TransformNode('sb', scene); spdPiv.parent = root; spdPiv.position.set(-0.16, -0.77, 0.47);
      act(box(0.014, 0.17, 0.018, knobM, 0, 0.085, 0, spdPiv), 'spoiler'); act(box(0.05, 0.035, 0.035, black, 0, 0.18, 0, spdPiv), 'spoiler');
      const flapPiv = new BABYLON.TransformNode('fl', scene); flapPiv.parent = root; flapPiv.position.set(0.16, -0.77, 0.47);
      act(box(0.014, 0.15, 0.018, knobM, 0, 0.075, 0, flapPiv), 'flapLever'); act(box(0.06, 0.03, 0.05, knobM, 0, 0.165, 0, flapPiv), 'flapLever');
      act(box(0.075, 0.02, 0.09, dark, 0.16, -0.735, 0.59), 'flapsDn'); act(box(0.075, 0.02, 0.09, dark, 0.16, -0.735, 0.35), 'flapsUp');
      const park = new BABYLON.TransformNode('pk', scene); park.parent = root; park.position.set(-0.17, -0.745, 0.3);
      act(box(0.025, 0.08, 0.025, knobM, 0, 0.02, 0, park), 'park'); act(box(0.075, 0.03, 0.035, red, 0, 0.065, 0, park), 'park');
      for (const s of [-1, 1]) { const h = act(box(0.04, 0.05, 0.03, s < 0 ? red : yellow, s * 0.07, -0.725, 0.04), 'engines'); h.rotation.x = 0.3; }

      /* ---------- overhead panel ---------- */
      box(0.66, 0.04, 0.5, shell, 0, 0.425, 0.23);
      show(sc.over, 0.56, 0.42, 0, 0.4, 0.23, -PI / 2, true);

      /* ---------- control columns or sidesticks ---------- */
      const wheels = [], columns = [];
      for (const s of [-1, 1]) {
        if (airbus) {
          const piv = new BABYLON.TransformNode('ss', scene); piv.parent = root; piv.position.set(s * 0.82, -0.6, 0.3);
          cyl(0.035, 0.11, black, 0, 0.055, 0, piv); box(0.05, 0.07, 0.04, black, 0, 0.13, 0, piv); ball(0.016, red, -s * 0.02, 0.165, -0.015, piv);
          columns.push(piv);
          box(0.22, 0.012, 0.3, dark, s * 0.55, -0.6, 0.5);                  // tray table
        } else {
          const col = new BABYLON.TransformNode('col', scene); col.parent = root; col.position.set(s * 0.5, -1.18, 0.56);
          cyl(0.055, 0.56, black, 0, 0.28, 0, col);
          const wheel = new BABYLON.TransformNode('wh', scene); wheel.parent = col; wheel.position.set(0, 0.57, -0.04);
          box(0.27, 0.03, 0.035, black, 0, -0.03, 0, wheel); box(0.1, 0.075, 0.045, black, 0, -0.01, 0, wheel);
          for (const t of [-1, 1]) { const grip = box(0.035, 0.13, 0.035, black, t * 0.14, 0.03, 0, wheel); grip.rotation.z = -t * 0.22; ball(0.016, red, t * 0.152, 0.098, -0.02, wheel); }
          columns.push(col); wheels.push(wheel);
        }
        /* seats */
        box(0.46, 0.09, 0.46, seatM, s * 0.5, -0.9, -0.18); box(0.46, 0.72, 0.09, seatM, s * 0.5, -0.5, -0.44); box(0.26, 0.17, 0.08, seatM, s * 0.5, -0.02, -0.47);
        box(0.06, 0.04, 0.34, dark, s * 0.76, -0.68, -0.14);
      }
      /* wipers outside the windshield */
      const wipers = [-1, 1].map(s => { const piv = new BABYLON.TransformNode('wp', scene); piv.parent = root; piv.position.set(s * 0.44, -0.17, 1.0); box(0.012, 0.34, 0.012, black, 0, 0.17, 0, piv); piv.rotation.z = s * 1.45; piv.rotation.x = -0.5; return piv; });
      const dome = mat('#f3efe2', { lamp: true }); box(0.14, 0.012, 0.14, dome, 0, 0.446, -0.3);
      /* the other pilot, in the seat the viewer is not using */
      const mate = F.people.of(scene).make({ parent: root, role: 'fo', seed: 5 });
      mate.root.position.set(0.5, -1.39, -0.2); mate.animate(0, 'sit');
      for (const m of mate.parts) m.metadata = { deck: true };

      let lightKey = '';
      return {
        root, screens,
        setEnabled(on) { root.setEnabled(on); },
        /* c = instrument context; eye = [x,y,z] of the viewer in deck coordinates; base = deck origin in aircraft coordinates */
        update(c, dt, view) {
          const s = c.s, e = view.eye, base = view.base;
          root.position.set(base[0] + e[0] * (1 - K), base[1] + e[1] * (1 - K), base[2] + e[2] * (1 - K));
          mate.root.position.x = e[0] > 0.25 ? -0.5 : 0.5; mate.animate(view.time, 'sit');
          let budget = 2; // repaint at most two displays per frame
          for (const k in screens) {
            const d = screens[k]; d.t += dt;
            if (d.t < d.rate || budget <= 0) continue;
            d.t = 0; budget--;
            const g = d.tex.getContext(), regions = d.draw(g, c); if (regions) d.regions = regions; d.tex.update();
          }
          const thr = -0.5 + s.throttle * 1.0;
          for (const l of levers) l.rotation.x = thr;
          spdPiv.rotation.x = -0.55 + (s.spoiler > 0 ? s.spoiler : s.spoilerArm ? 0.2 : 0) * -0.4 + 0.45;
          flapPiv.rotation.x = 0.5 - s.flaps / 3 * 1.0;
          park.position.y = s.parking ? -0.722 : -0.745;
          gearPiv.rotation.x += ((s.gearDown ? -0.35 : 0.42) - gearPiv.rotation.x) * Math.min(1, dt * 8);
          const lm = s.gearPos > 0.98 ? lampG : s.gearPos < 0.02 ? lampOff : lampR;
          for (const l of lamps) if (l.material !== lm) l.material = lm;
          if (airbus) { for (const p of columns) { p.rotation.z = -s.stick.x * 0.3; p.rotation.x = -s.stick.y * 0.3; } }
          else {
            for (const col of columns) col.rotation.x = -s.stick.y * 0.14;
            const roll = s.ap.on ? clamp(s.p * 4, -1, 1) : s.stick.x;
            for (const w of wheels) w.rotation.z = -roll * 1.2;
          }
          wipers.forEach((w, i) => { const sgn = i ? 1 : -1; w.rotation.z = c.wiper ? sgn * (0.1 + Math.abs(Math.sin(view.time * 3.4)) * 1.35) : sgn * 1.45; });
        },
        /* cockpit lighting: panel flood level 0..1, dome light, day or night */
        setLighting(night, level, domeOn) {
          const key = [night, level, domeOn].join();
          if (key === lightKey) return; lightKey = key;
          const flood = (night ? 0.05 : 0.14) + level * (night ? 0.42 : 0.2) + (domeOn ? 0.35 : 0);
          for (const m of mats) {
            if (!m.metadata) { // screens: the picture itself is the light source
              m.emissiveColor = new BABYLON.Color3(0, 0, 0); if (m.emissiveTexture) m.emissiveTexture.level = night && level === 0 && !domeOn ? 0.75 : 1; continue; }
            const b = m.metadata.base, k = m.metadata.lamp ? 0.9 : flood, warm = night && !m.metadata.lamp ? 0.86 : 1;
            m.emissiveColor = m === dome && !domeOn ? new BABYLON.Color3(0.08, 0.08, 0.07) : new BABYLON.Color3(b.r * k, b.g * k * (0.5 + 0.5 * warm), b.b * k * warm);
          }
        },
        /* what was tapped: { act, mesh } for levers and switches, or null */
        pick(x, y) {
          const hit = scene.pick(x, y, m => m.isPickable && m.metadata && m.metadata.deck, false);
          if (!hit || !hit.hit || !hit.pickedMesh) return null;
          const md = hit.pickedMesh.metadata;
          if (md.act) return md.act;
          if (md.screen) {
            const uv = hit.getTextureCoordinates(); if (!uv) return null;
            return F.cockpit.regionAt(md.screen.regions, uv.x * md.screen.w, (1 - uv.y) * md.screen.h);
          }
          return null;
        },
        dispose() { meshes.forEach(m => m.dispose()); mats.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); root.dispose(); }
      };
    },
    regionAt(regions, x, y) { const r = regions.find(q => x >= q[0] && x <= q[0] + q[2] && y >= q[1] && y <= q[1] + q[3]); return r ? r[4] : null; }
  };
})();
