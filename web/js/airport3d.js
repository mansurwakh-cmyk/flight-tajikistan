/* airport3d.js — the airports: runway, taxiways, two passenger terminals, cargo, hangars, tower, landside,
   lights, and the traffic that moves around them. Everything is in the airport frame: x = right of the
   runway heading, z = along it, metres. The stand layout comes from ops.js. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, D = geo.D2R;
  const C = (r, g, b) => new BABYLON.Color3(r, g, b);

  /* who parks where: [airline, type] at the gates, then the cargo stands */
  const HOME = {
    TJ: [['somon', 'b738'], ['tajik', 'b737'], ['mansur', 'a320'], ['uzb', 'a20n'], ['fdb', 'b38m']],
    UZ: [['uzb', 'b789'], ['qanot', 'a320'], ['centrum', 'a333'], ['somon', 'b738'], ['uzb', 'a20n']],
    TR: [['thy', 'b77w'], ['thy', 'a333'], ['pgt', 'a20n'], ['thy', 'a321'], ['qtr', 'b789']],
    AE: [['uae', 'a388'], ['uae', 'b77w'], ['fdb', 'b38m'], ['etd', 'b789'], ['uae', 'a359']],
    QA: [['qtr', 'b77w'], ['qtr', 'a359'], ['qtr', 'a388'], ['qtr', 'a320'], ['somon', 'b738']],
    RU: [['afl', 'a333'], ['s7', 'a20n'], ['ural', 'a321'], ['somon', 'b738'], ['afl', 'b77w']],
    KZ: [['kzr', 'a321'], ['kzr', 'e190'], ['kzr', 'a20n'], ['somon', 'b738'], ['csn', 'b738']],
    CN: [['csn', 'b789'], ['csn', 'a321'], ['csn', 'b738'], ['uzb', 'a20n'], ['csn', 'a359']],
    XX: [['somon', 'b738'], ['uzb', 'a320'], ['thy', 'a321'], ['fdb', 'b38m'], ['afl', 'a320']]
  };
  const CC = { DYU: 'TJ', LBD: 'TJ', KQT: 'TJ', TJU: 'TJ', KHG: 'TJ', TAS: 'UZ', SKD: 'UZ', IST: 'TR', DXB: 'AE', DOH: 'QA', DME: 'RU', ALA: 'KZ', NQZ: 'KZ', URC: 'CN' };
  const liveryOf = (id, n) => { const a = F.airlines.find(x => x.id === id); return { name: a.name, code: a.code, c1: a.c1, c2: a.c2, shape: a.shape, style: a.style, tail: a.tail, reg: a.code + '-' + (101 + n) }; };

  F.airport3d = function (kit) {
    const { scene, world, M, emissive, label, instanced, runwayTexture, signMaterial, glowM } = kit;
    const box = (name, w, h, d) => BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    const cyl = (name, d, h, t, top) => BABYLON.MeshBuilder.CreateCylinder(name, { diameterBottom: d, diameterTop: top == null ? d : top, height: h, tessellation: t }, scene);

    /* ---------- vehicles and people: one vertex-coloured mesh per kind, drawn as thin instances ---------- */
    const paintM = M('vcolor', 1, 1, 1, { specularColor: C(0.1, 0.1, 0.1) });
    function solid(name, parts) { // parts: [w, h, d, x, y, z, '#rrggbb']
      const list = parts.map(p => {
        const m = box(name, p[0], p[1], p[2]); m.position.set(p[3], p[4], p[5]);
        const col = BABYLON.Color3.FromHexString(p[6]), n = m.getTotalVertices(), data = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) data.set([col.r, col.g, col.b, 1], i * 4);
        m.setVerticesData(BABYLON.VertexBuffer.ColorKind, data); return m;
      });
      const merged = BABYLON.Mesh.MergeMeshes(list, true, true); merged.material = paintM; merged.isPickable = false; return merged;
    }
    const wheels = (len, wid) => [[-len / 2, -wid / 2], [-len / 2, wid / 2], [len / 2, -wid / 2], [len / 2, wid / 2]].map(q => [0.9, 0.9, 0.4, q[0], 0.45, q[1], '#15161a']);
    /* vehicles face +z */
    const rot = parts => parts.map(p => [p[2], p[1], p[0], p[5], p[4], p[3], p[6]]);
    const KINDS = {
      fuel: () => rot([...wheels(5, 2.2), [7, 0.5, 2.3, 0, 0.9, 0, '#2c2f36'], [1.9, 1.8, 2.4, 2.6, 2.0, 0, '#c8201a'], [0.1, 0.8, 2.2, 3.58, 2.35, 0, '#2a4a6a'], [4.6, 2.0, 2.2, -0.9, 2.15, 0, '#f0f0ec'], [4.6, 0.3, 2.24, -0.9, 2.2, 0, '#c8201a']]),
      baggage: () => rot([...wheels(2.2, 1.8), [3, 0.7, 1.9, 0, 0.9, 0, '#f2b705'], [1.1, 1.0, 1.7, 0.4, 1.7, 0, '#f2b705'], [2.4, 0.2, 1.8, -3.2, 0.8, 0, '#8b929e'], [0.9, 0.7, 1.2, -2.8, 1.3, 0, '#27468c'], [0.8, 0.6, 1.3, -3.9, 1.2, 0, '#6b2d2d'], [2.4, 0.2, 1.8, -6.1, 0.8, 0, '#8b929e'], [1.6, 0.8, 1.4, -6.1, 1.3, 0, '#3f5f3a'], [0.9, 0.12, 0.12, -1.8, 0.75, 0, '#222222'], [0.9, 0.12, 0.12, -4.6, 0.75, 0, '#222222']]),
      bus: () => rot([...wheels(8, 2.5), [11.5, 2.3, 2.8, 0, 1.9, 0, '#1f4fa0'], [11.55, 0.95, 2.85, 0, 2.4, 0, '#20364e'], [11.5, 0.25, 2.8, 0, 3.2, 0, '#e8e8e2']]),
      tug: () => rot([...wheels(3, 2.6), [4.6, 1.0, 2.6, 0, 1.0, 0, '#f2b705'], [1.4, 1.0, 2.0, 1.2, 2.0, 0, '#f2b705'], [0.2, 0.5, 1.8, 0.5, 2.2, 0, '#20364e']]),
      car: (hex) => rot([...wheels(2.7, 1.7), [4.3, 0.75, 1.85, 0, 0.85, 0, hex], [2.2, 0.62, 1.7, -0.2, 1.52, 0, '#22303e'], [2.0, 0.12, 1.72, -0.2, 1.88, 0, hex]]),
      crew: () => [[0.17, 0.85, 0.2, -0.12, 0.43, 0, '#1d2a4d'], [0.17, 0.85, 0.2, 0.12, 0.43, 0, '#1d2a4d'], [0.5, 0.66, 0.28, 0, 1.18, 0, '#d9f21a'], [0.28, 0.28, 0.28, 0, 1.66, 0, '#c79473'], [0.34, 0.14, 0.34, 0, 1.86, 0, '#f4f4f4']],
      pax: (shirt, bag) => [[0.17, 0.82, 0.2, -0.11, 0.41, 0, '#2b2d33'], [0.17, 0.82, 0.2, 0.11, 0.41, 0, '#2b2d33'], [0.46, 0.66, 0.26, 0, 1.15, 0, shirt], [0.27, 0.3, 0.27, 0, 1.63, 0, '#c79473'], [0.3, 0.1, 0.3, 0, 1.83, 0, '#2a1a10'], [0.18, 0.5, 0.3, 0.38, 0.45, -0.12, bag]]
    };
    /* a group of identical movers; step(t, i) returns [x, z, heading] */
    function movers(o, inner, mesh, n, step) {
      const buf = new Float32Array(n * 16), q = new BABYLON.Quaternion(), v = new BABYLON.Vector3(), one = new BABYLON.Vector3(1, 1, 1), mx = new BABYLON.Matrix();
      mesh.parent = inner; mesh.alwaysSelectAsActiveMesh = true;
      const update = t => {
        for (let i = 0; i < n; i++) { const p = step(t, i); BABYLON.Quaternion.RotationYawPitchRollToRef(p[2], 0, 0, q); v.set(p[0], 0.1, p[1]); BABYLON.Matrix.ComposeToRef(one, q, v, mx); mx.copyToArray(buf, i * 16); }
        mesh.thinInstanceBufferUpdated('matrix');
      };
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false); update(0); o.updaters.push(update);
    }
    /* position on a closed polyline at distance d, with the direction of travel */
    function loop(path) {
      const seg = []; let total = 0;
      for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push({ a, b, l, at: total }); total += l; }
      return d => { d = ((d % total) + total) % total; let s = seg[0]; for (const x of seg) if (d >= x.at) s = x; const k = (d - s.at) / (s.l || 1); return [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k, Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1])]; };
    }

    /* ---------- parked and passing aircraft ---------- */
    function aircraftAt(o, inner, airline, type, n, x, z, heading) {
      o.queue.push(() => {
        const spec = F.getAircraft(type), model = F.build3D(scene, spec, liveryOf(airline, n), { low: true });
        const holder = new BABYLON.TransformNode('amb', scene); holder.parent = inner; holder.position.set(x, 0, z); holder.rotation.y = heading;
        model.root.parent = holder; model.root.position.set(0, spec.gearH, 0);
        o.models.push(model); return { holder, model, spec };
      });
    }

    function build(a) {
      const root = new BABYLON.TransformNode('ap_' + a.id, scene), cos = Math.cos(a.lat * D);
      const inner = new BABYLON.TransformNode('api', scene); inner.parent = root; inner.rotation.y = a.hdg * D; inner.position.y = a.elev;
      const o = { root, lat: a.lat, lon: a.lon, cos, a, papi: [], updaters: [], queue: [], models: [], stands: [] };
      const full = a.type === 'real' || a.type === 'intl', L = a.len, W = a.width, low = world.quality === 'low';
      const lay = F.ops.layout(a), front = lay.front;
      const flat = (name, w, d, x, z, y, material) => { const m = BABYLON.MeshBuilder.CreateGround(name, { width: w, height: d }, scene); m.parent = inner; m.position.set(x, y, z); m.material = material; m.receiveShadows = true; m.isPickable = false; return m; };
      const put = (mesh, x, y, z, material) => { mesh.parent = inner; mesh.position.set(x, y, z); mesh.material = material; mesh.isPickable = false; return mesh; };
      const many = (name, w, h, d, list, material) => instanced(box(name, w, h, d), list, inner, material);
      /* name boards: billboards ignore a rotated parent, so they hang on the unrotated root */
      const board = (text, x, y, z, color, width) => { const h = a.hdg * D; label(text, root, 0, color, width).position.set(x * Math.cos(h) + z * Math.sin(h), a.elev + y, -x * Math.sin(h) + z * Math.cos(h)); };
      const rwm = new BABYLON.StandardMaterial('rwm' + a.id, scene); rwm.diffuseTexture = runwayTexture(a, a.hdg); rwm.specularColor = C(0, 0, 0); rwm.backFaceCulling = false; rwm.zOffset = -4;
      flat('rwy', W, L, 0, 0, 0.25, rwm);

      if (a.type === 'fiction') {
        board((F.lang === 'en' ? 'FICTIONAL · ' : F.lang === 'ru' ? 'ВЫМЫШЛЕННАЯ · ' : 'ХАЁЛӢ · ') + a.name[F.lang], 70, 45, 0, '#ff9f6b', 260);
        put(cyl('sock', 0.4, 7, 6), 45, 3.5, -L / 2 + 100, M('tWhite', 0.9, 0.9, 0.88)); const s = cyl('sockc', 1.6, 4, 8, 0.4); s.rotation.z = Math.PI / 2; put(s, 47, 7, -L / 2 + 100, M('orange', 0.95, 0.5, 0.05));
      } else {
        const asphalt = M('asphalt', 0.27, 0.28, 0.3, { zOffset: -3 }), yellow = emissive('yellowP', 0.85, 0.7, 0.1), concrete = M('concrete', 0.56, 0.56, 0.55, { zOffset: -2 }), white = M('tWhite', 0.9, 0.9, 0.88);
        const red = M('tRed', 0.78, 0.15, 0.12), glass = M('tGlass', 0.15, 0.35, 0.5, { emissiveColor: C(0.08, 0.16, 0.24), specularColor: C(0.8, 0.8, 0.8) }), roof = M('tRoof', 0.42, 0.48, 0.57), hangM = M('hangar', 0.55, 0.62, 0.7), darkM = M('hdoor', 0.2, 0.23, 0.29), road = M('road', 0.19, 0.2, 0.22, { zOffset: -3 });
        /* taxiways: the main one by the apron and, at big airports, a second one across the runway */
        const sides = full ? [142, -130] : [142];
        for (const x of sides) {
          flat('twy', 23, L * 0.8, x, 0, 0.18, asphalt); flat('tline', 0.6, L * 0.8, x, 0, 0.3, yellow);
          const len = Math.abs(x) - W / 2, mid = Math.sign(x) * (Math.abs(x) + W / 2) / 2;
          for (const z of [-L * 0.4, 0, L * 0.4]) { flat('conn', len, 23, mid, z, 0.2, asphalt); flat('cline', len, 0.6, mid, z, 0.32, yellow); }
        }
        const z0 = full ? -960 : lay.zMin, z1 = lay.zMax, apronW = front - 156;
        o.apronM = concrete;
        flat('apron', apronW, z1 - z0, 156 + apronW / 2, (z0 + z1) / 2, 0.14, concrete);
        /* passenger terminals: glazed front, roof with a canopy over the airside */
        const terminal = (zc, len, h, name) => {
          put(box('term', 40, h, len), front + 20, h / 2, zc, white); put(box('glass', 0.6, h * 0.55, len * 0.97), front - 0.3, h * 0.45, zc, glass);
          put(box('lit', 0.8, 1.1, len * 0.97), front - 0.4, h * 0.45, zc, glowM); put(box('lit2', 0.8, 0.7, len * 0.97), front - 0.4, h * 0.2, zc, glowM);
          put(box('canopy', 52, 1.1, len + 8), front + 17, h + 0.8, zc, roof);
          const ribs = []; for (let z = zc - len / 2 + 9; z < zc + len / 2; z += 18) ribs.push({ x: front - 6, y: h / 2 + 0.4, z }); many('rib', 0.7, h + 0.8, 0.7, ribs, white);
          const units = []; for (let z = zc - len / 2 + 25; z < zc + len / 2 - 10; z += 46) units.push({ x: front + 26, y: h + 2.4, z }); many('unit', 9, 2.2, 12, units, hangM);
          board(name, front + 10, h + 14, zc, '#ffd86b', full ? 150 : 110);
        };
        const nm = a.name[F.lang], code = a.iata !== '—' ? a.iata + ' · ' : '';
        if (full) {
          terminal(0, 540, 18, code + nm); terminal(470, 280, 14, 'TERMINAL B');
          put(box('link', 16, 8, 62), front + 24, 4, 300, white); put(box('linkg', 0.6, 3.6, 60), front + 15.7, 4.2, 300, glass);
          put(box('hall', 30, 12, 220), front + 55, 6, 0, hangM); put(box('hallg', 0.6, 6, 210), front + 70.3, 5, 0, glass); put(box('halllit', 0.8, 1, 210), front + 70.4, 4, 0, glowM);
        } else terminal(0, 50, 8, code + nm);
        /* control tower */
        const tx = front + (full ? 46 : 24), tz = full ? 300 : 85, th = full ? 56 : 18;
        put(cyl('tower', 11, th, 12, 7), tx, th / 2, tz, white); put(cyl('cabbase', 9, 1.5, 8, 14), tx, th, tz, white); put(cyl('cab', 13, 6, 8, 16), tx, th + 3.6, tz, glass); put(cyl('cabroof', 18, 1.3, 8, 10), tx, th + 7.2, tz, red);
        put(cyl('mast', 0.4, 8, 5), tx, th + 11.5, tz, darkM); put(box('obs', 1, 1, 1), tx, th + 16, tz, emissive('obs', 1, 0.1, 0.08));
        /* stands: lead-in lines, stop bars and boarding bridges */
        const lead = [], stop = [], walk = [], rotu = [], legs = [], poles = [], heads = [];
        for (const z of lay.gates) {
          lead.push({ x: (160 + front - 14) / 2, y: 0.34, z }); stop.push({ x: front - 52, y: 0.34, z });
          if (full) { walk.push({ x: front - 12, y: 3.85, z: z + 24 }); rotu.push({ x: front - 24, y: 3.85, z: z + 24 }); legs.push({ x: front - 24, y: 1.3, z: z + 24 }); poles.push({ x: front - 3, y: 14, z: z - 45 }); heads.push({ x: front - 4.5, y: 28, z: z - 45 }); }
        }
        many('lead', front - 14 - 160, 0.05, 0.6, lead, yellow); many('stop', 0.8, 0.05, 12, stop, yellow);
        many('walk', 24, 2.6, 3, walk, hangM); instanced(cyl('rotunda', 4.8, 3, 14), rotu, inner, white); many('leg', 1.4, 2.6, 1.4, legs, concrete);
        many('pole', 0.6, 28, 0.6, poles, darkM); many('flood', 2.2, 0.8, 4, heads, emissive('flood', 1, 0.96, 0.82));
        /* hangars */
        const hz = full ? [-690, -775, -860] : [-135];
        for (const z of hz) {
          put(box('hangar', 60, 16, 70), front - 30 + (full ? 40 : 60), 8, z, hangM);
          const vault = cyl('vault', 60, 70, 20); vault.rotation.x = Math.PI / 2; vault.scaling.z = 0.32; put(vault, front - 30 + (full ? 40 : 60), 16, z, hangM);
          put(box('hdoor', 0.6, 13, 54), front - 60.3 + (full ? 40 : 60), 6.5, z, darkM); put(box('hstripe', 0.7, 1.2, 54), front - 60.5 + (full ? 40 : 60), 13.8, z, red);
        }
        /* fuel farm: tanks in a bund with a filling stand */
        const fz = full ? 690 : 120, fx = front + (full ? 30 : 20), tanks = full ? 6 : 3;
        for (let i = 0; i < tanks; i++) { const x = fx + (i % 2) * 24, z = fz + Math.floor(i / 2) * 24; put(cyl('tank', 18, 12, 18), x, 6, z, white); put(cyl('band', 18.3, 1.4, 18), x, 9.5, z, red); put(cyl('lid', 18, 1.6, 18, 3), x, 12.8, z, white); }
        put(box('bund', 0.8, 1.6, full ? 84 : 60), fx - 16, 0.8, fz + 22, concrete); put(box('fstand', 7, 4.5, 14), fx - 26, 2.25, fz + 6, red);

        if (full) {
          /* cargo terminal with loading doors and containers */
          put(box('cargo', 50, 15, 220), front + 25, 7.5, -510, hangM); put(box('croof', 54, 1, 224), front + 25, 15.5, -510, roof);
          const doors = []; for (let z = -600; z <= -420; z += 30) doors.push({ x: front - 0.2, y: 4, z }); many('cdoor', 0.5, 8, 16, doors, darkM);
          board('CARGO', front + 10, 28, -510, '#7fe3ff', 90);
          const cont = [[], [], []]; for (let i = 0; i < 48; i++) cont[i % 3].push({ x: front - 9 - (i % 4) * 3.4, y: 1.3 + (i % 7 === 0 ? 2.2 : 0), z: -610 + Math.floor(i / 4) * 17 });
          [['#1f5fae', cont[0]], ['#a63a2a', cont[1]], ['#8d949e', cont[2]]].forEach(([hex, list], i) => { const col = BABYLON.Color3.FromHexString(hex); many('cont', 2.6, 2.2, 3.2, list, M('cont' + i, col.r, col.g, col.b)); });
          /* service buildings and the fire station */
          put(box('fire', 30, 9, 44), front + 15, 4.5, -640 + 20, red); const fd = []; for (let z = -636; z <= -604; z += 10.5) fd.push({ x: front - 0.2, y: 3, z }); many('fdoor', 0.5, 6, 7.5, fd, white);
          for (const [x, z, w, h, d] of [[front + 20, 645, 34, 7, 30], [front + 62, 640, 22, 5, 46], [front + 70, -640, 26, 6, 34]]) { put(box('svc', w, h, d), x, h / 2, z, white); put(box('svcroof', w + 2, 0.8, d + 2), x, h + 0.4, z, roof); put(box('svclit', 0.6, 1.2, d - 6), x - w / 2 - 0.2, h * 0.55, z, glowM); }
          /* landside: roads, forecourt, car parks and trees */
          const rx = front + 100;
          flat('landroad', 14, 1700, rx, -60, 0.2, road); flat('rline', 0.4, 1700, rx, -60, 0.32, white); flat('access', 260, 12, rx + 130, -60, 0.19, road); flat('forecourt', 28, 240, front + 84, 0, 0.16, road);
          const cars = [[], [], [], []], lines = [];
          for (const [za, zb] of [[-330, 250], [330, 560]]) {
            flat('park', 92, zb - za, rx + 66, (za + zb) / 2, 0.12, road);
            for (let row = 0; row < 6; row++) for (let z = za + 6, i = 0; z < zb - 4; z += 3.6, i++) {
              const x = rx + 28 + row * 14 + (row % 2) * -4, h = geo.hash(row * 997 + i, za);
              lines.push({ x, y: 0.22, z: z - 1.8 });
              if (h > (low ? 0.75 : 0.38)) cars[Math.floor(h * 97) % 4].push({ x, y: 0, z, r: Math.PI / 2 + (row % 2) * Math.PI });
            }
          }
          many('pline', 5, 0.05, 0.15, lines, white);
          ['#c9ccd2', '#232a36', '#9e2a22', '#244f8f'].forEach((hex, i) => instanced(solid('car' + i, KINDS.car(hex)), cars[i], inner, paintM));
          const trees = []; for (let z = -850; z <= 700; z += 22) { if (Math.abs(z + 60) < 20) continue; trees.push({ x: rx - 11, y: 4.5, z }); trees.push({ x: rx + 123, y: 4.5, z: z + 9 }); }
          instanced(cyl('crown', 5, 7, 7, 0), trees, inner, M('leaf', 0.2, 0.38, 0.16));
          const fence = []; for (let z = -990; z <= 800; z += 12) fence.push({ x: -210, y: 1.1, z }); many('fence', 0.2, 2.2, 0.2, fence, darkM); put(box('rail', 0.12, 0.12, 1790), -210, 2, -95, darkM);

          /* ---------- traffic ---------- */
          const n = low ? 0.4 : world.quality === 'medium' ? 0.7 : 1, count = k => Math.max(1, Math.round(k * n));
          const car = [loop([[rx - 3.5, -880], [rx - 3.5, 760], [rx + 3.5, 760], [rx + 3.5, -880]])];
          ['#e6e6e6', '#1c2430', '#b4301f'].forEach((hex, c) => movers(o, inner, solid('mcar' + c, KINDS.car(hex)), count(5), (t, i) => car[0](t * (13 + c) + i * 710 + c * 233)));
          /* service road along the apron, between the taxiway and the stands */
          const svc = loop([[166, -640], [166, 640], [172, 640], [172, -640]]);
          movers(o, inner, solid('mfuel', KINDS.fuel()), count(3), (t, i) => svc(t * 7 + i * 870));
          movers(o, inner, solid('mbag', KINDS.baggage()), count(4), (t, i) => svc(t * 5.5 + i * 640 + 300));
          movers(o, inner, solid('mbus', KINDS.bus()), count(2), (t, i) => svc(t * 6.5 + i * 1290 + 500));
          movers(o, inner, solid('mtug', KINDS.tug()), count(2), (t, i) => svc(t * 4 + i * 1200 + 900));
          /* ground personnel around the stands and the cargo apron */
          movers(o, inner, solid('mcrew', KINDS.crew()), count(34), (t, i) => {
            const z = i < 24 ? lay.gates[i % lay.gates.length] + (i % 2 ? 14 : -17) : -600 + (i - 24) * 19, x = front - 30 - (i % 3) * 9, w = 2 + geo.hash(i, 5) * 7, k = t * (0.5 + geo.hash(i, 6) * 0.4) + i;
            return [x + Math.sin(k / w) * w, z + Math.cos(k / w) * w * 0.6, Math.atan2(Math.cos(k / w), -Math.sin(k / w) * 0.6)];
          });
          /* passengers walking out to the aircraft on the remote stand */
          const way = loop([[front - 3, 296], [front - 40, 292], [228, 297], [204, 303], [228, 299], [front - 40, 296]]);
          [['#c2483a', '#33363d'], ['#2f7d6b', '#8a5a2b'], ['#d9c9a0', '#27468c'], ['#5a4a8a', '#222222']].forEach(([shirt, bag], c) => movers(o, inner, solid('mpax' + c, KINDS.pax(shirt, bag)), count(7), (t, i) => way(t * 1.25 + i * 41 + c * 9.3 + geo.hash(i, c) * 6)));
        }

        /* ---------- aircraft: parked at gates, cargo stands and the remote stand; one taxiing, one flying by ---------- */
        const fleet = HOME[CC[a.id] || 'XX'];
        if (full) {
          const slots = low ? [1, 4] : world.quality === 'medium' ? [0, 2, 4, 7] : [0, 2, 3, 5, 6, 8];
          slots.forEach((g, i) => {
            const [al, type] = fleet[i % fleet.length], spec = F.getAircraft(type), z = lay.gates[g], x = Math.max(front - 86, Math.min(front - 16, front - 8 - spec.len / 2));
            aircraftAt(o, inner, al, type, i, x, z, Math.PI / 2);
            const job = o.queue.pop();
            o.queue.push(() => {
              const r = job();
              /* extend the boarding bridge to this aircraft's front door */
              const ex = x + spec.len * 0.34 + 1.9, ez = z + spec.dia / 2 + 2.1, rxp = front - 24, rz = z + 24, dx = ex - rxp, dz = ez - rz, len = Math.hypot(dx, dz), y = Math.max(0.6, spec.gearH - spec.dia * 0.22) + 1.45;
              const tube = put(box('tube', len, 2.7, 2.9), rxp + dx / 2, y, rz + dz / 2, hangM); tube.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
              const cab = put(box('cab', 3.4, 3.1, 3.6), ex, y, ez, roof); cab.rotation.y = tube.rotation.y;
              o.stands.push({ z, nodes: [r.holder, tube, cab] }); return r;
            });
          });
          if (!low) { aircraftAt(o, inner, 'thy', 'a333', 40, front - 40, -470, Math.PI / 2); aircraftAt(o, inner, 'somon', 'b737', 41, front - 34, -565, Math.PI / 2); }
          aircraftAt(o, inner, 'mansur', 'atr72', 50, 200, 300, Math.PI / 2);
          /* one aircraft taxiing on the far taxiway */
          o.queue.push(() => {
            aircraftAt(o, inner, fleet[1][0], fleet[1][1] === 'a388' ? 'a321' : fleet[1][1], 60, -130, 0, 0); const r = o.queue.pop()();
            const span = L * 0.72;
            o.updaters.push(t => { const d = (t * 6) % (2 * span), fwd = d < span; r.holder.position.z = fwd ? d - span / 2 : span * 1.5 - d; r.holder.rotation.y = fwd ? 0 : Math.PI; });
            return r;
          });
        } else aircraftAt(o, inner, 'mansur', 'dhc6', 1, front - 36, 40, Math.PI / 2);
        /* one aircraft in the air: it takes off along the runway while the menu is shown, and circles wide otherwise */
        o.queue.push(() => {
          aircraftAt(o, inner, full ? fleet[0][0] : 'tajik', full ? 'b738' : 'atr72', 70, 0, -L / 2, 0); const r = o.queue.pop()(), h = r.spec.gearH;
          o.updaters.push(t => {
            if (world.menuMode) {
              const k = (t + 6) % 70, acc = 2.4, tr = 33, z = k < tr ? -L / 2 + 60 + 0.5 * acc * k * k : -L / 2 + 60 + 0.5 * acc * tr * tr + acc * tr * (k - tr);
              const climb = k < tr ? 0 : k - tr, y = climb < 3 ? climb * climb * 1.2 : 10.8 + (climb - 3) * 13;
              r.holder.position.set(0, y, z); r.holder.rotation.y = 0; r.model.root.rotation.x = -Math.min(0.19, Math.max(0, k - tr + 2) * 0.07); r.holder.setEnabled(true); o.runway = [0, y + h, z];
            } else {
              const R = 2600, w = t * 75 / R; r.model.root.rotation.x = 0; o.runway = null;
              r.holder.position.set(-R - 900 + R * Math.cos(w), 420, R * Math.sin(w)); r.holder.rotation.y = -w;
            }
          });
          return r;
        });
      }

      /* ---------- lights ---------- */
      const edge = [], thrG = [], thrR = [], appr = [];
      for (let z = -L / 2; z <= L / 2 + 1; z += 60) for (const s of [-1, 1]) edge.push({ x: s * (W / 2 + 2), y: 0.6, z });
      for (let x = -W / 2; x <= W / 2; x += W / 8) { thrG.push({ x, y: 0.6, z: -L / 2 - 2 }); thrR.push({ x, y: 0.6, z: L / 2 + 2 }); }
      if (full) for (let d = 60; d <= 600; d += 60) for (const x of [-8, 0, 8]) { appr.push({ x, y: 0.8, z: -L / 2 - d }); appr.push({ x, y: 0.8, z: L / 2 + d }); }
      if (a.type !== 'fiction') {
        for (let d = 300; d < L - 100; d += 300) { // metres left to the far end
          const z = -L / 2 + d, x = -(W / 2 + 16);
          for (const [turn, left, dz] of [[0, L - d, -0.06], [Math.PI, d, 0.06]]) {
            const p = BABYLON.MeshBuilder.CreatePlane('dsign', { width: 3.6, height: 1.8 }, scene); put(p, x, 1.7, z + dz, signMaterial(String(Math.round(left / 100) * 100))); p.rotation.y = turn;
          }
        }
        const centre = [], blue = [], green = [];
        if (full) for (let z = -L / 2 + 30; z < L / 2; z += 30) centre.push({ x: 0, y: 0.35, z });
        for (const tx of full ? [142, -130] : [142]) {
          for (let z = -L * 0.4; z <= L * 0.4 + 1; z += 60) { const junction = Math.abs(z + L * 0.4) <= 20 || Math.abs(z) <= 20 || Math.abs(z - L * 0.4) <= 20; blue.push({ x: tx + Math.sign(tx) * 13.5, y: 0.5, z }); if (!junction) blue.push({ x: tx - Math.sign(tx) * 13.5, y: 0.5, z }); }
          for (let z = -L * 0.4; z <= L * 0.4; z += 30) green.push({ x: tx, y: 0.4, z });
        }
        many('lc', 0.45, 0.25, 0.9, centre, emissive('lc', 0.95, 0.97, 1));
        many('lb', 0.6, 0.6, 0.6, blue, emissive('lb', 0.15, 0.35, 1));
        many('ltg', 0.4, 0.2, 0.8, green, emissive('ltg', 0.1, 0.9, 0.35));
      }
      many('le', 0.8, 0.8, 0.8, edge, emissive('lw', 1, 0.95, 0.75));
      many('lg', 1, 0.8, 0.8, thrG, emissive('lg', 0.1, 1, 0.3));
      many('lr', 1, 0.8, 0.8, thrR, emissive('lr', 1, 0.12, 0.08));
      many('la', 1, 0.7, 1, appr, emissive('la', 1, 1, 1));
      /* PAPI: two sets of four lamps, colour follows the viewer's glide angle */
      for (const dirn of [1, -1]) { const set = []; for (let i = 0; i < 4; i++) { const m = new BABYLON.StandardMaterial('papi', scene); m.disableLighting = true; const l = put(box('papiL', 2.2, 1.2, 1.2), dirn * -(W / 2 + 10 + i * 7), 0.9, dirn * (-L / 2 + 300), m); set.push(l); } o.papi.push({ set, dirn }); }

      let clock = 0;
      o.animate = dt => {
        clock += dt;
        if (o.apronM) { const k = world.night ? 0.2 : 0; o.apronM.emissiveColor.set(k, k * 0.95, k * 0.82); }
        const job = o.queue.shift(); if (job) job(); // one aircraft per frame, so loading stays smooth
        const res = world.reserved;
        for (const st of o.stands) { const free = !(res && res.id === a.id && res.z === st.z); if (st.nodes[0].isEnabled() !== free) for (const n of st.nodes) n.setEnabled(free); }
        for (const u of o.updaters) u(clock);
      };
      o.dispose = () => { o.queue.length = 0; for (const m of o.models) m.dispose(); o.models.length = 0; };
      return o;
    }
    return { build };
  };
})();
