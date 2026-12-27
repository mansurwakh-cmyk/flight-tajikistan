/* showroom.js — the 3D hangar: a lit hall with one aircraft that can be turned, zoomed and inspected. */
(function () {
  'use strict';
  const F = window.FST;
  const V = (x, y, z) => new BABYLON.Vector3(x, y, z);
  const C = (r, g, b) => new BABYLON.Color3(r, g, b);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const VIEWS = ['orbit', 'front', 'rear', 'left', 'right', 'wing', 'engine', 'gear', 'cockpit', 'cabin'];
  let engine, scene = null, camera, hall, floorM, mirror = null, shadow = null, model = null, deck = null, deckState = null, spec = null;
  let view = 'orbit', goal = null, cur = null, time = 0, idle = 0, quality = 'medium';
  const look = { yaw: 0, pitch: 0 };

  function M(name, r, g, b, opts) { const m = new BABYLON.StandardMaterial(name, scene); m.diffuseColor = C(r, g, b); m.specularColor = C(0.08, 0.08, 0.09); Object.assign(m, opts || {}); return m; }

  function paint(name, w, h, draw) { const t = new BABYLON.DynamicTexture(name, { width: w, height: h }, scene, true); draw(t.getContext()); t.update(); t.anisotropicFilteringLevel = 8; return t; }

  function build() {
    scene = new BABYLON.Scene(engine); scene.skipPointerMovePicking = true; scene.clearColor = new BABYLON.Color4(0.02, 0.04, 0.09, 1);
    camera = new BABYLON.FreeCamera('hcam', V(0, 10, -60), scene); camera.inputs.clear(); camera.fov = 0.8; camera.minZ = 0.2; camera.maxZ = 2000;
    const hemi = new BABYLON.HemisphericLight('hh', V(0, 1, 0), scene); hemi.intensity = 0.68; hemi.groundColor = C(0.32, 0.34, 0.4);
    const sun = new BABYLON.DirectionalLight('hs', V(-0.45, -0.75, -0.4), scene); sun.intensity = 0.62; sun.position.set(40, 60, 40);
    const rim = new BABYLON.DirectionalLight('hr', V(0.6, -0.3, 0.7), scene); rim.intensity = 0.28; rim.diffuse = C(1, 0.86, 0.6);
    hall = new BABYLON.TransformNode('hall', scene);
    /* floor: polished concrete with a parking circle and lead-in line */
    const floor = BABYLON.MeshBuilder.CreateGround('hfloor', { width: 150, height: 150 }, scene); floor.parent = hall;
    floorM = M('hfloorM', 1, 1, 1, { specularColor: C(0.35, 0.37, 0.4), specularPower: 96 });
    floorM.diffuseTexture = paint('hf', 1024, 1024, g => {
      g.fillStyle = '#565c66'; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.035)`; g.fillRect(F.geo.hash(i, 1) * 1024, F.geo.hash(i, 2) * 1024, 3, 3); }
      g.strokeStyle = 'rgba(20,24,30,0.45)'; g.lineWidth = 2; for (let k = 0; k <= 1024; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 1024); g.moveTo(0, k); g.lineTo(1024, k); g.stroke(); }
      g.strokeStyle = '#e0b84a'; g.lineWidth = 7; g.beginPath(); g.arc(512, 512, 250, 0, 7); g.stroke(); g.beginPath(); g.moveTo(512, 60); g.lineTo(512, 964); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 4; g.beginPath(); g.arc(512, 512, 270, 0, 7); g.stroke();
    });
    floor.material = floorM; floor.receiveShadows = true;
    /* walls face inward only, so an outside camera still sees the aircraft */
    const wallTex = paint('hw', 1024, 256, g => {
      const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#1b2638'); gr.addColorStop(1, '#3a4658'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 256);
      g.fillStyle = 'rgba(0,0,0,0.22)'; for (let x = 0; x < 1024; x += 16) g.fillRect(x, 0, 5, 256);
      g.fillStyle = '#d9a93a'; g.fillRect(0, 214, 1024, 7); g.fillStyle = '#232c3b'; g.fillRect(0, 221, 1024, 35);
    });
    const doorTex = paint('hd', 1024, 256, g => { // open hangar door with the apron and mountains outside
      const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#4f86c6'); gr.addColorStop(0.62, '#cfe2f4'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 256);
      const ridge = (base, amp, col, seed) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 1024; x += 32) g.lineTo(x, base - F.geo.hash(x, seed) * amp); g.lineTo(1024, 256); g.fill(); };
      ridge(168, 62, '#8ea6c2', 3); ridge(184, 34, '#66798f', 9); g.fillStyle = '#7b7f83'; g.fillRect(0, 190, 1024, 66); g.fillStyle = '#e8e8e2'; g.fillRect(0, 216, 1024, 3);
      g.fillStyle = '#e8eaee'; g.fillRect(150, 158, 130, 34); g.fillStyle = '#2c4668'; g.fillRect(150, 168, 130, 10); g.fillStyle = '#c8ccd2'; g.fillRect(780, 120, 14, 72); g.fillRect(768, 108, 38, 16);
      g.fillStyle = '#1b2638'; g.fillRect(0, 0, 1024, 14); for (let x = 0; x < 1024; x += 204) g.fillRect(x, 0, 9, 196);
    });
    const wall = (tex, w, h, x, y, z, ry, bright) => { const p = BABYLON.MeshBuilder.CreatePlane('hwall', { width: w, height: h }, scene); p.parent = hall; p.position.set(x, y, z); p.rotation.y = ry;
      const m = M('wm', 0, 0, 0, { disableLighting: true }); m.emissiveTexture = tex; if (!bright) m.emissiveTexture.level = 1; p.material = m; return p; };
    wall(doorTex, 150, 36, 0, 18, 75, 0, true); wall(wallTex, 150, 36, 75, 18, 0, Math.PI / 2); wall(wallTex, 150, 36, -75, 18, 0, -Math.PI / 2); wall(wallTex, 150, 36, 0, 18, -75, Math.PI);
    const roof = BABYLON.MeshBuilder.CreatePlane('hroof', { size: 150 }, scene); roof.parent = hall; roof.position.y = 36; roof.rotation.x = -Math.PI / 2; roof.material = M('roofM', 0, 0, 0, { emissiveColor: C(0.07, 0.09, 0.14), disableLighting: true });
    const steel = M('steel', 0.3, 0.34, 0.42, { emissiveColor: C(0.1, 0.11, 0.15) }), lampM = M('lamp', 0, 0, 0, { emissiveColor: C(1, 0.96, 0.85), disableLighting: true });
    const box = (w, h, d, m, x, y, z) => { const b = BABYLON.MeshBuilder.CreateBox('hb', { width: w, height: h, depth: d }, scene); b.parent = hall; b.position.set(x, y, z); b.material = m; b.isPickable = false; return b; };
    for (let z = -60; z <= 60; z += 24) {
      box(148, 0.7, 0.7, steel, 0, 33.5, z); box(148, 0.4, 0.4, steel, 0, 30.5, z);
      for (let x = -72; x < 72; x += 12) { const d = box(0.3, 4.2, 0.3, steel, x + 6, 32, z); d.rotation.z = x % 24 ? 0.75 : -0.75; }
      for (const x of [-48, -24, 0, 24, 48]) { box(7, 0.3, 1.6, lampM, x, 30, z); }
      for (const x of [-73.5, 73.5]) box(1.2, 34, 1.2, steel, x, 17, z);
    }
    /* workshop details along the walls */
    const red = M('hred', 0.7, 0.14, 0.12), yellow = M('hyel', 0.9, 0.68, 0.1), dark = M('hdark', 0.14, 0.15, 0.18);
    for (let i = 0; i < 6; i++) { const z = -50 + i * 18, s = i % 2 ? -1 : 1; box(4, 2.6, 7, i % 3 ? red : yellow, s * 69, 1.3, z); box(4.4, 0.3, 7.4, dark, s * 69, 2.75, z); box(1.2, 1.2, 1.2, dark, s * 65, 0.6, z + 6); }
  }

  function setMirror(on) {
    if (mirror) { floorM.reflectionTexture = null; mirror.dispose(); mirror = null; }
    if (!on) return;
    mirror = new BABYLON.MirrorTexture('hmirror', 512, scene, true); mirror.mirrorPlane = new BABYLON.Plane(0, -1, 0, 0); mirror.level = 0.22;
    floorM.reflectionTexture = mirror;
  }

  function dropModel() { if (deck) { deck.dispose(); deck = null; } if (model) { model.dispose(); model = null; } }

  function viewGoal(name) {
    const sp = spec, L = sp.len, b = sp.span, R = sp.dia / 2, g = sp.gearH, size = Math.max(L, b);
    const full = { target: [0, g + R * 0.5, -L * 0.02], yaw: 0.72, pitch: 0.2, dist: size * 1.12 + 5 };
    const eng = F.cameras.engineAnchor(sp);
    return ({
      orbit: full,
      front: { target: [0, g + R * 0.4, 0], yaw: 0, pitch: 0.07, dist: b * 0.95 + L * 0.5 + 4 },
      rear: { target: [0, g + R * 0.9, -L * 0.1], yaw: Math.PI, pitch: 0.13, dist: b * 0.95 + L * 0.5 + 4 },
      left: { target: [0, g + R * 0.6, 0], yaw: -Math.PI / 2, pitch: 0.06, dist: L * 1.05 + 5 },
      right: { target: [0, g + R * 0.6, 0], yaw: Math.PI / 2, pitch: 0.06, dist: L * 1.05 + 5 },
      wing: { target: [-b * 0.27, g - R * 0.4, L * 0.1 - b * 0.12], yaw: -0.45, pitch: 0.55, dist: b * 0.5 + 6 },
      engine: { target: [eng.p[0], g + eng.p[1], eng.p[2]], yaw: -0.55, pitch: 0.06, dist: eng.d * 4 + 2.5 },
      gear: { target: [-Math.max(1.2, R), g * 0.45, -L * 0.03], yaw: -2.45, pitch: 0.05, dist: g * 2.6 + 4 } // from behind, so the engine does not hide the wheels
    })[name] || full;
  }

  function setView(name) {
    if (!spec) return;
    view = name; idle = 0; look.yaw = look.pitch = 0;
    model.setCabin(name === 'cabin');
    if (name === 'cockpit') {
      if (!deck) {
        deck = F.cockpit.build(scene, spec, model.root);
        const ap = F.geo.airports[0]; deckState = F.physics.create(spec, { lat: ap.lat, lon: ap.lon, hdg: ap.hdg });
      }
      model.parts.cabinHide.forEach(m => m.setEnabled(false));
    } else model.parts.cabinHide.forEach(m => m.setEnabled(name !== 'cabin'));
    if (deck) deck.setEnabled(name === 'cockpit');
    if (name !== 'cockpit' && name !== 'cabin') { goal = Object.assign({}, viewGoal(name)); goal.target = goal.target.slice(); if (cur) goal.yaw = cur.yaw + Math.atan2(Math.sin(goal.yaw - cur.yaw), Math.cos(goal.yaw - cur.yaw)); }
  }

  function frame(dt) {
    time += dt; idle += dt;
    if (!model) return;
    const inside = view === 'cockpit' || view === 'cabin';
    model.update({ gearPos: 1, flapPos: view === 'wing' ? 15 : 0, p: 0, q: 0, rudder: 0, spoiler: 0, engine: view === 'engine' || spec.prop ? 0.09 : 0.04, stick: { x: 0, y: 0 } }, time, { nav: true, beacon: true, strobe: true, landing: false }, view === 'gear', dt);
    if (inside) {
      const g = spec.gearH;
      let p, yaw = look.yaw, pitch = look.pitch;
      if (view === 'cockpit') {
        const E = F.cameras.eyePoint(spec), ap = F.geo.airports[0], s = deckState;
        p = [E[0], g + E[1] + 0.06, E[2] - 0.28]; pitch += 0.22; camera.fov = 1.05; camera.minZ = 0.8;
        deck.setLighting(false, 0.5, true);
        deck.update({ s, spec, cfg: { from: ap, to: ap, airline: { name: model.livery.name, code: model.livery.code } }, dest: ap, dist: 0, eta: null, fuelPct: 62, fd: F.physics.director(s), warn: [], ils: null,
          lights: { nav: true }, doors: false, belts: true, wiper: false, panelLight: 0.5, panel2d: false, emergency: false, taxi: false, route: null, windDir: 260, windKt: 6 }, dt, { base: E, eye: [0, 0.06, -0.28], time });
      } else { const R = spec.dia / 2; p = [0, g - R * 0.45 + 1.62, -spec.len * 0.2]; pitch += 0.1; camera.fov = 1.05; camera.minZ = 0.1; }
      camera.position.set(p[0], p[1], p[2]); camera.rotation.set(pitch, yaw, 0);
    } else {
      if (view === 'orbit' && idle > 2.5) goal.yaw += dt * 0.16;
      if (!cur) cur = Object.assign({}, goal, { target: goal.target.slice() });
      const k = Math.min(1, dt * 5);
      for (const n of ['yaw', 'pitch', 'dist']) cur[n] += (goal[n] - cur[n]) * k;
      for (let i = 0; i < 3; i++) cur.target[i] += (goal.target[i] - cur.target[i]) * k;
      const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()), d = cur.dist * Math.max(1, 1.9 / aspect);
      camera.fov = 0.8; camera.minZ = 0.3;
      camera.position.set(cur.target[0] + Math.sin(cur.yaw) * Math.cos(cur.pitch) * d, Math.max(0.6, cur.target[1] + Math.sin(cur.pitch) * d), cur.target[2] + Math.cos(cur.yaw) * Math.cos(cur.pitch) * d);
      camera.setTarget(V(cur.target[0], cur.target[1], cur.target[2]));
    }
    scene.render();
  }

  /* drag to turn, pinch or wheel to zoom */
  function bind(canvas) {
    const pts = new Map(); let pinch = 0;
    const on = () => F.showroom.active;
    canvas.addEventListener('pointerdown', e => { if (!on()) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } pinch = 0; });
    canvas.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p || !on()) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; idle = 0;
      if (pts.size === 1) {
        if (view === 'cockpit' || view === 'cabin') { look.yaw = clamp(look.yaw + dx * 0.005, -2.6, 2.6); look.pitch = clamp(look.pitch + dy * 0.004, -0.8, 0.8); }
        else { goal.yaw += dx * 0.008; goal.pitch = clamp(goal.pitch + dy * 0.005, -0.08, 1.35); }
      } else { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch && d) zoom(pinch / d); pinch = d; }
    });
    const up = e => { pts.delete(e.pointerId); pinch = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { if (on()) zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: true });
  }
  function zoom(ratio) { if (!goal || !spec) return; idle = 0; const base = viewGoal(view).dist; goal.dist = clamp(goal.dist * ratio, base * 0.35, base * 1.7); }

  F.showroom = {
    VIEWS, active: false,
    init(eng, canvas) { engine = eng; bind(canvas); },
    /* show an aircraft in the hall; keeps the current view when only the paint changes */
    show(acId, livery, q) {
      if (!scene) build();
      const next = F.getAircraft(acId), same = spec && spec.id === next.id;
      quality = q || quality;
      dropModel(); spec = next;
      model = F.build3D(scene, spec, livery);
      model.root.position.set(0, spec.gearH, 0);
      hall.scaling.setAll(clamp(Math.max(spec.len, spec.span) / 46, 0.6, 1.75));
      if (shadow) { shadow.dispose(); shadow = null; }
      if (quality !== 'low') {
        shadow = new BABYLON.ShadowGenerator(quality === 'medium' ? 1024 : 2048, scene.getLightByName('hs'));
        shadow.useBlurExponentialShadowMap = true; shadow.blurKernel = 12; shadow.setDarkness(0.45);
        for (const m of model.root.getChildMeshes()) shadow.addShadowCaster(m);
      }
      setMirror(quality === 'high' || quality === 'ultra');
      if (mirror) mirror.renderList = model.root.getChildMeshes();
      this.active = true;
      if (same) setView(view); else { view = 'orbit'; cur = null; goal = null; setView('orbit'); }
    },
    view: setView, zoom, current: () => view, frame,
    close() { this.active = false; dropModel(); spec = null; cur = goal = null; }
  };
})();
