/* aircraft3d.js — procedural aircraft: a distinct shape per type, painted livery and tail art,
   moving gear, flaps, control surfaces, fans, propellers, doors, lights and a walk-through cabin. */
(function () {
  'use strict';
  const F = window.FST;
  const V3 = (x, y, z) => new BABYLON.Vector3(x, y, z);
  const C = h => BABYLON.Color3.FromHexString(h);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function mat(scene, name, color, opts) {
    const m = new BABYLON.StandardMaterial(name, scene); m.diffuseColor = C(color); m.specularColor = new BABYLON.Color3(0.28, 0.28, 0.3); m.specularPower = 56; m.backFaceCulling = false;
    Object.assign(m, opts || {}); return m;
  }
  /* mesh from flat triangles with normals facing away from the common centre (independent of winding) */
  function solid(scene, name, tris, material, uvOf) {
    const c = [0, 0, 0]; let n = 0;
    for (const t of tris) for (const p of t) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; n++; }
    c[0] /= n; c[1] /= n; c[2] /= n;
    const pos = [], nor = [], ind = [], uv = [];
    for (const [a, b, d] of tris) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (nx * ((a[0] + b[0] + d[0]) / 3 - c[0]) + ny * ((a[1] + b[1] + d[1]) / 3 - c[1]) + nz * ((a[2] + b[2] + d[2]) / 3 - c[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const p of [a, b, d]) { ind.push(pos.length / 3); pos.push(...p); nor.push(nx, ny, nz); uv.push(...(uvOf ? uvOf(p) : [0, 0])); }
    }
    const m = new BABYLON.Mesh(name, scene), vd = new BABYLON.VertexData();
    vd.positions = pos; vd.normals = nor; vd.indices = ind; vd.uvs = uv; vd.applyToMesh(m); m.material = material; return m;
  }
  /* tapered slab: root leading edge, root chord, tip leading edge, tip chord, thickness */
  function slab(scene, name, r, rc, t, tc, th, material, vertical, uvOf) {
    const o = (p, dz, s) => vertical ? [p[0] + s, p[1], p[2] - dz] : [p[0], p[1] + s, p[2] - dz];
    const v = [];
    for (const [p, c, k] of [[r, rc, 1], [t, tc, 0.45]]) v.push(o(p, 0, 0), o(p, c * 0.3, th * k / 2), o(p, c, 0), o(p, c * 0.3, -th * k / 2));
    const tris = [], q = (a, b, c, d) => tris.push([v[a], v[b], v[c]], [v[a], v[c], v[d]]);
    for (let i = 0; i < 4; i++) q(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i);
    q(0, 1, 2, 3); q(4, 5, 6, 7);
    return solid(scene, name, tris, material, uvOf);
  }
  /* hinged surface behind a trailing edge: pivot node at the hinge line */
  function surface(scene, parent, a, b, chord, material, th, vertical, uvOf) {
    const pivot = new BABYLON.TransformNode('hinge', scene); pivot.parent = parent;
    const mid = V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); pivot.position.copyFrom(mid);
    const rel = p => [p[0] - mid.x, p[1] - mid.y, p[2] - mid.z];
    const m = slab(scene, 'surf', rel(a), chord, rel(b), chord * 0.8, th, material, vertical, uvOf ? p => uvOf([p[0] + mid.x, p[1] + mid.y, p[2] + mid.z]) : undefined); m.parent = pivot;
    return pivot;
  }
  function cyl(scene, parent, name, d, h, material, x, y, z, rx, rz, tess, dTop) {
    const m = BABYLON.MeshBuilder.CreateCylinder(name, { height: h, diameterTop: dTop != null ? dTop : d, diameterBottom: d, tessellation: tess || 16 }, scene);
    m.material = material; m.parent = parent; m.position.set(x, y, z); m.rotation.x = rx || 0; m.rotation.z = rz || 0; return m;
  }
  function box(scene, parent, name, w, h, d, material, x, y, z) {
    const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene); m.material = material; m.parent = parent; m.position.set(x, y, z); return m;
  }

  /* fuselage side profiles: [u (0 tail .. 1 nose), radius factor, centre offset in radii] */
  const TAIL = [[0, 0.06, 0.55], [0.03, 0.2, 0.5], [0.1, 0.45, 0.38], [0.2, 0.78, 0.16], [0.3, 0.98, 0.02], [0.38, 1, 0]];
  const NOSES = {
    boeing: [[0.83, 1, 0], [0.885, 0.95, -0.02], [0.93, 0.8, -0.08], [0.965, 0.57, -0.15], [0.99, 0.3, -0.22], [1, 0.04, -0.25]],
    airbus: [[0.84, 1, 0], [0.9, 0.97, 0], [0.94, 0.86, -0.03], [0.97, 0.68, -0.06], [0.99, 0.45, -0.1], [1, 0.08, -0.12]],
    a350: [[0.85, 1, 0], [0.91, 0.9, -0.03], [0.95, 0.72, -0.09], [0.98, 0.48, -0.14], [1, 0.07, -0.19]],
    b787: [[0.83, 1, 0], [0.89, 0.93, -0.03], [0.935, 0.77, -0.08], [0.97, 0.53, -0.14], [0.992, 0.28, -0.18], [1, 0.04, -0.2]],
    ejet: [[0.85, 1, 0], [0.9, 0.93, -0.02], [0.94, 0.76, -0.09], [0.975, 0.5, -0.16], [1, 0.07, -0.22]],
    atr: [[0.86, 1, 0], [0.92, 0.88, -0.03], [0.96, 0.68, -0.08], [0.988, 0.42, -0.12], [1, 0.1, -0.14]],
    q400: [[0.82, 1, 0], [0.89, 0.83, -0.07], [0.95, 0.55, -0.15], [0.985, 0.3, -0.2], [1, 0.04, -0.23]],
    otter: [[0.75, 1, 0], [0.86, 0.86, -0.06], [0.93, 0.6, -0.2], [0.98, 0.45, -0.25], [1, 0.22, -0.28]]
  };
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function loft(scene, spec, material) {
    const L = spec.len, R = spec.dia / 2, pos = [], uv = [], ind = [];
    const prof = TAIL.concat([[0.6, 1, 0], [0.66, 1, 0], [0.74, 1, 0], [0.8, 1, 0]]).concat(NOSES[spec.nose] || NOSES.boeing).sort((a, b) => a[0] - b[0]);
    const M = 32, box_ = spec.nose === 'otter';
    for (const [u, rr, dy] of prof) {
      for (let i = 0; i <= M; i++) {
        const a = i / M * Math.PI * 2; let x = Math.sin(a), y = -Math.cos(a);
        if (box_) { x = Math.sign(x) * Math.abs(x) ** 0.45; y = Math.sign(y) * Math.abs(y) ** 0.45; }
        let k = 1;
        if (spec.doubleDeck && y > 0) k = 1 + 0.2 * y;
        if (spec.hump && y > 0.2) k = 1 + 0.42 * (y - 0.2) * smooth(0.56, 0.68, u) * (1 - smooth(0.84, 0.95, u));
        pos.push(x * R * rr, y * R * rr * k + dy * R, (u - 0.5) * L); uv.push(u, i / M);
      }
    }
    for (let s = 0; s < prof.length - 1; s++) for (let i = 0; i < M; i++) { const a = s * (M + 1) + i, b = a + M + 1; ind.push(a, a + 1, b, a + 1, b + 1, b); }
    const nor = []; BABYLON.VertexData.ComputeNormals(pos, ind, nor);
    /* make sure normals point outward whatever the winding convention */
    const mid = Math.floor(prof.length / 2) * (M + 1) + M / 2; if (nor[mid * 3 + 1] < 0) for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
    const m = new BABYLON.Mesh('fuselage', scene), vd = new BABYLON.VertexData();
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = ind; vd.applyToMesh(m); m.material = material; return m;
  }

  function fuselageTexture(scene, spec, lv) {
    const W = 1024, H = 512, tex = new BABYLON.DynamicTexture('fus', { width: W, height: H }, scene, true), g = tex.getContext();
    const Y = v => (1 - v) * H;
    g.fillStyle = '#f3f4f6'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c3c9d1'; g.fillRect(0, Y(0.1), W, H - Y(0.1)); g.fillRect(0, 0, W, Y(0.9)); // belly (v = 0 is the bottom)
    const small = spec.prop || spec.abreast <= 4;
    for (const right of [true, false]) {
      g.save(); g.translate(W / 2, Y(right ? 0.25 : 0.75)); if (!right) g.rotate(Math.PI);
      const u = n => (right ? n - 0.5 : 0.5 - n) * W; // n = 0 tail .. 1 nose; rows run -128 (top) .. 128 (bottom)
      const poly = (pts, color) => { g.fillStyle = color; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(u(p[0]), p[1]) : g.moveTo(u(p[0]), p[1])); g.closePath(); g.fill(); };
      const style = lv.style || 'stripe';
      if (style === 'somon') { // green ribbons rising from the belly to the tail
        const ribbon = (color, a, b, c, d, e, f) => { g.fillStyle = color; g.beginPath(); g.moveTo(u(a), 130); g.quadraticCurveTo(u(b), 84, u(c), -130); g.lineTo(u(d), -130); g.quadraticCurveTo(u(e), 70, u(f), 130); g.closePath(); g.fill(); };
        ribbon('#0d8a47', 0.46, 0.22, 0.17, 0.075, 0.14, 0.33);
        ribbon('#6cbf4b', 0.53, 0.29, 0.215, 0.185, 0.245, 0.485);
        ribbon('#c8202c', 0.315, 0.125, 0.062, 0.048, 0.105, 0.29);
      }
      else if (style === 'belly') { poly([[0, 24], [1, 26], [1, 130], [0, 130]], lv.c1); poly([[0, 17], [1, 19], [1, 25], [0, 23]], lv.c2); }
      else if (style === 'wave') { poly([[0, -130], [0.16, -130], [0.3, 0], [0.44, 46], [0.72, 62], [0.99, 60], [0.99, 130], [0, 130]], lv.c1); poly([[0.16, -130], [0.2, -130], [0.34, -4], [0.47, 38], [0.74, 54], [0.99, 52], [0.99, 60], [0.72, 62], [0.44, 46], [0.3, 0]], lv.c2); }
      else if (style === 'sweep') { poly([[0, -130], [0.26, -130], [0.46, 130], [0, 130]], lv.c1); poly([[0.28, -130], [0.31, -130], [0.51, 130], [0.48, 130]], lv.c2); poly([[0.33, -130], [0.345, -130], [0.545, 130], [0.53, 130]], lv.c1); }
      else { poly([[0, -12], [0.3, 14], [0.96, 16], [0.96, 26], [0.3, 30], [0, 44]], lv.c1); poly([[0.06, 34], [0.3, 33], [0.82, 30], [0.82, 34], [0.3, 38], [0.06, 40]], lv.c2); }
      /* passenger windows */
      const rows = spec.doubleDeck ? [-48, -2] : [-8];
      const step = spec.prop ? (spec.abreast <= 3 ? 0.075 : 0.026) : small ? 0.019 : 0.0135, wx = spec.prop ? 6 : 4, wy = spec.prop ? 8 : 6;
      const window_ = (n, row) => { g.fillStyle = '#8c97a6'; g.beginPath(); g.ellipse(u(n), row, wx + 1.2, wy + 1.2, 0, 0, 7); g.fill(); g.fillStyle = '#152234'; g.beginPath(); g.ellipse(u(n), row, wx, wy, 0, 0, 7); g.fill(); };
      if (!spec.freighter) for (const row of rows) for (let n = spec.prop ? 0.3 : 0.2; n < (spec.prop ? 0.8 : 0.83); n += step) window_(n, row);
      if (spec.hump && !spec.freighter) for (let n = 0.66; n < 0.83; n += 0.016) window_(n, -62);
      /* doors */
      g.strokeStyle = '#5d6673'; g.lineWidth = 1.6;
      for (const n of spec.prop ? [0.24, 0.82] : [0.175, 0.855]) for (const row of spec.doubleDeck ? [-48, -2] : [-6]) g.strokeRect(u(n) - 8, row - 16, 16, 38);
      /* windscreen */
      const glass = '#111b28';
      if (spec.nose === 'a350') { poly([[0.905, -62], [0.955, -54], [0.968, -16], [0.925, -10], [0.9, -30]], '#0b0e12'); poly([[0.915, -50], [0.95, -44], [0.958, -20], [0.925, -18]], glass); }
      else if (spec.nose === 'b787') poly([[0.9, -52], [0.945, -44], [0.962, -14], [0.93, -8], [0.905, -20]], glass);
      else if (spec.prop) poly([[0.885, -56], [0.94, -44], [0.955, -10], [0.9, -14]], glass);
      else poly([[0.91, -44], [0.945, -38], [0.962, -12], [0.93, -8], [0.915, -18]], glass);
      /* titles and registration */
      if (style === 'somon') {
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.fillStyle = '#c8961e'; g.font = 'italic bold 56px sans-serif'; g.fillText('SOMON AIR', u(0.64), -22, W * 0.32);
        g.fillStyle = '#17233a'; g.font = 'italic bold 30px sans-serif'; g.fillText('Tajikistan', u(0.64), 36, W * 0.2);
        g.font = 'bold 18px sans-serif'; g.fillText(lv.reg || '', u(0.34), -22);
        g.restore(); continue;
      }
      g.fillStyle = style === 'belly' || style === 'stripe' ? lv.c1 : '#17233a';
      g.font = `bold ${small ? 40 : 36}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(String(lv.name).toUpperCase().slice(0, 22), u(spec.hump ? 0.45 : 0.62), spec.doubleDeck ? -72 : -24, W * 0.36);
      g.fillStyle = style === 'sweep' || style === 'wave' ? '#ffffff' : '#17233a'; g.font = 'bold 18px sans-serif';
      g.fillText(lv.reg || '', u(0.2), 14);
      g.restore();
    }
    /* front windows seen from above the nose */
    g.fillStyle = '#111b28'; for (const s of [-1, 1]) g.fillRect(W * 0.928, H / 2 + (s < 0 ? -26 : 3), W * 0.022, 23);
    tex.update(); tex.anisotropicFilteringLevel = 8; return tex;
  }
  /* painted fin: the texture is mapped flat over the side view (u along z, v up) */
  function tailTexture(scene, lv, centre) {
    const S = 256, tex = new BABYLON.DynamicTexture('tail', { width: S, height: S }, scene, true), g = tex.getContext();
    const style = lv.tail || 'emblem', cx = centre[0] * S, cy = (1 - centre[1]) * S;
    g.fillStyle = lv.c1; g.fillRect(0, 0, S, S);
    if (style === 'somon') { // the national flag flying on the fin: red, white with crown and seven stars, green
      const wave = (color, y0, y1) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, y0); g.bezierCurveTo(S * 0.3, y0 - S * 0.09, S * 0.65, y1 + S * 0.09, S, y1); g.lineTo(S, S); g.lineTo(0, S); g.fill(); };
      g.fillStyle = '#c8202c'; g.fillRect(0, 0, S, S);
      wave('#f6f7f8', cy - S * 0.15, cy - S * 0.23); wave('#0d8a47', cy + S * 0.2, cy + S * 0.12);
      const gold = '#c8961e', k = S * 0.11, x = cx, y = cy + S * 0.035;
      g.fillStyle = gold;
      g.beginPath(); g.moveTo(x - k, y + k * 0.75); g.lineTo(x - k, y - k * 0.45); g.lineTo(x - k * 0.45, y + k * 0.05); g.lineTo(x, y - k * 0.75); g.lineTo(x + k * 0.45, y + k * 0.05); g.lineTo(x + k, y - k * 0.45); g.lineTo(x + k, y + k * 0.75); g.closePath(); g.fill();
      for (let i = 0; i < 7; i++) { const a = Math.PI * (1.12 + i * 0.76 / 6), sx = x + Math.cos(a) * k * 1.6, sy = y + Math.sin(a) * k * 1.4;
        g.beginPath(); for (let j = 0; j < 10; j++) { const t = j * Math.PI / 5 - Math.PI / 2, r = S * (j % 2 ? 0.008 : 0.02); j ? g.lineTo(sx + Math.cos(t) * r, sy + Math.sin(t) * r) : g.moveTo(sx + Math.cos(t) * r, sy + Math.sin(t) * r); } g.fill(); }
    }
    else if (style === 'bands') { g.fillStyle = lv.c2; g.beginPath(); g.moveTo(0, S * 0.95); g.lineTo(S, S * 0.25); g.lineTo(S, S * 0.52); g.lineTo(0, S * 1.2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, S * 0.72); g.lineTo(S, S * 0.02); g.lineTo(S, S * 0.16); g.lineTo(0, S * 0.86); g.fill(); }
    else if (style === 'fade') { const gr = g.createLinearGradient(0, S, S, 0); gr.addColorStop(0, lv.c1); gr.addColorStop(1, lv.c2); g.fillStyle = gr; g.fillRect(0, 0, S, S); F.drawEmblem(g, cx, cy, S * 0.17, lv.shape, '#ffffff'); }
    else if (style === 'peaks') { [[lv.c2, 0.52], ['#ffffff', 0.68], [lv.c1, 0.8]].forEach(([col, base], i) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, S); g.lineTo(0, S * base); const p = [0.18, -0.16, 0.06, -0.22, 0.1, -0.08]; for (let k = 0; k < p.length; k++) g.lineTo(S * (k + 1) / p.length, S * (base + p[(k + i) % p.length] * 0.6)); g.lineTo(S, S); g.fill(); }); F.drawEmblem(g, cx, cy - S * 0.08, S * 0.12, 'sun', lv.c2); }
    else { g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(cx, cy, S * 0.26, 0, 7); g.fill(); F.drawEmblem(g, cx, cy, S * 0.2, lv.shape, lv.c2); }
    tex.update(); return tex;
  }

  F.build3D = function (scene, spec, livery, opts) {
    const low = !!(opts && opts.low);
    const lv = Object.assign({ c1: '#0f7a5a', c2: '#e8b93c', name: 'Mansur Air', code: 'MA', shape: 'mountain', style: 'stripe', tail: 'emblem', reg: '' }, livery);
    const root = new BABYLON.TransformNode('aircraft', scene);
    const body = new BABYLON.TransformNode('body', scene); body.parent = root;
    const L = spec.len, b = spec.span, R = spec.dia / 2, prop = !!spec.prop, otter = spec.nose === 'otter';
    const mats = [], textures = [];
    const M = (name, color, o) => { const m = mat(scene, name, color, o); mats.push(m); return m; };
    const white = M('white', '#eef0f3'), grey = M('grey', '#b4bcc6'), dark = M('dark', '#22262d'), tyre = M('tyre', '#111216');
    const accent = M('accent', lv.c1), metal = M('metal', '#c9ced6', { specularPower: 120 });
    const somon = lv.style === 'somon', tipM = somon ? M('tip', '#c8202c') : accent;
    /* the company name on the engine cowlings */
    let cowlM = null;
    if (somon && !low && !prop) {
      const tex = new BABYLON.DynamicTexture('cowl', { width: 256, height: 48 }, scene, true), g = tex.getContext();
      g.clearRect(0, 0, 256, 48); g.fillStyle = '#c8961e'; g.font = 'italic bold 36px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SOMON AIR', 128, 25, 250);
      tex.update(); tex.hasAlpha = true; textures.push(tex);
      cowlM = M('cowlM', '#ffffff', { diffuseTexture: tex, emissiveColor: new BABYLON.Color3(0.12, 0.12, 0.12) }); cowlM.useAlphaFromDiffuseTexture = true;
    }
    const fusTex = fuselageTexture(scene, spec, lv); textures.push(fusTex);
    const fusM = M('fusM', '#ffffff', { diffuseTexture: fusTex, emissiveColor: new BABYLON.Color3(0.05, 0.05, 0.055) });
    const parts = { gear: [], flaps: [], ailerons: [], elevators: [], spoilers: [], fans: [], discs: [], doors: [], cabinHide: [] };
    const fus = loft(scene, spec, fusM); fus.parent = body; parts.cabinHide.push(fus);

    /* ---------- wings ---------- */
    const wy = spec.highWing ? R * 0.95 : -R * 0.55;
    const sweepDeg = prop ? (spec.nose === 'otter' ? 0 : 3) : spec.hump ? 35 : spec.nose === 'ejet' ? 25 : spec.abreast >= 8 ? 31 : 27;
    const sweep = Math.tan(sweepDeg * Math.PI / 180), dih = spec.highWing ? 0.015 : spec.nose === 'a350' || spec.nose === 'b787' ? 0.13 : 0.1;
    const rc = otter ? L * 0.13 : prop ? L * 0.095 : L * (spec.engines === 4 ? 0.22 : 0.19), tc = otter ? rc * 0.85 : prop ? rc * 0.55 : rc * 0.27, half = b / 2, zr = prop ? L * 0.08 : L * 0.1;
    const le = s => [s * half, wy + half * dih, zr - half * sweep];
    const span = spec.winglet === 'raked' ? 0.93 : 1; // raked tips add the last part of the span
    for (const s of [-1, 1]) {
      const root_ = [s * R * 0.7, wy, zr], full = le(s), tip = [full[0] * span, wy + (full[1] - wy) * span, root_[2] + (full[2] - root_[2]) * span];
      const w = slab(scene, 'wing', root_, rc, tip, tc, rc * 0.11, grey); w.parent = body;
      const at = f => { const x = s * (R * 0.7 + (Math.abs(tip[0]) - R * 0.7) * f), z = root_[2] + (tip[2] - root_[2]) * f - (rc + (tc - rc) * f) * 0.98; return [x, wy + (tip[1] - wy) * f, z]; };
      parts.flaps.push(surface(scene, body, at(0.04), at(0.58), rc * 0.21, metal, rc * 0.03));
      parts.ailerons.push({ s, n: surface(scene, body, at(0.63), at(0.93), tc * 0.55, white, rc * 0.02) });
      if (!low) { const sp1 = at(0.15), sp2 = at(0.52); sp1[2] += rc * 0.2; sp2[2] += rc * 0.14; sp1[1] += rc * 0.07; sp2[1] += rc * 0.06; parts.spoilers.push(surface(scene, body, sp1, sp2, rc * 0.1, metal, 0.04));
        if (!prop) for (const f of spec.engines === 4 ? [0.2, 0.44, 0.7] : [0.42, 0.68]) { const p = at(f); box(scene, body, 'fairing', rc * 0.06, rc * 0.07, rc * 0.4, white, p[0], p[1] - rc * 0.07, p[2] + rc * 0.1); } }
      /* wing tips */
      const h = b * 0.045, seg = (a, ac, c, cc, th) => { slab(scene, 'wl', a, ac, c, cc, th || 0.14, tipM, true).parent = body; };
      const P = (dx, dy, dz) => [tip[0] + s * dx, tip[1] + dy, tip[2] + dz];
      if (spec.winglet === 'blended') { seg(P(0, 0, 0), tc * 0.95, P(h * 0.22, h * 0.4, -h * 0.35), tc * 0.7); seg(P(h * 0.22, h * 0.4, -h * 0.35), tc * 0.7, P(h * 0.42, h * 1.35, -h * 1.15), tc * 0.3); }
      else if (spec.winglet === 'split') { seg(P(0, 0, 0), tc * 0.8, P(h * 0.45, h * 1.4, -h * 1.25), tc * 0.22); seg(P(0, 0, -tc * 0.2), tc * 0.6, P(h * 0.32, -h * 0.7, -h * 0.9), tc * 0.18); }
      else if (spec.winglet === 'sharklet') { seg(P(0, 0, 0), tc * 0.95, P(h * 0.25, h * 0.45, -h * 0.4), tc * 0.75); seg(P(h * 0.25, h * 0.45, -h * 0.4), tc * 0.75, P(h * 0.3, h * 1.45, -h * 1.0), tc * 0.35); }
      else if (spec.winglet === 'fence') { seg(P(0, 0, 0), tc * 0.95, P(h * 0.05, h * 0.55, -tc * 0.65), tc * 0.3); seg(P(0, 0, -0.05), tc * 0.95, P(h * 0.05, -h * 0.45, -tc * 0.65), tc * 0.25); }
      else if (spec.winglet === 'canted') seg(P(0, 0, 0), tc * 0.85, P(h * 0.55, h * 0.85, -h * 0.85), tc * 0.28, 0.2);
      else if (spec.winglet === 'curved') { const m1 = P(b * 0.018, h * 0.15, -tc * 0.55), m2 = P(b * 0.034, h * 0.55, -tc * 1.2); slab(scene, 'c1', tip, tc, m1, tc * 0.8, 0.2, white).parent = body; seg(m1, tc * 0.8, m2, tc * 0.55, 0.16); seg(m2, tc * 0.55, P(b * 0.042, h * 1.25, -tc * 2.0), tc * 0.16); }
      else if (spec.winglet === 'raked') slab(scene, 'rk', tip, tc, [full[0], full[1] + 0.3, full[2] - tc * 1.1], tc * 0.15, 0.16, white).parent = body;
      /* ---------- engines ---------- */
      const list = spec.engines === 4 ? [0.3, 0.57] : [otter ? 0.3 : prop ? 0.29 : 0.31];
      for (const f of list) {
        const d = otter ? 0.8 : prop ? 1.05 : spec.dia * spec.eng;
        const x = s * half * f, y = wy + half * f * dih - (prop ? (otter ? 0 : d * 0.1) : d * 0.75), z = zr - half * f * sweep + d * (prop ? 0.4 : 0.35), len = d * (otter ? 2.4 : prop ? 3.4 : spec.eng > 0.55 ? 1.6 : 1.85);
        const nm = lv.style === 'belly' || lv.style === 'stripe' ? accent : white;
        if (cowlM) { const p = BABYLON.MeshBuilder.CreatePlane('cowl', { width: len * 0.74, height: len * 0.74 * 48 / 256 }, scene); p.material = cowlM; p.parent = body; p.position.set(x + s * d * 0.512, y, z + len * 0.04); p.rotation.y = -s * Math.PI / 2; }
        if (prop) {
          cyl(scene, body, 'nacelle', d * 0.7, len, white, x, y, z - (otter ? 0 : len * 0.12), Math.PI / 2, 0, 20, d);
          const fan = new BABYLON.TransformNode('fan', scene); fan.parent = body; fan.position.set(x, y, z + len * (otter ? 0.5 : 0.38) + 0.2);
          const n = spec.blades || 4, bl = (otter ? 2.4 : 3.9) / 2;
          for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, bd = box(scene, fan, 'blade', otter ? 0.14 : 0.24, bl, 0.035, dark, -Math.sin(a) * bl / 2, Math.cos(a) * bl / 2, 0); bd.rotation.z = a; }
          cyl(scene, fan, 'spinner', d * 0.42, d * 0.55, metal, 0, 0, 0.16, Math.PI / 2, 0, 14, 0.03);
          parts.fans.push(fan);
          if (!low) { const disc = BABYLON.MeshBuilder.CreateDisc('disc', { radius: bl, tessellation: 28 }, scene); disc.parent = body; disc.position.copyFrom(fan.position); disc.material = M('discM', '#9aa4b2', { alpha: 0.18, disableLighting: true, emissiveColor: C('#8993a3') }); parts.discs.push(disc); }
        } else {
          const n1 = cyl(scene, body, 'nacelle', d * 0.82, len, nm, x, y, z, Math.PI / 2, 0, 24, d);
          if (spec.id[0] === 'b' && spec.abreast === 6) n1.scaling.z = 0.92; // flattened 737 intake
          cyl(scene, body, 'lip', d * 1.03, d * 0.11, metal, x, y, z + len / 2, Math.PI / 2, 0, 24);
          cyl(scene, body, 'intake', d * 0.87, 0.07, dark, x, y, z + len / 2 + d * 0.06, Math.PI / 2, 0, 24);
          cyl(scene, body, 'nozzle', d * 0.52, d * 0.55, metal, x, y, z - len / 2 - d * 0.2, Math.PI / 2, 0, 18, d * 0.7);
          cyl(scene, body, 'core', 0.05, d * 0.55, dark, x, y, z - len / 2 - d * 0.62, Math.PI / 2, 0, 12, d * 0.36);
          if (spec.chevron && !low) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r = d * 0.41, q = k => [x + Math.cos(k) * r, y + Math.sin(k) * r, z - len / 2];
            solid(scene, 'chev', [[q(a - 0.24), q(a + 0.24), [x + Math.cos(a) * r, y + Math.sin(a) * r, z - len / 2 - d * 0.16]]], nm).parent = body; }
          box(scene, body, 'pylon', d * 0.11, d * 0.5, len * 0.75, grey, x, y + d * 0.55, z - len * 0.2);
          const fan = new BABYLON.TransformNode('fan', scene); fan.parent = body; fan.position.set(x, y, z + len / 2 + d * 0.1);
          const n = low ? 4 : 9;
          for (let i = 0; i < n; i++) { const bd = box(scene, fan, 'blade', d * 0.05, d * 0.83, 0.025, metal, 0, 0, 0); bd.rotation.z = i * Math.PI / n; }
          cyl(scene, fan, 'spinner', d * 0.28, d * 0.3, white, 0, 0, 0.1, Math.PI / 2, 0, 12, 0.02);
          parts.fans.push(fan);
        }
      }
      if (otter) { const sx = s * half * 0.45; const st = box(scene, body, 'strut', 0.09, wy + R * 0.7, 0.3, metal, s * (R * 0.8 + half * 0.14), (wy - R * 0.6) / 2, zr - rc * 0.4); st.rotation.z = -s * Math.atan2(Math.abs(sx - s * R), wy + R); }
    }

    /* ---------- tail ---------- */
    const hs = b * (spec.ttail ? 0.14 : 0.19), hc = L * (spec.ttail ? 0.07 : 0.085), ts = prop ? (spec.ttail ? 0.25 : 0) : 0.66;
    const fh = otter ? L * 0.2 : spec.ttail ? L * 0.19 : prop ? L * 0.2 : L * (spec.len > 55 ? 0.165 : 0.18), fc = L * (spec.ttail ? 0.13 : 0.155), fz = -L * 0.3, fsw = spec.ttail ? 0.5 : prop ? 0.4 : 0.82;
    const finBase = R * (spec.doubleDeck ? 1.0 : 0.7), finTop = finBase + fh, tipZ0 = fz - fh * fsw, tipChord = fc * (spec.ttail ? 0.6 : 0.36);
    const zMin = Math.min(tipZ0 - tipChord, fz - fc), uvFin = p => [(fz - p[2]) / (fz - zMin), clamp((p[1] - finBase) / fh, 0, 1)];
    const centre = [(fz - (fz + tipZ0) / 2 + (fc + tipChord) * 0.24) / (fz - zMin), 0.5];
    const tailTex = tailTexture(scene, lv, centre); textures.push(tailTex);
    const tailM = M('tailM', '#ffffff', { emissiveColor: new BABYLON.Color3(0.07, 0.07, 0.07), diffuseTexture: tailTex });
    slab(scene, 'fin', [0, finBase, fz], fc, [0, finTop, tipZ0], tipChord, spec.len > 55 ? 0.75 : 0.42, tailM, true, uvFin).parent = body;
    parts.rudder = surface(scene, body, [0, finBase + 0.1, fz - fc * 0.98], [0, finTop - 0.1, tipZ0 - tipChord * 0.98], fc * 0.2, somon ? tailM : accent, 0.18, true, somon ? uvFin : null);
    if (spec.ttail) { const tz = tipZ0 + tipChord * 0.15;
      for (const s of [-1, 1]) { slab(scene, 'stab', [0, finTop, tz], tipChord * 1.0, [s * hs, finTop, tz - hs * ts], tipChord * 0.55, 0.25, grey).parent = body;
        parts.elevators.push(surface(scene, body, [s * 0.15, finTop, tz - tipChord * 0.97], [s * hs, finTop, tz - hs * ts - tipChord * 0.54], tipChord * 0.3, metal, 0.08)); }
    } else { const tz = -L * 0.38, ty = R * 0.35;
      for (const s of [-1, 1]) { slab(scene, 'stab', [s * R * 0.3, ty, tz], hc, [s * hs, ty + hs * 0.12, tz - hs * ts], hc * 0.4, 0.3, grey).parent = body;
        parts.elevators.push(surface(scene, body, [s * R * 0.3, ty, tz - hc * 0.97], [s * hs, ty + hs * 0.12, tz - hs * ts - hc * 0.39], hc * 0.3, metal, 0.1)); }
    }
    /* doors */
    for (const u of prop ? [0.24] : [0.855, 0.175]) {
      const piv = new BABYLON.TransformNode('door', scene); piv.parent = body; piv.position.set(-R * 0.985, 0, (u - 0.5) * L + 0.5);
      const d = box(scene, piv, 'doorp', 0.08, Math.min(1.9, spec.dia * 0.55), 0.95, grey, 0, 0.05, -0.5); parts.doors.push(piv); parts.cabinHide.push(d);
    }

    /* ---------- landing gear: wheels touch at y = -gearH ---------- */
    const wd = otter ? 0.7 : prop ? 0.8 : clamp(spec.dia * 0.3, 1.0, 1.55);
    function leg(x, z, top, wheels, axles) {
      const piv = new BABYLON.TransformNode('gear', scene); piv.parent = body; piv.position.set(x, top, z);
      const len = Math.max(0.3, spec.gearH + top - wd / 2);
      cyl(scene, piv, 'strut', wd * 0.2, len, metal, 0, -len / 2, 0);
      cyl(scene, piv, 'oleo', wd * 0.3, len * 0.45, white, 0, -len * 0.22, 0);
      if (axles > 1) box(scene, piv, 'bogie', wd * 0.16, wd * 0.18, wd * 1.1 * (axles - 1), metal, 0, -len, 0);
      for (let a = 0; a < axles; a++) {
        const az = (a - (axles - 1) / 2) * wd * 1.1;
        cyl(scene, piv, 'axle', wd * 0.12, wd * 0.6 * wheels, metal, 0, -len, az, 0, Math.PI / 2, 8);
        for (let w = 0; w < wheels; w++) { const wx = (w - (wheels - 1) / 2) * wd * 0.6; cyl(scene, piv, 'wheel', wd, wd * 0.34, tyre, wx, -len, az, 0, Math.PI / 2, 20); if (!low) cyl(scene, piv, 'hub', wd * 0.45, wd * 0.36, grey, wx, -len, az, 0, Math.PI / 2, 12); }
      }
      return piv;
    }
    parts.gear.push({ n: leg(0, L * 0.34, -R * 0.7, 2, 1), axis: 'x', dir: -1 });
    const mains = [];
    if (spec.hump) mains.push([R * 1.75, -L * 0.03, -R * 0.65, 2, 2], [R * 0.62, -L * 0.09, -R * 0.8, 2, 2]);
    else if (spec.doubleDeck) mains.push([R * 1.6, -L * 0.02, -R * 0.65, 2, 2], [R * 0.65, -L * 0.085, -R * 0.8, 2, 3]);
    else if (spec.nose === 'q400') mains.push([half * 0.29, -L * 0.01, wy - 0.45, 2, 1]);
    else if (spec.nose === 'atr') mains.push([R + 0.45, -L * 0.04, -R * 0.7, 2, 1]);
    else if (otter) mains.push([R + 0.9, -L * 0.04, -R * 0.6, 1, 1]);
    else mains.push([R * 1.4, -L * 0.045, -R * 0.65, 2, spec.mainAxles || 1]);
    for (const [x, z, top, wheels, axles] of mains) for (const s of [-1, 1]) parts.gear.push({ n: leg(s * x, z, top, wheels, axles), axis: 'z', dir: -s });
    if (spec.nose === 'atr') for (const s of [-1, 1]) { const pod = cyl(scene, body, 'sponson', R * 0.55, L * 0.17, white, s * R * 0.95, -R * 0.72, -L * 0.04, Math.PI / 2, 0, 16, R * 0.4); pod.scaling.x = 1.2; }
    /* belly fairing */
    if (!spec.highWing) { const fr = BABYLON.MeshBuilder.CreateSphere('belly', { diameter: 1, segments: 12 }, scene); fr.scaling.set(spec.dia * 1.05, spec.dia * 0.42, L * 0.26); fr.material = white; fr.parent = body; fr.position.set(0, -R * 0.74, zr - rc * 0.55); parts.cabinHide.push(fr); }
    if (spec.highWing && !otter) box(scene, body, 'wingbox', spec.dia * 0.9, R * 0.35, rc * 1.3, white, 0, wy - R * 0.05, zr - rc * 0.5);

    /* ---------- lights ---------- */
    const glow = hex => M('l' + hex, hex, { emissiveColor: C(hex), disableLighting: true });
    const bulb = (x, y, z, m, d) => { const s = BABYLON.MeshBuilder.CreateSphere('bulb', { diameter: d || 0.45, segments: 6 }, scene); s.material = m; s.parent = body; s.position.set(x, y, z); return s; };
    const tipZ = le(1)[2] - tc * 0.4, tipY = le(1)[1];
    if (low) { parts.nav = []; parts.strobe = []; parts.beacon = []; parts.landing = []; }
    else {
      parts.nav = [bulb(-half, tipY, tipZ, glow('#ff2020')), bulb(half, tipY, tipZ, glow('#20ff60')), bulb(0, 0.2 * R, -L / 2 - 0.1, glow('#ffffff'))];
      parts.strobe = [bulb(-half, tipY, tipZ - 0.5, glow('#ffffff'), 0.7), bulb(half, tipY, tipZ - 0.5, glow('#ffffff'), 0.7)];
      parts.beacon = [bulb(0, R + 0.15, 0, glow('#ff3020'), 0.6), bulb(0, -R - 0.15, 0, glow('#ff3020'), 0.6)];
      parts.landing = [bulb(-R * 1.6, wy, zr - rc * 0.05, glow('#fff6d0'), 0.55), bulb(R * 1.6, wy, zr - rc * 0.05, glow('#fff6d0'), 0.55)];
    }

    /* ---------- cabin interior (built on first use) ---------- */
    let cabin = null;
    function buildCabin() {
      cabin = new BABYLON.TransformNode('cabin', scene); cabin.parent = body;
      const E = (name, color, k) => { const m = M(name, color, { specularColor: new BABYLON.Color3(0.04, 0.04, 0.04) }); m.emissiveColor = C(color).scale(k == null ? 0.38 : k); return m; };
      const wall = E('cabW', '#e4e1da'), floor = E('cabF', '#2f3448', 0.25), aisle = E('cabA', lv.c1, 0.3), seatM = E('cabS', lv.c1, 0.22), trim = E('cabT', lv.c2, 0.35), lamp = glow('#fff3d2');
      const zA = -L * 0.28, zB = L * 0.33, len = zB - zA, zm = (zA + zB) / 2, w = R * 0.95, fy = -R * 0.45;
      box(scene, cabin, 'floor', w * 2, 0.08, len, floor, 0, fy, zm);
      box(scene, cabin, 'aisle', 0.5, 0.02, len, aisle, 0, fy + 0.05, zm);
      box(scene, cabin, 'ceil', w * 1.45, 0.06, len, wall, 0, Math.max(R * 0.8, fy + 2.25), zm);
      for (const s of [-1, 1]) {
        box(scene, cabin, 'low', 0.06, 0.85, len, wall, s * w, fy + 0.42, zm);
        box(scene, cabin, 'high', 0.06, 0.65, len, wall, s * w * 0.97, fy + 1.78, zm);
        for (let z = zA; z <= zB; z += 1.05) box(scene, cabin, 'pillar', 0.07, 0.62, 0.42, wall, s * w * 0.99, fy + 1.16, z);
        box(scene, cabin, 'bin', w * 0.42, 0.34, len, wall, s * w * 0.72, fy + 1.95, zm);
        box(scene, cabin, 'binTrim', 0.02, 0.05, len, trim, s * w * 0.5, fy + 1.82, zm);
        box(scene, cabin, 'glow', 0.05, 0.02, len, lamp, s * w * 0.5, fy + 2.14, zm);
      }
      for (const z of [zA - 0.05, zB + 0.05]) box(scene, cabin, 'bulk', w * 2, 2.3, 0.08, wall, 0, fy + 1.1, z);
      /* cabin crew in the aisle */
      crew = [[zB - 0.8, Math.PI, true], [zA + len * 0.36, 0, false]].map(([z, h, female], i) => { const p = F.people.of(scene).make({ parent: cabin, role: 'crew', seed: 71 + i, female, colour: lv.c1, accent: lv.c2 }); p.root.position.set(0, fy + 0.05, z); p.root.rotation.y = h; return p; });
      const n = spec.seats, proto = (w_, h_, d_) => BABYLON.MeshBuilder.CreateBox('seat', { width: w_, height: h_, depth: d_ }, scene);
      const cushion = proto(0.44, 0.13, 0.46), back = proto(0.44, 0.72, 0.11), head = proto(0.3, 0.2, 0.13), arm = proto(0.06, 0.22, 0.4);
      const buf = [0, 1, 2, 3].map(() => new Float32Array(n * 16));
      for (let i = 0; i < n; i++) {
        const p = F.seatPos(spec, i);
        [[0, 0.45, 0], [0, 0.83, -0.25], [0, 1.24, -0.27], [0.25, 0.58, -0.03]].forEach((o, k) => BABYLON.Matrix.Translation(p.x + o[0], fy + o[1], p.z + o[2]).copyToArray(buf[k], i * 16));
      }
      [[cushion, seatM], [back, seatM], [head, trim], [arm, dark]].forEach(([m, material], k) => { m.material = material; m.parent = cabin; m.thinInstanceSetBuffer('matrix', buf[k], 16, true); m.alwaysSelectAsActiveMesh = true; });
    }

    /* seated passengers: thousands of parts would be too many, so body, head and hair are thin instances */
    let riders = null, ridersKey = '', crew = [];
    function seatPassengers(count, own) {
      const n = Math.max(0, Math.min(spec.seats - 1, Math.round(count || 0))), key = n + ':' + own;
      if (key === ridersKey) return; ridersKey = key;
      if (riders) { riders.forEach(m => m.dispose()); riders = null; }
      if (!n) return;
      const free = []; for (let i = 0; i < spec.seats; i++) if (i !== own) free.push(i);
      free.sort((a, b) => F.geo.hash(a, 5) - F.geo.hash(b, 5));
      const skin = M('cabPax', '#ffffff', { specularColor: new BABYLON.Color3(0.03, 0.03, 0.03) }); skin.emissiveColor = new BABYLON.Color3(0.08, 0.08, 0.08);
      const protos = [BABYLON.MeshBuilder.CreateCapsule('pxBody', { height: 0.66, radius: 0.17, tessellation: 8 }, scene), BABYLON.MeshBuilder.CreateSphere('pxHead', { diameter: 0.22, segments: 8 }, scene), BABYLON.MeshBuilder.CreateSphere('pxHair', { diameter: 0.23, segments: 8 }, scene)];
      const shirts = ['#c2483a', '#2f7d6b', '#d9c9a0', '#5a4a8a', '#27468c', '#e8e4da', '#3c3f46', '#b36a2e'], skins = ['#e8bd99', '#d9a57c', '#c68c62', '#b0774f'], hairs = ['#15100d', '#241710', '#3b2414', '#8a8680'];
      const mats = protos.map(() => new Float32Array(n * 16)), cols = protos.map(() => new Float32Array(n * 4));
      for (let k = 0; k < n; k++) {
        const i = free[k], p = F.seatPos(spec, i), fy = -R * 0.45;
        [[0, 0.78, -0.09], [0, 1.18, -0.08], [0, 1.225, -0.105]].forEach((o, j) => {
          BABYLON.Matrix.Translation(p.x + o[0], fy + o[1], p.z + o[2]).copyToArray(mats[j], k * 16);
          const list = [shirts, skins, hairs][j], c = C(list[Math.floor(F.geo.hash(i, 20 + j) * list.length)]);
          cols[j].set([c.r, c.g, c.b, 1], k * 4);
        });
      }
      protos.forEach((m, j) => { m.material = skin; m.parent = cabin; m.isPickable = false; m.thinInstanceSetBuffer('matrix', mats[j], 16, true); m.thinInstanceSetBuffer('color', cols[j], 4, true); m.alwaysSelectAsActiveMesh = true; });
      riders = protos;
    }

    if (low) { // one mesh per material: cheap enough for parked and passing traffic
      const groups = new Map();
      for (const m of root.getChildMeshes()) { if (!groups.has(m.material)) groups.set(m.material, []); groups.get(m.material).push(m); }
      for (const [material, list] of groups) { const merged = list.length > 1 ? BABYLON.Mesh.MergeMeshes(list, true, true) : list[0]; if (merged) { if (!merged.parent) merged.parent = root; merged.material = material; merged.isPickable = false; } }
    }

    const api = { root, spec, parts, livery: lv,
      setCabin(on, pax, own) { if (low) return; if (on && !cabin) buildCabin(); if (on) seatPassengers(pax, own == null ? -1 : own); if (cabin) cabin.setEnabled(on); parts.cabinHide.forEach(m => m.setEnabled(!on)); },
      update(s, t, lights, doorsOpen, dt) {
        if (low) return;
        if (cabin && cabin.isEnabled()) crew.forEach(p => p.animate(t, 'stand'));
        for (const g of parts.gear) { const k = (1 - s.gearPos) * Math.PI / 2 * g.dir; g.n.rotation[g.axis] = k; g.n.setEnabled(s.gearPos > 0.03); }
        const fl = s.flapPos * Math.PI / 180;
        for (const f of parts.flaps) f.rotation.x = -fl;
        const rollIn = s.p / (spec.pmax * Math.PI / 180 || 1) + s.stick.x * 0.4;
        for (const a of parts.ailerons) a.n.rotation.x = a.s * clamp(rollIn, -1, 1) * 0.35;
        const pitchIn = clamp(s.q * 8 + s.stick.y * 0.5, -1, 1);
        for (const e of parts.elevators) e.rotation.x = pitchIn * 0.35;
        parts.rudder.rotation.y = -s.rudder * 0.4;
        for (const sp of parts.spoilers) sp.rotation.x = (s.spoilerPos != null ? s.spoilerPos : s.spoiler) * 0.8;
        for (const f of parts.fans) f.rotation.z += s.engine * 40 * dt;
        for (const d of parts.discs) d.setEnabled(s.engine > 0.15);
        for (const d of parts.doors) d.rotation.y += ((doorsOpen ? 1.7 : 0) - d.rotation.y) * Math.min(1, dt * 2);
        const Lg = lights === true ? { nav: true, strobe: true, beacon: true, landing: true } : lights || {};
        parts.nav.forEach(m => m.setEnabled(!!Lg.nav)); parts.landing.forEach(m => m.setEnabled(!!Lg.landing && s.gearPos > 0.5));
        parts.strobe.forEach(m => m.setEnabled(!!Lg.strobe && (t % 1.2) < 0.08)); parts.beacon.forEach(m => m.setEnabled(!!Lg.beacon && (t % 1) < 0.15));
      },
      dispose() { root.getChildMeshes().forEach(m => m.dispose(false, false)); mats.forEach(m => m.dispose()); textures.forEach(x => x.dispose()); root.dispose(); }
    };
    return api;
  };

  /* seat positions across the cabin for n-abreast rows */
  F.seatColumns = spec => {
    const n = spec.abreast || 6, R = spec.dia / 2 * 0.86, aisles = n > 6 ? 2 : 1, a = 0.5;
    const step = (R * 2 - aisles * a) / n, xs = [];
    for (let i = 0; i < n; i++) { let x = -R + step * (i + 0.5); if (aisles === 1 && i >= Math.ceil(n / 2)) x += a; if (aisles === 2) { const side = Math.floor(n * 0.3); if (i >= side) x += a; if (i >= n - side) x += a; } xs.push(x); }
    return xs;
  };
  F.seatPos = (spec, i) => { const c = F.seatColumns(spec), rows = Math.ceil(spec.seats / c.length), len = spec.len * 0.54, row = Math.floor(i / c.length); return { x: c[i % c.length], z: spec.len * 0.28 - row * len / rows, row }; };
})();
