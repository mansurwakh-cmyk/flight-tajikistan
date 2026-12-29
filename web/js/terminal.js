/* terminal.js — the inside of an airport terminal in 3D: check-in, security, lounge, shops, café,
   gates and baggage claim, filled with the people of terminalsim.js. The layout is the same generic hall
   at every large airport, not a copy of a real building. */
(function () {
  'use strict';
  const F = window.FST;
  const PI = Math.PI;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.addStrings({
    terminalB: T('Терминал', 'Терминал', 'Terminal'), tz_all: T('Умумӣ', 'Общий вид', 'Overview'), tz_checkin: T('Бақайдгирӣ', 'Регистрация', 'Check-in'), tz_security: T('Назорат', 'Досмотр', 'Security'),
    tz_shops: T('Дӯконҳо', 'Магазины', 'Shops'), tz_gates: T('Гейтҳо', 'Выходы', 'Gates'), tz_bags: T('Бағоҷ', 'Багаж', 'Baggage'), tz_crew: T('Экипаж', 'Экипаж', 'Crew'),
    boardB: T('Ҷадвал', 'Табло', 'Board'), departures: T('Парвозҳои рафтанӣ', 'Вылет', 'Departures'), arrivalsH: T('Парвозҳои омада', 'Прилёт', 'Arrivals'),
    fs_planned: T('Дар ҷадвал', 'По расписанию', 'Scheduled'), fs_checkin: T('Бақайдгирӣ', 'Регистрация', 'Check-in'), fs_boarding: T('Саворшавӣ', 'Посадка', 'Boarding'), fs_departed: T('Парид', 'Вылетел', 'Departed'),
    fs_landed: T('Нишаст', 'Прибыл', 'Landed'), fs_baggage: T('Бағоҷ дода мешавад', 'Выдача багажа', 'Baggage'), inHall: T('Одамон дар толор', 'Людей в зале', 'People in the hall'),
    gameTimetable: T('Ҷадвали бозӣ — на парвозҳои воқеӣ', 'Игровое расписание — не настоящие рейсы', 'In-game timetable, not real flights')
  });
  const VIEWS = {
    all: { t: [-1, 0, 0], yaw: 0, pitch: 0.82, dist: 52 }, checkin: { t: [-19, 1, -4], yaw: 0.35, pitch: 0.42, dist: 17 }, security: { t: [-2, 1, 0], yaw: 0.85, pitch: 0.45, dist: 13 },
    shops: { t: [16, 1, -11], yaw: PI - 0.25, pitch: 0.34, dist: 17 }, gates: { t: [21, 1, 11], yaw: -0.2, pitch: 0.36, dist: 19 }, bags: { t: [-20, 0.8, 10.5], yaw: 0.4, pitch: 0.55, dist: 16 }, crew: { t: [-8, 1, -8], yaw: 0.5, pitch: 0.3, dist: 7 }
  };
  let engine, scene = null, camera, people, sim = null, airport = null, view = 'all', goal, cur, time = 0, tickT = 0, boardTex = null, boardT = 0;
  let shown = new Map(), bagMesh = null, bagPool = [], opts = {};

  function build() {
    const B = BABYLON, V = (x, y, z) => new B.Vector3(x, y, z), C = hex => B.Color3.FromHexString(hex), H = F.terminalSim.HALL;
    scene = new B.Scene(engine); scene.skipPointerMovePicking = true;
    const night = opts.hour < 6 || opts.hour >= 19;
    const sky = night ? '#0b1430' : '#9cc3ea';
    scene.clearColor = B.Color4.FromColor3(C(sky), 1);
    camera = new B.FreeCamera('tcam', V(0, 30, -50), scene); camera.inputs.clear(); camera.fov = 0.8; camera.minZ = 0.3; camera.maxZ = 1500;
    const hemi = new B.HemisphericLight('th', V(0.1, 1, 0.05), scene); hemi.intensity = 0.82; hemi.groundColor = C('#77706a');
    const sun = new B.DirectionalLight('ts', V(-0.3, -0.8, -0.5), scene); sun.intensity = night ? 0.2 : 0.42;
    people = F.people.create(scene);

    const mats = {};
    const M = (hex, o) => { const key = hex + (o ? JSON.stringify(o) : ''); if (mats[key]) return mats[key]; const m = new B.StandardMaterial('t' + key, scene); m.diffuseColor = C(hex); m.specularColor = new B.Color3(0.08, 0.08, 0.08);
      if (o && o.glow) m.emissiveColor = C(hex).scale(o.glow); if (o && o.alpha != null) { m.alpha = o.alpha; m.backFaceCulling = false; } return (mats[key] = m); };
    const solid = m => { m.isPickable = false; return m; };
    const box = (w, h, d, hex, x, y, z, o) => { const b = solid(B.MeshBuilder.CreateBox('tb', { width: w, height: h, depth: d }, scene)); b.position.set(x, y, z); b.material = M(hex, o); return b; };
    const cyl = (d, h, hex, x, y, z, top) => { const c = solid(B.MeshBuilder.CreateCylinder('tc', { diameterBottom: d, diameterTop: top == null ? d : top, height: h, tessellation: 12 }, scene)); c.position.set(x, y, z); c.material = M(hex); return c; };
    const paint = (name, w, h, draw) => { const t = new B.DynamicTexture(name, { width: w, height: h }, scene, true); draw(t.getContext(), w, h); t.update(); t.anisotropicFilteringLevel = 8; return t; };
    const flat = (tex, w, h, x, y, z, ry) => { const p = solid(B.MeshBuilder.CreatePlane('tp', { width: w, height: h }, scene)); p.position.set(x, y, z); p.rotation.y = ry || 0;
      const m = new B.StandardMaterial('tpm', scene); m.disableLighting = true; m.diffuseColor = new B.Color3(0, 0, 0); m.specularColor = new B.Color3(0, 0, 0); m.emissiveTexture = tex; p.material = m; return p; };
    const sign = (text, x, y, z, w, bg, both) => {
      const tex = paint('ts' + text, 512, 96, g => { g.fillStyle = bg || '#10294f'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#e8b93c'; g.fillRect(0, 88, 512, 8); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; let size = 46; g.font = 'bold ' + size + 'px sans-serif'; while (size > 18 && g.measureText(text).width > 490) g.font = 'bold ' + (size -= 2) + 'px sans-serif'; g.fillText(text, 256, 46); });
      flat(tex, w, w * 96 / 512, x, y, z, 0); if (both !== false) flat(tex, w, w * 96 / 512, x, y, z + 0.02, PI);
    };

    /* floor and walls */
    const floor = solid(B.MeshBuilder.CreateGround('tfloor', { width: H.w, height: H.d }, scene)), fm = new B.StandardMaterial('tfm', scene);
    fm.specularColor = new B.Color3(0.12, 0.12, 0.13);
    fm.diffuseTexture = paint('tf', 1024, 512, g => { g.fillStyle = '#c9c4ba'; g.fillRect(0, 0, 1024, 512); g.strokeStyle = 'rgba(90,85,78,0.35)'; g.lineWidth = 1.5; for (let x = 0; x <= 1024; x += 28.4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); } for (let y = 0; y <= 512; y += 28.4) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
      const px = x => (x + 36) / 72 * 1024, pz = z => (18 - z) / 36 * 512;
      g.fillStyle = 'rgba(20,70,130,0.13)'; g.fillRect(px(6), pz(13), px(34) - px(6), pz(4.5) - pz(13)); g.fillStyle = 'rgba(160,120,60,0.18)'; g.fillRect(px(6), pz(-3.5), px(21) - px(6), pz(-10) - pz(-3.5)); });
    floor.material = fm;
    const wall = (w, h, hex, x, z, ry) => { const p = solid(B.MeshBuilder.CreatePlane('tw', { width: w, height: h }, scene)); p.position.set(x, h / 2, z); p.rotation.y = ry; p.material = M(hex, { glow: 0.12 }); };
    wall(H.w, 6, '#d8d2c6', 0, -18, PI); wall(H.d, 6, '#cfc8ba', -36, 0, -PI / 2); wall(H.d, 6, '#cfc8ba', 36, 0, PI / 2);
    /* the glass wall to the apron */
    for (let x = -36; x <= 36; x += 4) box(0.14, 6, 0.14, '#4a5568', x, 3, 18);
    box(72, 0.2, 0.2, '#4a5568', 0, 6, 18); box(72, 0.14, 0.14, '#4a5568', 0, 3.1, 18);
    box(72, 6, 0.02, '#9fd4ff', 0, 3, 18.05, { alpha: 0.1 });
    for (const x of [-27, -9, 9, 27]) { cyl(0.55, 6.2, '#e8e4da', x, 3.1, 3.5); }
    /* outside: apron, parked aircraft, mountains */
    const apron = solid(B.MeshBuilder.CreateGround('tapron', { width: 600, height: 300 }, scene)); apron.position.set(0, -0.05, 168); apron.material = M(night ? '#3a3f4a' : '#80858c');
    for (const x of [14, 29, -20]) box(0.3, 0.02, 30, '#e0b84a', x, 0, 34);
    const al = opts.airlines;
    [['b738', 16, 44, al[0]], ['atr72', -22, 40, al[1 % al.length]]].forEach(([id, x, z, livery]) => { const spec = F.getAircraft(id), m = F.build3D(scene, spec, livery, { low: true }); m.root.position.set(x, spec.gearH, z); m.root.rotation.y = x > 0 ? -PI / 2 : PI / 2; });
    const rock = M(night ? '#1b2540' : '#7d95b3', { glow: night ? 0.3 : 0.25 });
    for (let i = 0; i < 14; i++) { const m = solid(B.MeshBuilder.CreateCylinder('tm', { diameterBottom: 150 + (i * 37) % 90, diameterTop: 0, height: 40 + (i * 53) % 55, tessellation: 7 }, scene)); m.position.set(-500 + i * 78, 18 + (i * 53) % 55 / 2 - 8, 420 + (i * 29) % 70); m.material = rock; }

    /* check-in */
    H.desks.forEach((d, i) => {
      box(2.6, 1.05, 0.6, '#f0ede6', d.x, 0.52, d.z); box(2.62, 0.16, 0.62, opts.airlines[i % opts.airlines.length].c1, d.x, 0.86, d.z); box(0.45, 0.32, 0.05, '#20242c', d.x - 0.5, 1.26, d.z + 0.1);
      box(0.75, 0.3, 3.2, '#2c313b', d.x + 1.75, 0.15, d.z + 1.6); box(0.6, 0.08, 0.5, '#20242c', d.x, 0.42, d.z + 1.5);
      sign(opts.airlines[i % opts.airlines.length].name + ' · ' + (i + 1), d.x, 2.9, d.z + 1.9, 3.4, opts.airlines[i % opts.airlines.length].c1, false);
    });
    sign(F.t('tz_checkin').toUpperCase() + ' · CHECK-IN', -19, 4.4, -2, 9);
    const post = (x, z) => { cyl(0.09, 1, '#8b929c', x, 0.5, z); cyl(0.34, 0.04, '#5a606a', x, 0.02, z); };
    for (let x = -26; x <= -12; x += 2.8) post(x, -9.6);
    box(14, 0.05, 0.03, '#1457a8', -19, 0.92, -9.6);
    /* security */
    for (const s of [-1, 1]) box(0.3, 2.3, 0.18, '#3a414d', H.security.x, 1.15, s * 0.78);
    box(0.34, 0.22, 1.75, '#3a414d', H.security.x, 2.36, 0); box(0.1, 0.08, 0.1, '#35d06a', H.security.x - 0.18, 2.36, 0.6, { glow: 0.9 });
    box(1.6, 1, 0.9, '#d9dde3', H.security.x, 0.95, -1.75); box(3.8, 0.35, 0.6, '#2c313b', H.security.x, 0.62, -1.75); box(3.8, 0.45, 0.1, '#8b929c', H.security.x, 0.24, -1.75);
    for (const [z0, z1] of [[-18, -2.8], [1.4, 12.6], [15.4, 18]]) box(0.06, 2.2, z1 - z0, '#9fd4ff', H.security.x, 1.1, (z0 + z1) / 2, { alpha: 0.18 });
    sign(F.t('tz_security').toUpperCase() + ' · SECURITY', -2, 3.6, 0.2, 6);
    /* arrivals door */
    for (const z of [12.6, 15.4]) box(0.2, 2.7, 0.14, '#3a414d', H.security.x, 1.35, z); sign('ARRIVALS', -2, 3.1, 14, 3, '#1f6b4a');
    /* shops and café */
    const names = ['ЧОЙХОНА · CAFÉ', 'СУВЕНИРҲО · SOUVENIRS', 'ДӮКОН · SHOP'], colours = ['#7a2f4f', '#2f7d6b', '#b36a2e'];
    H.shops.forEach((s, i) => {
      box(4.4, 1, 0.7, colours[i], s.x, 0.5, s.z); box(4.5, 0.08, 0.8, '#efe9dd', s.x, 1.04, s.z); box(4.6, 2.4, 0.35, '#6b5844', s.x, 1.2, s.z - 3);
      for (let k = 0; k < 18; k++) box(0.34, 0.3 + (k * 7 % 3) * 0.08, 0.22, ['#d9a93a', '#c2483a', '#4f86c6', '#5f7d3a', '#e8e4da'][(k + i) % 5], s.x - 1.9 + (k % 6) * 0.75, 0.75 + Math.floor(k / 6) * 0.62, s.z - 2.75);
      for (const dx of [-2.3, 2.3]) box(0.12, 3, 0.12, '#5a606a', s.x + dx, 1.5, s.z);
      sign(names[i], s.x, 3.25, s.z + 0.05, 4.8, colours[i], false);
      if (i === 0) for (let k = 0; k < 3; k++) cyl(0.22, 0.3, '#f2f2ee', s.x - 1 + k * 1, 1.23, s.z, 0.18);
    });
    for (const [x, z] of H.tables) { cyl(0.95, 0.06, '#8a5a2b', x, 0.74, z); cyl(0.1, 0.72, '#3c3f46', x, 0.36, z); cyl(0.5, 0.04, '#3c3f46', x, 0.02, z); cyl(0.09, 0.12, '#f2f2ee', x + 0.2, 0.83, z - 0.1);
      for (const s of [-1, 1]) { box(0.5, 0.07, 0.5, '#2f3448', x + s * 0.75, 0.43, z); box(0.07, 0.55, 0.5, '#2f3448', x + s * 1.02, 0.72, z); cyl(0.1, 0.4, '#8b929c', x + s * 0.75, 0.2, z); } }
    /* gates */
    const seat = box(0.56, 0.08, 0.52, '#24416e', 0, -10, 0), back = box(0.56, 0.6, 0.08, '#24416e', 0, -10, 0), leg = box(0.06, 0.42, 0.4, '#8b929c', 0, -10, 0);
    H.gates.forEach((g, i) => {
      for (const s of F.terminalSim.seatsOf(i)) { for (const [src, x, y, z] of [[seat, 0, 0.42, 0], [back, 0, 0.74, -0.29], [leg, -0.26, 0.2, 0]]) { const c = src.createInstance('ts'); c.position.set(s.x + x, y, s.z + z); c.isPickable = false; } }
      box(1.9, 1.05, 0.6, '#f0ede6', g.x - 6.2, 0.52, 15.4); box(1.92, 0.15, 0.62, '#1457a8', g.x - 6.2, 0.86, 15.4);
      for (const dx of [-0.9, 0.9]) box(0.18, 2.8, 0.3, '#2c313b', g.x + 4.2 + dx, 1.4, 17.85); box(2, 0.3, 0.3, '#2c313b', g.x + 4.2, 2.85, 17.85);
      sign('GATE ' + g.label, g.x + 4.2, 3.5, 17.7, 3.2, '#10294f', false);
      sign('GATE ' + g.label, g.x, 4.4, 11, 4);
    });
    /* baggage claim */
    const c = H.carousel;
    for (let i = 0; i < 40; i++) { const a = i / 40 * PI * 2, x = c.x + Math.cos(a) * c.rx, z = c.z + Math.sin(a) * c.rz, b = box(1.25, 0.42, 0.85, i % 2 ? '#2c313b' : '#343a46', x, 0.21, z); b.rotation.y = -Math.atan2(Math.cos(a) * c.rz, -Math.sin(a) * c.rx); }
    box(c.rx * 1.6, 0.9, c.rz * 1.1, '#8b929c', c.x, 0.45, c.z); sign(F.t('tz_bags').toUpperCase() + ' · BAGGAGE', c.x, 3.2, c.z, 7);
    /* plants and the airport's name */
    for (const [x, z] of [[-33, -15], [3.5, -15.5], [3.5, 12], [34, -15], [34, 2], [-33, 2]]) { cyl(0.8, 0.7, '#7a5a3e', x, 0.35, z, 1); const s = solid(B.MeshBuilder.CreateSphere('tplant', { diameter: 1.4, segments: 8 }, scene)); s.position.set(x, 1.35, z); s.scaling.y = 1.25; s.material = M('#3f7d46'); }
    sign(airport.name[F.lang].toUpperCase(), -31, 4.6, -17.9 + 0.1, 9, '#0f3f2e', false);
    /* departures board inside the hall */
    boardTex = new B.DynamicTexture('tboard', { width: 768, height: 384 }, scene, true);
    flat(boardTex, 6.4, 3.2, 35.9, 3.8, -5, PI / 2); flat(boardTex, 6.4, 3.2, -16, 3.8, -17.85, PI); boardT = 0;
    /* suitcases on the belts */
    bagPool = [];
    bagMesh = box(0.46, 0.3, 0.62, '#8a2f2a', 0, -10, 0);
  }

  function drawBoard() {
    const g = boardTex.getContext(), list = sim.board();
    g.fillStyle = '#05080f'; g.fillRect(0, 0, 768, 384); g.fillStyle = '#10294f'; g.fillRect(0, 0, 768, 56);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.fillText(F.t('departures'), 16, 29); g.textAlign = 'right'; g.fillText(sim.clock(), 752, 29);
    g.font = '24px sans-serif';
    list.forEach((f, i) => { const y = 86 + i * 50; g.textAlign = 'left'; g.fillStyle = '#ffd34d'; g.fillText(f.time, 16, y); g.fillStyle = '#fff'; g.fillText(f.code, 100, y); g.fillText(String(f.to).slice(0, 17), 224, y); g.fillText(f.gate, 476, y); g.fillStyle = f.status === 'boarding' ? '#4dffa0' : '#9fd4ff'; g.fillText(F.t('fs_' + f.status).slice(0, 14), 538, y); });
    boardTex.update();
  }

  /* bring the figures in line with the simulation */
  function sync(dt) {
    const alive = new Set();
    for (const a of sim.agents) {
      alive.add(a.id);
      let p = shown.get(a.id);
      if (!p) {
        p = people.make({ role: a.role, seed: a.seed, colour: a.colour, accent: a.accent, luggage: a.staff || a.inbound ? 'suitcase' : undefined, shadow: '#8f8a82' });
        p.root.position.set(a.x, 0, a.z); p.root.rotation.y = a.h; shown.set(a.id, p);
      }
      p.root.position.x = a.x; p.root.position.z = a.z; p.face(a.h, dt);
      if (p.desc.luggage === 'suitcase') p.luggage(!!a.luggage);
      p.animate(time, a.action);
    }
    for (const [id, p] of shown) if (!alive.has(id)) { p.dispose(); shown.delete(id); }
    /* bags on the check-in belts and the carousel */
    const list = [];
    for (const b of sim.belts) if (F.people.describe({ seed: b.seed }).luggage === 'suitcase') list.push([b.x + 0.85, 0.46, b.z]);
    for (const b of sim.bags) if (b.x != null) list.push([b.x, 0.58, b.z, -b.angle]);
    while (bagPool.length < list.length) { const c = bagMesh.createInstance('bag'); c.isPickable = false; bagPool.push(c); }
    bagPool.forEach((m, i) => { const q = list[i]; m.setEnabled(!!q); if (q) { m.position.set(q[0], q[1], q[2]); m.rotation.y = q[3] || 0; } });
  }

  function frame(dt) {
    if (!scene) return;
    time += dt; sim.step(dt); sync(dt);
    boardT -= dt; if (boardT <= 0) { boardT = 2; drawBoard(); }
    tickT -= dt; if (tickT <= 0) { tickT = 1; if (opts.onTick) opts.onTick(sim); }
    if (view === 'crew') { const a = sim.agents.find(q => q.role === 'captain'); if (a) { goal.t[0] = a.x; goal.t[2] = a.z; } }
    const k = Math.min(1, dt * 5);
    for (const n of ['yaw', 'pitch', 'dist']) cur[n] += (goal[n] - cur[n]) * k;
    for (let i = 0; i < 3; i++) cur.t[i] += (goal.t[i] - cur.t[i]) * k;
    const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()), d = cur.dist * Math.max(1, 1.8 / aspect);
    camera.position.set(cur.t[0] - Math.sin(cur.yaw) * Math.cos(cur.pitch) * d, cur.t[1] + Math.sin(cur.pitch) * d, cur.t[2] - Math.cos(cur.yaw) * Math.cos(cur.pitch) * d);
    camera.setTarget(new BABYLON.Vector3(cur.t[0], cur.t[1], cur.t[2]));
    scene.render();
  }

  function focus(name) {
    const v = VIEWS[name] || VIEWS.all; view = name;
    goal = { t: v.t.slice(), yaw: v.yaw, pitch: v.pitch, dist: v.dist };
    if (cur) goal.yaw = cur.yaw + Math.atan2(Math.sin(v.yaw - cur.yaw), Math.cos(v.yaw - cur.yaw)); else cur = { t: v.t.slice(), yaw: v.yaw, pitch: v.pitch, dist: v.dist };
  }

  /* one finger turns the view, two fingers zoom and move */
  function bind(canvas) {
    const pts = new Map(); let pinch = 0;
    const on = () => F.terminal.active && goal;
    canvas.addEventListener('pointerdown', e => { if (!on()) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } pinch = 0; });
    canvas.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p || !on()) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) { goal.yaw += dx * 0.006; goal.pitch = clamp(goal.pitch + dy * 0.004, 0.08, 1.45); return; }
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch && d) zoom(pinch / d); pinch = d;
      const s = goal.dist * 0.0009, c = Math.cos(goal.yaw), n = Math.sin(goal.yaw); if (view === 'crew') view = 'all';
      goal.t[0] = clamp(goal.t[0] + (-dx * c + dy * n) * s, -36, 36); goal.t[2] = clamp(goal.t[2] + (dx * n + dy * c) * s, -18, 18);
    });
    const up = e => { pts.delete(e.pointerId); pinch = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { if (on()) zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: true });
  }
  function zoom(r) { goal.dist = clamp(goal.dist * r, 4, 75); }

  F.terminal = {
    VIEWS: Object.keys(VIEWS), active: false,
    init(eng, canvas) { engine = eng; bind(canvas); },
    /* options: { quality, hour, seed, airlines, places, onTick } */
    open(ap, options) {
      opts = options;
      if (scene && airport === ap) return sim;
      this.close(); opts = options; airport = ap; shown = new Map(); time = 0; tickT = 0; cur = null;
      const max = { low: 24, medium: 40, high: 60, ultra: 80 }[options.quality] || 40;
      sim = F.terminalSim.create({ seed: options.seed, max, hour: options.hour, places: options.places, airlines: options.airlines });
      build(); focus('all'); this.active = true;
      return sim;
    },
    view: focus, current: () => view, sim: () => sim, frame,
    close() { if (scene) { scene.dispose(); scene = null; } shown = new Map(); bagPool = []; sim = null; airport = null; boardTex = null; this.active = false; }
  };
})();
