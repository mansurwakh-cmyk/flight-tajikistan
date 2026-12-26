/* aircraft3d.js — procedural aircraft models with moving gear, flaps, control surfaces, fans, doors, lights and cabin. */
(function () {
  'use strict';
  const F = window.FST;
  const V3 = (x, y, z) => new BABYLON.Vector3(x, y, z);
  const C = h => BABYLON.Color3.FromHexString(h);

  function mat(scene, name, color, opts) {
    const m = new BABYLON.StandardMaterial(name, scene); m.diffuseColor = C(color); m.specularColor = new BABYLON.Color3(0.25, 0.25, 0.27); m.specularPower = 48; m.backFaceCulling = false;
    Object.assign(m, opts || {}); return m;
  }
  /* mesh from flat triangles with normals facing away from `centre` (independent of winding) */
  function solid(scene, name, tris, material) {
    const c = [0, 0, 0]; let n = 0;
    for (const t of tris) for (const p of t) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; n++; }
    c[0] /= n; c[1] /= n; c[2] /= n;
    const pos = [], nor = [], ind = [];
    for (const [a, b, d] of tris) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (nx * ((a[0] + b[0] + d[0]) / 3 - c[0]) + ny * ((a[1] + b[1] + d[1]) / 3 - c[1]) + nz * ((a[2] + b[2] + d[2]) / 3 - c[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const p of [a, b, d]) { ind.push(pos.length / 3); pos.push(...p); nor.push(nx, ny, nz); }
    }
    const m = new BABYLON.Mesh(name, scene), vd = new BABYLON.VertexData();
    vd.positions = pos; vd.normals = nor; vd.indices = ind; vd.applyToMesh(m); m.material = material; return m;
  }
  /* tapered slab: root leading edge, root chord, tip leading edge, tip chord, thickness */
  function slab(scene, name, r, rc, t, tc, th, material, vertical) {
    const o = (p, dz, s) => vertical ? [p[0] + s, p[1], p[2] - dz] : [p[0], p[1] + s, p[2] - dz];
    const v = [];
    for (const [p, c, k] of [[r, rc, 1], [t, tc, 0.45]]) v.push(o(p, 0, 0), o(p, c * 0.3, th * k / 2), o(p, c, 0), o(p, c * 0.3, -th * k / 2));
    const tris = [], q = (a, b, c, d) => tris.push([v[a], v[b], v[c]], [v[a], v[c], v[d]]);
    for (let i = 0; i < 4; i++) q(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i);
    q(0, 1, 2, 3); q(4, 5, 6, 7);
    return solid(scene, name, tris, material);
  }
  /* hinged surface behind a trailing edge: pivot node at the hinge line */
  function surface(scene, parent, a, b, chord, material, th, vertical) {
    const pivot = new BABYLON.TransformNode('hinge', scene); pivot.parent = parent;
    const mid = V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); pivot.position.copyFrom(mid);
    const rel = p => [p[0] - mid.x, p[1] - mid.y, p[2] - mid.z];
    const m = slab(scene, 'surf', rel(a), chord, rel(b), chord * 0.8, th, material, vertical); m.parent = pivot;
    return pivot;
  }
  function cyl(scene, parent, name, d, h, material, x, y, z, rx, rz, tess, dTop) {
    const m = BABYLON.MeshBuilder.CreateCylinder(name, { height: h, diameterTop: dTop != null ? dTop : d, diameterBottom: d, tessellation: tess || 16 }, scene);
    m.material = material; m.parent = parent; m.position.set(x, y, z); m.rotation.x = rx || 0; m.rotation.z = rz || 0; return m;
  }
  function box(scene, parent, name, w, h, d, material, x, y, z) {
    const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene); m.material = material; m.parent = parent; m.position.set(x, y, z); return m;
  }

  function fuselageTexture(scene, spec, airline) {
    const W = 1024, H = 512, tex = new BABYLON.DynamicTexture('fus', { width: W, height: H }, scene, true), g = tex.getContext();
    const Y = v => (1 - v) * H;
    g.fillStyle = '#f3f4f6'; g.fillRect(0, 0, W, H);
    // belly (angle 0 = bottom)
    g.fillStyle = '#b9bfc7'; g.fillRect(0, Y(0.12), W, H - Y(0.12)); g.fillRect(0, 0, W, Y(0.88));
    for (const right of [true, false]) {
      g.save(); g.translate(W / 2, Y(right ? 0.25 : 0.75)); if (!right) g.rotate(Math.PI);
      const u = n => (right ? n - 0.5 : 0.5 - n) * W; // n = 0 tail .. 1 nose, as seen from this side
      g.fillStyle = airline.c1; g.beginPath(); g.moveTo(u(0), -10); g.lineTo(u(0.3), 14); g.lineTo(u(0.96), 16); g.lineTo(u(0.96), 24); g.lineTo(u(0), 40); g.fill();
      g.fillStyle = airline.c2; g.fillRect(Math.min(u(0.05), u(0.8)), 26, W * 0.75, 4);
      g.fillStyle = '#1d2a3a';
      for (const row of spec.doubleDeck ? [-26, 2] : [-8]) for (let n = 0.19; n < 0.82; n += spec.prop ? 0.09 : 0.0135) { g.beginPath(); g.ellipse(u(n), row, spec.prop ? 14 : 4, spec.prop ? 11 : 6, 0, 0, 7); g.fill(); }
      g.fillStyle = '#16202c'; g.beginPath(); g.moveTo(u(0.915), -34); g.lineTo(u(0.955), -22); g.lineTo(u(0.945), -6); g.lineTo(u(0.905), -12); g.fill();
      g.fillStyle = airline.c1; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText(airline.name.toUpperCase().slice(0, 22), u(0.62), spec.doubleDeck ? -42 : -24);
      g.restore();
    }
    tex.update(); tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; return tex;
  }
  function tailTexture(scene, airline) {
    const tex = new BABYLON.DynamicTexture('tail', { width: 256, height: 256 }, scene, true), g = tex.getContext();
    F.drawLogo(g, 256, airline); tex.update(); return tex;
  }

  function loft(scene, spec, material) {
    const L = spec.len, R = spec.dia / 2, pos = [], nor = [], uv = [], ind = [];
    const prof = [[0, 0.06, 0.55], [0.03, 0.2, 0.5], [0.1, 0.45, 0.38], [0.2, 0.78, 0.16], [0.3, 0.98, 0.02], [0.4, 1, 0], [0.8, 1, 0], [0.87, 0.95, -0.02], [0.92, 0.8, -0.07], [0.96, 0.57, -0.13], [0.99, 0.3, -0.19], [1, 0.03, -0.22]];
    const M = 28;
    prof.forEach(([u, rr, dy]) => {
      for (let i = 0; i <= M; i++) {
        const a = i / M * Math.PI * 2, x = Math.sin(a), y = -Math.cos(a);
        const hump = spec.doubleDeck && y > 0 ? 1 + 0.08 * y : 1;
        pos.push(x * R * rr, y * R * rr * hump + dy * R, (u - 0.5) * L); nor.push(x, y, u > 0.95 ? 0.6 : u < 0.15 ? -0.3 : 0); uv.push(u, i / M);
      }
    });
    for (let s = 0; s < prof.length - 1; s++) for (let i = 0; i < M; i++) { const a = s * (M + 1) + i, b = a + M + 1; ind.push(a, a + 1, b, a + 1, b + 1, b); }
    const m = new BABYLON.Mesh('fuselage', scene), vd = new BABYLON.VertexData();
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = ind; vd.applyToMesh(m); m.material = material; return m;
  }

  F.build3D = function (scene, spec, airline) {
    const root = new BABYLON.TransformNode('aircraft', scene);
    const body = new BABYLON.TransformNode('body', scene); body.parent = root;
    const L = spec.len, b = spec.span, R = spec.dia / 2, prop = !!spec.prop;
    const white = mat(scene, 'white', '#eef0f3'), grey = mat(scene, 'grey', '#aeb6c0'), dark = mat(scene, 'dark', '#22262d'), tyre = mat(scene, 'tyre', '#111216');
    const accent = mat(scene, 'accent', airline.c1), metal = mat(scene, 'metal', '#c9ced6', { specularPower: 96 });
    const fusM = mat(scene, 'fusM', '#ffffff', { diffuseTexture: fuselageTexture(scene, spec, airline) });
    const tailM = mat(scene, 'tailM', '#ffffff', { emissiveColor: new BABYLON.Color3(0.08, 0.08, 0.08), diffuseTexture: tailTexture(scene, airline) });
    const parts = { gear: [], flaps: [], ailerons: [], elevators: [], spoilers: [], fans: [], doors: [], cabinHide: [] };
    const fus = loft(scene, spec, fusM); fus.parent = body; parts.cabinHide.push(fus);

    /* wings */
    const wy = spec.highWing ? R * 0.95 : -R * 0.55, sweep = prop ? 0 : Math.tan(27 * Math.PI / 180), dih = prop ? 0.02 : 0.1;
    const rc = prop ? L * 0.13 : L * 0.19, tc = prop ? rc * 0.85 : rc * 0.27, half = b / 2, zr = prop ? L * 0.1 : L * 0.1;
    const le = s => [s * half, wy + half * dih, zr - half * sweep];
    for (const s of [-1, 1]) {
      const root_ = [s * R * 0.7, wy, zr], tip = le(s);
      const w = slab(scene, 'wing', root_, rc, tip, tc, rc * 0.1, grey); w.parent = body;
      const at = f => { const x = s * (R * 0.7 + (half - R * 0.7) * f), z = root_[2] + (tip[2] - root_[2]) * f - (rc + (tc - rc) * f) * 0.98; return [x, wy + (tip[1] - wy) * f, z]; };
      parts.flaps.push(surface(scene, body, at(0.04), at(0.55), rc * 0.22, metal, rc * 0.03));
      parts.ailerons.push({ s, n: surface(scene, body, at(0.62), at(0.93), tc * 0.55, white, rc * 0.02) });
      const sp1 = at(0.15), sp2 = at(0.5); sp1[2] += rc * 0.2; sp2[2] += rc * 0.14; sp1[1] += rc * 0.07; sp2[1] += rc * 0.06;
      parts.spoilers.push(surface(scene, body, sp1, sp2, rc * 0.1, metal, 0.04));
      if (spec.sharklet || spec.split || !prop && !spec.raked) { const h = b * 0.045; const wl = slab(scene, 'wl', [tip[0], tip[1], tip[2]], tc * 0.9, [tip[0] + s * h * 0.35, tip[1] + h, tip[2] - h * 0.8], tc * 0.3, 0.12, accent, true); wl.parent = body;
        if (spec.split) slab(scene, 'wl2', [tip[0], tip[1], tip[2] - tc * 0.2], tc * 0.6, [tip[0] + s * h * 0.3, tip[1] - h * 0.55, tip[2] - h * 0.7], tc * 0.2, 0.1, accent, true).parent = body; }
      if (spec.raked) slab(scene, 'rk', tip, tc, [tip[0] + s * b * 0.03, tip[1] + 0.4, tip[2] - tc * 1.4], tc * 0.15, 0.15, white).parent = body;
      /* engines */
      const list = spec.engines === 4 ? [0.3, 0.57] : [prop ? 0.3 : 0.31];
      for (const f of list) {
        const d = prop ? 0.8 : spec.dia * (spec.engines === 4 ? 0.42 : spec.len > 55 ? 0.55 : 0.5);
        const x = s * half * f, z = zr - half * f * sweep + d * (prop ? 0.4 : 0.35), y = wy + half * f * dih - (prop ? 0 : d * 0.75), len = d * (prop ? 2.4 : 1.8);
        cyl(scene, body, 'nacelle', d, len, prop ? white : accent, x, y, z, Math.PI / 2, 0, 20, prop ? d * 0.6 : d * 0.92);
        if (!prop) { cyl(scene, body, 'lip', d * 1.04, d * 0.1, metal, x, y, z + len / 2, Math.PI / 2); cyl(scene, body, 'intake', d * 0.86, 0.06, dark, x, y, z + len / 2 + d * 0.06, Math.PI / 2);
          cyl(scene, body, 'nozzle', d * 0.55, d * 0.6, dark, x, y, z - len / 2 - d * 0.2, Math.PI / 2, 0, 16, d * 0.7); box(scene, body, 'pylon', d * 0.12, d * 0.5, len * 0.6, grey, x, y + d * 0.55, z - len * 0.15); }
        const fan = new BABYLON.TransformNode('fan', scene); fan.parent = body; fan.position.set(x, y, z + len / 2 + (prop ? 0.25 : d * 0.1));
        const n = prop ? 3 : 14, bl = prop ? 2.4 : d * 0.82;
        for (let i = 0; i < (prop ? n : n / 2); i++) { const bld = box(scene, fan, 'blade', prop ? 0.14 : d * 0.07, bl, 0.03, prop ? dark : metal, 0, 0, 0); bld.rotation.z = i * Math.PI / (prop ? n : n / 2) * (prop ? 2 : 1); if (prop) { bld.scaling.y = 0.5; bld.position.set(-Math.sin(bld.rotation.z) * bl / 4, Math.cos(bld.rotation.z) * bl / 4, 0); } }
        cyl(scene, fan, 'spinner', d * 0.28, d * 0.3, white, 0, 0, 0.08, Math.PI / 2, 0, 12, 0.02);
        parts.fans.push(fan);
      }
    }
    /* tail */
    const hs = b * 0.19, tz = -L * 0.38, hc = L * 0.085, ty = R * 0.35, ts = prop ? 0 : 0.62;
    for (const s of [-1, 1]) {
      slab(scene, 'stab', [s * R * 0.3, ty, tz], hc, [s * hs, ty + hs * 0.1, tz - hs * ts], hc * 0.4, 0.3, grey).parent = body;
      parts.elevators.push(surface(scene, body, [s * R * 0.3, ty, tz - hc * 0.97], [s * hs, ty + hs * 0.1, tz - hs * ts - hc * 0.39], hc * 0.3, metal, 0.1));
    }
    const fh = prop ? L * 0.2 : L * 0.17, fc = L * 0.15, fz = -L * 0.3;
    slab(scene, 'fin', [0, R * 0.7, fz], fc, [0, R * 0.7 + fh, fz - fh * (prop ? 0.4 : 0.8)], fc * 0.38, 0.45, accent, true).parent = body;
    parts.rudder = surface(scene, body, [0, R * 0.75, fz - fc * 0.98], [0, R * 0.7 + fh, fz - fh * (prop ? 0.4 : 0.8) - fc * 0.37], fc * 0.22, accent, 0.18, true);
    for (const s of [-1, 1]) {
      const p = BABYLON.MeshBuilder.CreatePlane('logo', { size: fh * 0.55 }, scene); p.material = tailM; p.parent = body;
      p.position.set(s * 0.36, R * 0.7 + fh * 0.45, fz - fh * 0.36 - fc * 0.34); p.rotation.y = -s * Math.PI / 2;
    }
    /* doors */
    for (const u of prop ? [0.3] : [0.84, 0.22]) {
      const piv = new BABYLON.TransformNode('door', scene); piv.parent = body; piv.position.set(-R * 0.985, 0, (u - 0.5) * L + 0.5);
      box(scene, piv, 'doorp', 0.08, Math.min(1.9, spec.dia * 0.55), 0.95, grey, 0, 0.1, -0.5); parts.doors.push(piv); parts.cabinHide.push(piv.getChildMeshes()[0]);
    }
    /* landing gear: wheels touch at y = -gearH */
    const wd = prop ? 0.7 : Math.max(1.1, spec.dia * 0.3);
    function leg(x, z, top, wheels, axles) {
      const piv = new BABYLON.TransformNode('gear', scene); piv.parent = body; piv.position.set(x, top, z);
      const len = spec.gearH + top - wd / 2;
      cyl(scene, piv, 'strut', wd * 0.22, len, metal, 0, -len / 2, 0);
      for (let a = 0; a < axles; a++) for (let w = 0; w < wheels; w++) cyl(scene, piv, 'wheel', wd, wd * 0.32, tyre, (w - (wheels - 1) / 2) * wd * 0.55, -len, (a - (axles - 1) / 2) * wd * 1.1, 0, Math.PI / 2, 18);
      return piv;
    }
    const big = spec.len > 55;
    parts.gear.push({ n: leg(0, L * 0.34, -R * 0.7, 2, 1), axis: 'x', dir: -1 });
    for (const s of [-1, 1]) parts.gear.push({ n: leg(s * (prop ? R + 0.9 : R * 1.35), -L * 0.04, prop ? -R * 0.6 : -R * 0.65, prop ? 1 : 2, big ? 3 : 1), axis: 'z', dir: -s });
    /* lights */
    const glow = hex => mat(scene, 'l' + hex, hex, { emissiveColor: C(hex), disableLighting: true });
    const bulb = (x, y, z, m, d) => { const s = BABYLON.MeshBuilder.CreateSphere('bulb', { diameter: d || 0.45, segments: 6 }, scene); s.material = m; s.parent = body; s.position.set(x, y, z); return s; };
    const tipZ = le(1)[2] - tc * 0.4, tipY = le(1)[1];
    parts.nav = [bulb(-half, tipY, tipZ, glow('#ff2020')), bulb(half, tipY, tipZ, glow('#20ff60')), bulb(0, 0.2 * R, -L / 2 - 0.1, glow('#ffffff'))];
    parts.strobe = [bulb(-half, tipY, tipZ - 0.5, glow('#ffffff'), 0.7), bulb(half, tipY, tipZ - 0.5, glow('#ffffff'), 0.7)];
    parts.beacon = [bulb(0, R + 0.15, 0, glow('#ff3020'), 0.6), bulb(0, -R - 0.15, 0, glow('#ff3020'), 0.6)];
    parts.landing = [bulb(-R * 1.6, wy, zr - rc * 0.05, glow('#fff6d0'), 0.55), bulb(R * 1.6, wy, zr - rc * 0.05, glow('#fff6d0'), 0.55)];

    /* cabin interior (built on first use) */
    let cabin = null;
    function buildCabin() {
      cabin = new BABYLON.TransformNode('cabin', scene); cabin.parent = body;
      const wall = mat(scene, 'cabW', '#d9d6cf', { emissiveColor: new BABYLON.Color3(0.22, 0.22, 0.22) }), floor = mat(scene, 'cabF', '#3a3f52'), seatM = mat(scene, 'cabS', airline.c1, { emissiveColor: new BABYLON.Color3(0.06, 0.06, 0.06) });
      const zA = -L * 0.28, zB = L * 0.3, len = zB - zA, zm = (zA + zB) / 2, w = R * 0.93, fy = -R * 0.45;
      box(scene, cabin, 'floor', w * 2, 0.1, len, floor, 0, fy, zm);
      box(scene, cabin, 'ceil', w * 1.5, 0.08, len, wall, 0, R * 0.78, zm);
      for (const s of [-1, 1]) {
        box(scene, cabin, 'low', 0.08, 0.8 + 0, len, wall, s * w, fy + 0.4, zm);
        box(scene, cabin, 'high', 0.08, 0.7, len, wall, s * w, fy + 1.75, zm);
        for (let z = zA; z <= zB; z += 1.6) box(scene, cabin, 'pillar', 0.1, 0.65, 0.8, wall, s * w, fy + 1.1, z);
        box(scene, cabin, 'bin', w * 0.45, 0.35, len, wall, s * w * 0.72, R * 0.55, zm);
      }
      const cols = F.seatColumns(spec), rows = Math.ceil(spec.seats / cols.length);
      const seat = BABYLON.MeshBuilder.CreateBox('seat', { width: 0.45, height: 0.12, depth: 0.45 }, scene), back = BABYLON.MeshBuilder.CreateBox('back', { width: 0.45, height: 0.75, depth: 0.1 }, scene);
      const bufS = new Float32Array(spec.seats * 16), bufB = new Float32Array(spec.seats * 16);
      for (let i = 0; i < spec.seats; i++) {
        const p = F.seatPos(spec, i);
        BABYLON.Matrix.Translation(p.x, fy + 0.45, p.z).copyToArray(bufS, i * 16); BABYLON.Matrix.Translation(p.x, fy + 0.82, p.z - 0.25).copyToArray(bufB, i * 16);
      }
      for (const [m, buf] of [[seat, bufS], [back, bufB]]) { m.material = seatM; m.parent = cabin; m.thinInstanceSetBuffer('matrix', buf, 16, true); m.alwaysSelectAsActiveMesh = true; }
    }

    const api = { root, spec, parts,
      setCabin(on) { if (on && !cabin) buildCabin(); if (cabin) cabin.setEnabled(on); parts.cabinHide.forEach(m => m.setEnabled(!on)); },
      update(s, t, lights, doorsOpen, dt) {
        for (const g of parts.gear) { const k = (1 - s.gearPos) * Math.PI / 2 * g.dir; g.n.rotation[g.axis] = k; g.n.setEnabled(s.gearPos > 0.03); }
        const fl = s.flapPos * Math.PI / 180;
        for (const f of parts.flaps) { f.rotation.x = -fl; }
        const rollIn = s.p / (spec.pmax * Math.PI / 180 || 1) + s.stick.x * 0.4;
        for (const a of parts.ailerons) a.n.rotation.x = a.s * Math.max(-1, Math.min(1, rollIn)) * 0.35;
        const pitchIn = Math.max(-1, Math.min(1, s.q * 8 + s.stick.y * 0.5));
        for (const e of parts.elevators) e.rotation.x = pitchIn * 0.35;
        parts.rudder.rotation.y = -s.rudder * 0.4;
        for (const sp of parts.spoilers) sp.rotation.x = (s.spoilerPos != null ? s.spoilerPos : s.spoiler) * 0.8;
        for (const f of parts.fans) f.rotation.z += s.engine * 40 * dt;
        for (const d of parts.doors) d.rotation.y += ((doorsOpen ? 1.7 : 0) - d.rotation.y) * Math.min(1, dt * 2);
        const L = lights === true ? { nav: true, strobe: true, beacon: true, landing: true } : lights || {};
        parts.nav.forEach(m => m.setEnabled(!!L.nav)); parts.landing.forEach(m => m.setEnabled(!!L.landing && s.gearPos > 0.5));
        parts.strobe.forEach(m => m.setEnabled(!!L.strobe && (t % 1.2) < 0.08)); parts.beacon.forEach(m => m.setEnabled(!!L.beacon && (t % 1) < 0.15));
      },
      dispose() { root.getChildMeshes().forEach(m => m.dispose(false, false)); [fusM.diffuseTexture, tailM.diffuseTexture].forEach(x => x.dispose()); root.dispose(); }
    };
    return api;
  };
  F.seatColumns = spec => {
    const n = spec.prop ? 3 : spec.len > 55 ? (spec.dia > 6 ? 10 : 8) : 6, R = spec.dia / 2 * 0.82, aisles = n > 6 ? 2 : 1, a = 0.55;
    const step = (R * 2 - aisles * a) / n, xs = [];
    for (let i = 0; i < n; i++) { let x = -R + step * (i + 0.5); if (aisles === 1 && i >= Math.ceil(n / 2)) x += a; if (aisles === 2) { const side = Math.floor(n * 0.3); if (i >= side) x += a; if (i >= n - side) x += a; } xs.push(x); }
    return xs;
  };
  F.seatPos = (spec, i) => { const c = F.seatColumns(spec), rows = Math.ceil(spec.seats / c.length), len = spec.len * 0.54, row = Math.floor(i / c.length); return { x: c[i % c.length], z: spec.len * 0.28 - row * len / rows, row }; };

  F.drawLogo = function (g, size, airline) {
    g.save(); g.clearRect(0, 0, size, size);
    g.fillStyle = airline.c1; g.fillRect(0, 0, size, size);
    g.fillStyle = airline.c2; g.strokeStyle = airline.c2; g.lineWidth = size * 0.06;
    const c = size / 2, shape = airline.shape || 'ring';
    g.beginPath();
    if (shape === 'ring') { g.arc(c, c, size * 0.36, 0, 7); g.stroke(); }
    else if (shape === 'mountain') { g.moveTo(size * 0.08, size * 0.82); g.lineTo(size * 0.36, size * 0.3); g.lineTo(size * 0.5, size * 0.52); g.lineTo(size * 0.66, size * 0.22); g.lineTo(size * 0.92, size * 0.82); g.fill(); }
    else if (shape === 'sun') { for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.moveTo(c, c); g.lineTo(c + Math.cos(a - 0.1) * size * 0.45, c + Math.sin(a - 0.1) * size * 0.45); g.lineTo(c + Math.cos(a + 0.1) * size * 0.45, c + Math.sin(a + 0.1) * size * 0.45); } g.fill(); g.beginPath(); g.arc(c, c, size * 0.24, 0, 7); g.fill(); }
    else { g.moveTo(size * 0.05, size * 0.75); g.quadraticCurveTo(c, size * 0.1, size * 0.95, size * 0.22); g.quadraticCurveTo(c, size * 0.45, size * 0.35, size * 0.9); g.fill(); }
    g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = size * 0.02; g.font = `bold ${size * 0.3}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeText(airline.code, c, c); g.fillText(airline.code, c, c); g.restore();
  };
})();
