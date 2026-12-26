/* world.js — Babylon scene: sky, light, weather, clouds, water, airports, towns, dam, bridges, traffic. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, D = geo.D2R;
  const C = (r, g, b) => new BABYLON.Color3(r, g, b);
  function disposeNode(node) {
    node.getChildMeshes().forEach(m => { const mt = m.material; m.dispose(); if (mt && /^(lblm|rwm|papi)/.test(mt.name)) mt.dispose(false, true); });
    node.dispose();
  }

  F.createWorld = function (canvas, settings) {
    const engine = new BABYLON.Engine(canvas, true, { stencil: false, preserveDrawingBuffer: false }, false);
    const scene = new BABYLON.Scene(engine);
    scene.skipPointerMovePicking = true;
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
    const camera = new BABYLON.FreeCamera('cam', new BABYLON.Vector3(0, 100, -100), scene);
    camera.minZ = 1.5; camera.maxZ = 400000; camera.fov = 1.0; camera.inputs.clear();
    const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
    const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.4, -0.7, 0.3), scene);
    const world = { engine, scene, camera, sun, hemi, shadows: null };
    const mats = {};
    function M(name, r, g, b, opts) {
      if (mats[name]) return mats[name];
      const m = new BABYLON.StandardMaterial(name, scene); m.diffuseColor = C(r, g, b); m.specularColor = C(0.05, 0.05, 0.05); m.backFaceCulling = false; Object.assign(m, opts || {}); return (mats[name] = m);
    }
    const emissive = (name, r, g, b) => M(name, 0, 0, 0, { emissiveColor: C(r, g, b), disableLighting: true });

    /* ---------- quality ---------- */
    world.setQuality = function (q) {
      world.quality = q;
      const cap = { low: 1, medium: 1.4, high: 2, ultra: 2.4 }[q];
      engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, cap));
      if (world.shadows) { world.shadows.dispose(); world.shadows = null; }
      if (q === 'high' || q === 'ultra') {
        const s = new BABYLON.ShadowGenerator(q === 'ultra' ? 2048 : 1024, sun); sun.autoCalcShadowZBounds = true; s.useBlurExponentialShadowMap = true; s.blurKernel = 8; s.setDarkness(0.45); world.shadows = s;
      }
      engine.resize();
    };

    /* ---------- sky ---------- */
    const sky = BABYLON.MeshBuilder.CreateSphere('sky', { diameter: 600000, segments: 24, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    const skyTex = new BABYLON.DynamicTexture('skyT', { width: 16, height: 256 }, scene, true);
    const skyM = new BABYLON.StandardMaterial('skyM', scene); skyM.emissiveTexture = skyTex; skyM.disableLighting = true; skyM.backFaceCulling = false; skyM.fogEnabled = false; skyM.disableDepthWrite = true;
    sky.material = skyM; sky.infiniteDistance = true; sky.isPickable = false;
    const disc = BABYLON.MeshBuilder.CreateSphere('sunDisc', { diameter: 7000, segments: 10 }, scene);
    disc.material = emissive('sunM', 1, 0.93, 0.72); disc.material.fogEnabled = false; disc.infiniteDistance = true;

    /* ---------- clouds ---------- */
    const cloudTex = new BABYLON.DynamicTexture('cloudT', { width: 256, height: 128 }, scene, true);
    { const g = cloudTex.getContext();
      for (let i = 0; i < 70; i++) { const x = 40 + geo.hash(i, 1) * 176, y = 45 + geo.hash(i, 2) * 45, r = 14 + geo.hash(i, 3) * 26, gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      cloudTex.update(); cloudTex.hasAlpha = true; }
    const cloudM = new BABYLON.StandardMaterial('cloudM', scene);
    cloudM.diffuseTexture = cloudTex; cloudM.useAlphaFromDiffuseTexture = true; cloudM.disableLighting = true; cloudM.emissiveColor = C(1, 1, 1); cloudM.backFaceCulling = false; cloudM.disableDepthWrite = true;
    /* each cloud is a cluster of puffs; all puffs are instances of one plane (one draw call) */
    const puffSrc = BABYLON.MeshBuilder.CreatePlane('clSrc', { width: 2600, height: 1300 }, scene); puffSrc.material = cloudM; puffSrc.isVisible = false; puffSrc.isPickable = false; puffSrc.alwaysSelectAsActiveMesh = false;
    const PUFFS = [[0, 0, 0, 1], [950, 110, 420, 0.72], [-880, 50, -340, 0.78], [160, 390, -90, 0.62]];
    const clouds = [];
    for (let i = 0; i < 90; i++) {
      const s = 0.6 + geo.hash(i, 14);
      const puffs = PUFFS.map((o, j) => { const p = puffSrc.createInstance('cl' + i + '_' + j); p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL; p.isPickable = false; p.setEnabled(false);
        const k = 0.75 + geo.hash(i, 20 + j) * 0.5; p.scaling.setAll(s * o[3] * k); return { p, dx: o[0] * s * k, dy: o[1] * s * k, dz: o[2] * s * k }; });
      clouds.push({ puffs, on: false, x: (geo.hash(i, 11) - 0.5) * 60000, z: (geo.hash(i, 12) - 0.5) * 60000, y: geo.hash(i, 13) * 500, s });
    }
    const C0 = Math.cos(38.5 * D), drift = [0, 0];
    /* soft shadows of the same clouds, projected onto the terrain as a repeating light map */
    const shadowTex = new BABYLON.DynamicTexture('cloudShadow', { width: 512, height: 512 }, scene, true);
    shadowTex.coordinatesIndex = 1; shadowTex.wrapU = shadowTex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
    let shadowKey = '';
    function paintShadows(count, strength) {
      const key = count + '|' + strength; if (key === shadowKey) return; shadowKey = key;
      const g = shadowTex.getContext(); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < count; i++) {
        const c = clouds[i], frac = v => ((v % 1) + 1) % 1, r = 2000 * c.s / 60000 * 512, x0 = frac(c.x / 60000) * 512, y0 = (1 - frac(c.z / 60000)) * 512;
        for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
          const x = x0 + ox, y = y0 + oy; if (x < -r || x > 512 + r || y < -r || y > 512 + r) continue;
          const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(40,50,70,' + strength + ')'); gr.addColorStop(0.55, 'rgba(40,50,70,' + strength * 0.7 + ')'); gr.addColorStop(1, 'rgba(40,50,70,0)');
          g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
        }
      }
      shadowTex.update();
    }

    /* ---------- weather / time ---------- */
    const WX = { clear: { vis: 110000, cloud: 8, dim: 1, wind: 3, turb: 0.05, gust: 0.5, shear: 0 }, cloudy: { vis: 70000, cloud: 60, dim: 0.8, wind: 7, turb: 0.2, gust: 2, shear: 0 },
      rain: { vis: 18000, cloud: 90, dim: 0.55, wind: 9, turb: 0.35, gust: 3, shear: 0.25 }, snow: { vis: 9000, cloud: 90, dim: 0.7, wind: 6, turb: 0.25, gust: 2.5, shear: 0 },
      fog: { vis: 2500, cloud: 20, dim: 0.7, wind: 1, turb: 0, gust: 0, shear: 0 }, storm: { vis: 10000, cloud: 90, dim: 0.4, wind: 17, turb: 0.9, gust: 7, shear: 1 } };
    const WDIR = { clear: 260, cloudy: 290, rain: 210, snow: 340, fog: 90, storm: 240 };
    /* 'auto' walks through this sequence, a few minutes each */
    const AUTO = ['clear', 'cloudy', 'rain', 'storm', 'rain', 'cloudy', 'clear', 'fog', 'cloudy', 'snow', 'cloudy'];
    let autoI = 0, autoT = 0, windDir = 260;
    const cur = Object.assign({}, WX.clear);
    world.env = { mode: 'clear', weather: 'clear', hour: 11, windDir: 260, flash: 0 };
    world.weatherInfo = () => cur;
    world.surface = () => ({ rain: 'wet', storm: 'wet', snow: 'snow' }[world.env.weather] || 'dry');
    let skyKey = '';
    world.setEnvironment = function (mode, hour) {
      const was = world.env.mode; world.env.mode = mode; world.env.hour = hour;
      if (mode !== 'auto') world.env.weather = WX[mode] ? mode : 'clear';
      else if (was !== 'auto') { autoI = 0; autoT = 90; world.env.weather = 'clear'; }
    };
    /* jump straight to the chosen weather (start of a flight); otherwise it changes gradually */
    world.snapWeather = function () { Object.assign(cur, WX[world.env.weather]); windDir = WDIR[world.env.weather]; world.env.windDir = windDir; };
    function stepWeather(dt) {
      if (world.env.mode === 'auto' && (autoT -= dt) <= 0) {
        autoT = 150 + Math.random() * 120;
        do { autoI = (autoI + 1) % AUTO.length; } while (AUTO[autoI] === 'snow' && settings.season !== 'winter');
        world.env.weather = AUTO[autoI];
      }
      const target = WX[world.env.weather], k = 1 - Math.exp(-dt / 14);
      for (const key in target) cur[key] += (target[key] - cur[key]) * k;
      windDir = (windDir + (((WDIR[world.env.weather] - windDir + 540) % 360) - 180) * k + 360) % 360;
      world.env.windDir = Math.round(windDir) % 360;
    }
    function applySky(alt, agl) {
      const w = cur, h = world.env.hour;
      const elev = Math.sin((h - 6) / 12 * Math.PI), day = Math.max(0, Math.min(1, elev * 2.2 + 0.25)), dusk = Math.max(0, 1 - Math.abs(elev) * 3.5);
      const az = (h / 24) * Math.PI * 2;
      const dir = new BABYLON.Vector3(Math.sin(az) * Math.cos(elev * 1.2), Math.max(0.08, Math.abs(elev)), Math.cos(az) * Math.cos(elev * 1.2)).normalize();
      sun.direction = dir.scale(-1); world.sunDir = dir;
      disc.position = dir.scale(250000); disc.setEnabled(elev > -0.05 && w.dim > 0.75);
      const fl = world.env.flash;
      sun.intensity = (elev > 0 ? 0.15 + 0.52 * day : 0.1) * w.dim + fl;
      sun.diffuse = C(1, 0.92 - dusk * 0.3, 0.85 - dusk * 0.5);
      hemi.intensity = (0.2 + 0.36 * day) * (0.55 + 0.45 * w.dim) + fl * 0.6;
      hemi.groundColor = C(0.22, 0.19, 0.16); hemi.diffuse = C(0.75 + 0.2 * day, 0.82 + 0.15 * day, 1);
      const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
      let top = mix([4, 8, 22], [42, 102, 188], day), hor = mix([14, 22, 44], [170, 204, 232], day);
      hor = mix(hor, [240, 140, 80], dusk * 0.8); top = mix(top, [60, 60, 130], dusk * 0.5);
      if (w.dim < 0.85) { const g = [130 * day + 12, 138 * day + 14, 150 * day + 18]; top = mix(top, g, 1 - w.dim * w.dim); hor = mix(hor, g, 1 - w.dim * w.dim); }
      if (alt > 7000) top = mix(top, [8, 24, 70], Math.min(1, (alt - 7000) / 6000));
      const key = top.map(v => v | 0) + '|' + hor.map(v => v | 0);
      if (key !== skyKey) {
        skyKey = key; const g = skyTex.getContext(), gr = g.createLinearGradient(0, 0, 0, 256), rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
        gr.addColorStop(0, rgb(top)); gr.addColorStop(0.36, rgb(mix(top, hor, 0.55))); gr.addColorStop(0.5, rgb(hor)); gr.addColorStop(1, rgb(hor)); g.fillStyle = gr; g.fillRect(0, 0, 16, 256); skyTex.update(false); // sphere v=0 is the zenith
      }
      scene.fogColor = C(hor[0] / 255, hor[1] / 255, hor[2] / 255); scene.clearColor = new BABYLON.Color4(hor[0] / 255, hor[1] / 255, hor[2] / 255, 1);
      let vis = w.vis * (1 + Math.max(0, alt - 1500) / 4000 * (world.env.weather === 'clear' ? 1 : 0.3));
      if (world.env.weather === 'fog') vis += Math.min(1, Math.max(0, (agl - 500) / 300)) * Math.max(0, 30000 - vis); // fog lies in the valleys
      scene.fogDensity = 1.6 / vis;
      cloudM.emissiveColor = C((0.2 + 0.8 * day) * (0.4 + 0.6 * w.dim), (0.2 + 0.77 * day - dusk * 0.2) * (0.4 + 0.6 * w.dim), (0.25 + 0.75 * day - dusk * 0.35) * (0.45 + 0.55 * w.dim));
      world.night = day < 0.35;
      glowM.emissiveColor = world.night ? C(1, 0.82, 0.45) : C(0.18, 0.2, 0.26);
      const shade = world.quality !== 'low' && day > 0.5 && w.dim > 0.72 && w.cloud > 5;
      if (shade) paintShadows(cloudCount(), 0.5);
      world.cloudShadow = shade ? shadowTex : null;
    }

    const cloudCount = () => Math.round(cur.cloud * ({ low: 0.35, medium: 0.7, high: 1, ultra: 1 }[world.quality]));

    /* ---------- landing / taxi light: a real spot light, only needed in the dark ---------- */
    let spot = null;
    world.setLandingLight = function (o) {
      const want = !!world.night;
      if (!spot) {
        if (!want || !o) return;
        spot = new BABYLON.SpotLight('ldg', new BABYLON.Vector3(0, 0, 0), new BABYLON.Vector3(0, 0, 1), 0.6, 6, scene);
        spot.range = 1400; spot.diffuse = C(1, 0.96, 0.85); spot.specular = C(0, 0, 0);
      }
      if (spot.isEnabled() !== want) spot.setEnabled(want);
      spot.intensity = o && want ? (o.wide ? 1.4 : 2.8) : 0;
      if (!o || !want) return;
      const pitch = o.pitch - (o.wide ? 0.16 : 0.09), cp = Math.cos(pitch);
      spot.position.set(Math.sin(o.psi) * o.ahead, o.y, Math.cos(o.psi) * o.ahead);
      spot.direction.set(Math.sin(o.psi) * cp, Math.sin(pitch), Math.cos(o.psi) * cp);
      spot.angle = o.wide ? 1.5 : 0.6; spot.exponent = o.wide ? 2 : 8;
    };

    /* ---------- water (reservoirs and lakes, reflective) ---------- */
    const waterM = new BABYLON.StandardMaterial('water', scene);
    waterM.diffuseColor = C(0.06, 0.33, 0.43); waterM.specularColor = C(0.9, 0.9, 0.8); waterM.specularPower = 180; waterM.emissiveColor = C(0.02, 0.07, 0.1); waterM.backFaceCulling = false;
    const lakeMeshes = geo.lakes.map(l => {
      const pts = geo.meander(l.pts, l.w * 0.25, 500), o = pts[0], cos = Math.cos(o[0] * D), pos = [], nor = [], ind = [];
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = (b[1] - a[1]) * cos * geo.MLON, dz = (b[0] - a[0]) * geo.MLAT; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
        const x = (p[1] - o[1]) * geo.MLON * cos, z = (p[0] - o[0]) * geo.MLAT, w = l.w * (i === 0 || i === pts.length - 1 ? 0.7 : 1);
        pos.push(x - dz * w, l.level, z + dx * w, x + dz * w, l.level, z - dx * w); nor.push(0, 1, 0, 0, 1, 0);
        if (i) { const k = i * 2; ind.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      });
      const m = new BABYLON.Mesh(l.id, scene), vd = new BABYLON.VertexData(); vd.positions = pos; vd.normals = nor; vd.indices = ind; vd.applyToMesh(m); m.material = waterM; m.isPickable = false;
      return { m, lat: o[0], lon: o[1], cos };
    });

    /* ---------- reusable instanced props ---------- */
    function instanced(mesh, list, parent, material) {
      const buf = new Float32Array(list.length * 16), q = new BABYLON.Quaternion();
      list.forEach((o, i) => { BABYLON.Quaternion.RotationYawPitchRollToRef(o.r || 0, 0, 0, q); BABYLON.Matrix.Compose(new BABYLON.Vector3(o.sx || 1, o.sy || 1, o.sz || 1), q, new BABYLON.Vector3(o.x, o.y, o.z)).copyToArray(buf, i * 16); });
      mesh.material = material; mesh.parent = parent; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false;
      if (list.length) mesh.thinInstanceSetBuffer('matrix', buf, 16, true); else mesh.setEnabled(false);
      return mesh;
    }
    const box = (name, w, h, d) => BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    const cone = (name, d, h, t, top) => BABYLON.MeshBuilder.CreateCylinder(name, { diameterBottom: d, diameterTop: top || 0, height: h, tessellation: t }, scene);
    const glowM = emissive('winGlow', 0.2, 0.22, 0.28); glowM.backFaceCulling = false;

    function label(text, parent, y, color, width) {
      const t = new BABYLON.DynamicTexture('lbl', { width: 512, height: 96 }, scene, true), g = t.getContext();
      g.fillStyle = 'rgba(8,16,30,0.72)'; g.fillRect(0, 0, 512, 96); g.fillStyle = color || '#ffffff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50, 490); t.update();
      const m = new BABYLON.StandardMaterial('lblm', scene); m.emissiveTexture = t; m.disableLighting = true; m.backFaceCulling = false;
      const p = BABYLON.MeshBuilder.CreatePlane('lblp', { width: width || 300, height: (width || 300) * 96 / 512 }, scene); p.material = m; p.parent = parent; p.position.y = y; p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL; p.isPickable = false;
      return p;
    }

    /* ---------- landmarks (stylised): [x, z, radius kept free] relative to the town centre ---------- */
    const LANDMARKS = { dushanbe: [[200, 300, 50], [-160, 90, 60], [330, -190, 110]], khujand: [[-260, 340, 110]] };
    function buildCapital(root, at) {
      const gold = M('gold', 0.95, 0.72, 0.2, { emissiveColor: C(0.28, 0.2, 0.04), specularColor: C(0.9, 0.8, 0.4) }), stone = M('stone', 0.83, 0.79, 0.7), white = M('pWhite', 0.94, 0.93, 0.9);
      const put = (m, x, y, z, material) => { m.parent = root; m.position.set(x, y, z); m.material = material; m.isPickable = false; return m; };
      /* Ismoili Somoni monument */
      let p = at(-160, 90);
      put(box('base', 34, 3, 34), p.x, p.y + 1.5, p.z, stone);
      for (const s of [-1, 1]) put(box('arch', 3.5, 24, 6), p.x + s * 8, p.y + 15, p.z + 4, stone);
      put(box('arch', 20, 3, 6), p.x, p.y + 28.5, p.z + 4, stone); put(cone('crownG', 12, 5, 10, 3), p.x, p.y + 32.5, p.z + 4, gold);
      put(box('plinth', 6, 5, 6), p.x, p.y + 5.5, p.z - 2, stone); put(cone('statue', 3.2, 9, 8, 1.4), p.x, p.y + 12.5, p.z - 2, gold);
      put(BABYLON.MeshBuilder.CreateSphere('head', { diameter: 2.4, segments: 8 }, scene), p.x, p.y + 18, p.z - 2, gold);
      /* Palace of Nations */
      p = at(330, -190);
      put(box('palace', 150, 24, 56), p.x, p.y + 12, p.z, white); put(box('attic', 70, 10, 46), p.x, p.y + 29, p.z, white);
      for (let i = -8; i <= 8; i++) put(cone('col', 2.4, 22, 8, 2.4), p.x + i * 8.4, p.y + 11, p.z - 30, white);
      put(box('cornice', 156, 2.5, 64), p.x, p.y + 23.5, p.z, stone);
      put(BABYLON.MeshBuilder.CreateSphere('dome', { diameter: 46, slice: 0.5, segments: 16 }, scene), p.x, p.y + 34, p.z, gold);
      put(cone('spire', 1.6, 22, 6, 0.2), p.x, p.y + 67, p.z, gold);
    }
    function buildFortress(root, at) {
      const wall = M('fortW', 0.72, 0.58, 0.4), roof = M('fortR', 0.2, 0.42, 0.45), p = at(-260, 340);
      const put = (m, x, y, z, material) => { m.parent = root; m.position.set(p.x + x, p.y + y, p.z + z); m.material = material; m.isPickable = false; return m; };
      for (const s of [-1, 1]) { put(box('wall', 120, 11, 6), 0, 5.5, s * 55, wall); put(box('wall', 6, 11, 110), s * 60, 5.5, 0, wall);
        for (const q of [-1, 1]) { put(cone('ftower', 20, 18, 12, 16), s * 60, 9, q * 55, wall); put(cone('froof', 19, 7, 12), s * 60, 21.5, q * 55, roof); } }
      put(box('gate', 22, 17, 12), 0, 8.5, -55, wall); put(cone('groof', 17, 8, 4), 0, 21, -55, roof).rotation.y = Math.PI / 4;
    }

    /* ---------- villages along roads and rivers ---------- */
    function buildVillage(v) {
      const root = new BABYLON.TransformNode('village', scene), cos = Math.cos(v.lat * D);
      const at = h => ({ x: h.x, z: h.z, y: geo.height(v.lat + h.z / geo.MLAT, v.lon + h.x / (geo.MLON * cos)) });
      const walls = [], roofs = [], trees = [], windows = [];
      for (const h of F.terrain.villageLayout(v)) {
        const p = at(h);
        if (h.tree) { trees.push({ x: h.x, z: h.z, y: p.y + 4 * h.s, sx: h.s, sy: h.s, sz: h.s }); continue; }
        walls.push({ x: h.x, z: h.z, y: p.y + 1.9, sx: h.w, sz: 7, r: h.r }); roofs.push({ x: h.x, z: h.z, y: p.y + 5.1, sx: h.w * 0.73, sz: 5.4, r: h.r });
        if (h.lit) windows.push({ x: h.x, z: h.z, y: p.y + 2.1, sx: h.w + 0.15, sz: 7.15, sy: 1, r: h.r });
      }
      const pyr = cone('vroof', 1.41 * 1.04, 2.6, 4); pyr.rotation.y = Math.PI / 4; pyr.bakeCurrentTransformIntoVertices();
      instanced(box('vw', 1, 3.8, 1), walls, root, M('houseW', 0.86, 0.79, 0.68));
      instanced(pyr, roofs, root, M(v.roof ? 'vRoofG' : 'houseR', v.roof ? 0.3 : 0.62, v.roof ? 0.45 : 0.25, v.roof ? 0.4 : 0.18));
      instanced(box('vwin', 1, 1, 1), windows, root, glowM);
      instanced(cone('vtree', 4.5, 8, 6), trees, root, M('leaf', 0.2, 0.38, 0.16));
      return { root, lat: v.lat, lon: v.lon, cos };
    }

    /* ---------- towns ---------- */
    function buildTown(t) {
      const root = new BABYLON.TransformNode('town_' + t.id, scene), cos = Math.cos(t.lat * D);
      const dens = { low: 0.35, medium: 0.65, high: 1, ultra: 1.5 }[world.quality];
      const n = Math.round((60 + t.size * 80) * dens), rad = 400 + t.size * 420;
      const walls = [], roofs = [], blocks = [], windows = [], trees = [], trunks = [];
      const rnd = i => geo.hash((t.lat * 1000 + i) | 0, (t.lon * 1000 - i * 7) | 0);
      const at = (x, z) => ({ x, z, y: geo.height(t.lat + z / geo.MLAT, t.lon + x / (geo.MLON * cos)) });
      const marks = LANDMARKS[t.id] || [];
      const free = (x, z) => !geo.waterAt(t.lat + z / geo.MLAT, t.lon + x / (geo.MLON * cos)) && !marks.some(m => Math.hypot(x - m[0], z - m[1]) < m[2]);
      for (let i = 0; i < n; i++) {
        const a = rnd(i) * 6.283, r = Math.sqrt(rnd(i + 5000)) * rad;
        const x = Math.round(Math.cos(a) * r / 65) * 65 + 20, z = Math.round(Math.sin(a) * r / 65) * 65 + 20;
        if (!free(x, z)) continue;
        const p = at(x, z), tall = t.size >= 4 && r < rad * 0.45 && rnd(i + 9) > 0.45;
        if (tall) { const h = 16 + rnd(i + 3) * (t.size === 5 ? 45 : 24); blocks.push({ x, z, y: p.y + h / 2, sy: h, sx: 24, sz: 16 }); for (let fy = 4; fy < h; fy += 5) windows.push({ x, z, y: p.y + fy, sx: 24.2, sz: 16.2, sy: 1.3 }); }
        else { const w = 9 + rnd(i + 2) * 9, rot = rnd(i + 4) > 0.5 ? 1.571 : 0; walls.push({ x, z, y: p.y + 2.2, sx: w, sz: 8, r: rot }); roofs.push({ x, z, y: p.y + 5.7, sx: w * 0.73, sz: 6, r: rot }); if (rnd(i + 8) > 0.7) windows.push({ x, z, y: p.y + 2.3, sx: w + 0.15, sz: 8.15, sy: 1.1, r: rot }); }
      }
      for (let i = 0; i < n * 1.6; i++) {
        const a = rnd(i + 100) * 6.283, r = Math.sqrt(rnd(i + 200)) * rad * 1.5, x = Math.cos(a) * r + 11, z = Math.sin(a) * r - 9;
        if (!free(x, z)) continue;
        const p = at(x, z), s = 0.7 + rnd(i + 300);
        trees.push({ x, z, y: p.y + 5 * s, sx: s, sy: s, sz: s }); trunks.push({ x, z, y: p.y + s, sx: s, sy: s, sz: s });
      }
      const pyr = cone('roof', 1.41 * 1.04, 2.6, 4); pyr.rotation.y = Math.PI / 4; pyr.bakeCurrentTransformIntoVertices();
      instanced(box('w', 1, 4.4, 1), walls, root, M('houseW', 0.86, 0.79, 0.68));
      instanced(pyr, roofs, root, M('houseR', 0.62, 0.25, 0.18));
      instanced(box('b', 1, 1, 1), blocks, root, M('blockW', 0.82, 0.8, 0.76));
      instanced(box('win', 1, 1, 1), windows, root, glowM);
      instanced(cone('crown', 6, 8, 7), trees, root, M('leaf', 0.2, 0.38, 0.16));
      instanced(cone('trunk', 0.8, 2.4, 5, 0.7), trunks, root, M('trunk', 0.33, 0.22, 0.14));
      if (t.id === 'dushanbe') { const p = at(200, 300); const pole = cone('pole', 4, 165, 8, 2); pole.parent = root; pole.position.set(p.x, p.y + 82, p.z); pole.material = M('steel', 0.8, 0.8, 0.83);
        const cols = [['fr', 0.8, 0.05, 0.1, 6], ['fw', 0.95, 0.95, 0.95, 0], ['fg', 0, 0.45, 0.2, -6]]; for (const [nm, r, g, b, dy] of cols) { const s = box(nm, 40, 6, 0.6); s.parent = root; s.position.set(p.x + 21, p.y + 156 + dy, p.z); s.material = M(nm, r, g, b, { emissiveColor: C(r * 0.3, g * 0.3, b * 0.3) }); } }
      if (t.id === 'dushanbe') buildCapital(root, at);
      if (t.id === 'khujand') buildFortress(root, at);
      label(t.name[F.lang], root, at(0, 0).y + 190 + t.size * 20, '#ffffff', 220 + t.size * 40);
      return { root, lat: t.lat, lon: t.lon, cos };
    }

    /* ---------- landmarks: Norak dam and bridges ---------- */
    function buildDam() {
      const lat = 38.3735, lon = 69.3505, root = new BABYLON.TransformNode('dam', scene), cos = Math.cos(lat * D);
      const up = geo.lakes[0].pts[1], hdg = geo.bearing(lat, lon, up[0], up[1]);
      const h = 300, wT = 30, wB = 620, len = 2400;
      const prof = [[-wB / 2, 915 - h], [-wT / 2, 918], [wT / 2, 918], [wB / 2, 915 - h]];
      const pos = [], ind = [], nor = [];
      for (const x of [-len / 2, len / 2]) prof.forEach(([z, y]) => pos.push(x, y, z));
      const quad = (a, b, c, d) => ind.push(a, b, c, a, c, d); quad(0, 1, 5, 4); quad(1, 2, 6, 5); quad(2, 3, 7, 6);
      BABYLON.VertexData.ComputeNormals(pos, ind, nor);
      const m = new BABYLON.Mesh('damM', scene), vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = ind; vd.normals = nor; vd.applyToMesh(m); m.material = M('damC', 0.55, 0.5, 0.43); m.parent = root; m.rotation.y = hdg * D;
      label(F.lang === 'en' ? 'Norak Dam · 300 m' : 'Сарбанди Норак · 300 м', root, 1150, '#7fe3ff', 420);
      return { root, lat, lon, cos };
    }
    function buildBridge(b) {
      const root = new BABYLON.TransformNode('bridge', scene), cos = Math.cos(b.lat * D);
      const g = geo.height(b.lat, b.lon), rot = b.hdg * D, inner = new BABYLON.TransformNode('bi', scene); inner.parent = root; inner.rotation.y = rot;
      const L = Math.min(420, b.len + 80);
      const deck = box('deck', 11, 1.6, L); deck.parent = inner; deck.position.y = g + 12; deck.material = M('deck', 0.55, 0.55, 0.57);
      for (let z = -L / 2 + 20; z <= L / 2 - 20; z += 55) { const p = box('pier', 7, 14, 3); p.parent = inner; p.position.set(0, g + 5, z); p.material = M('pier', 0.7, 0.68, 0.63); }
      for (const s of [-1, 1]) { const r = box('rail', 0.5, 1.2, L); r.parent = inner; r.position.set(s * 5.3, g + 13.4, 0); r.material = M('rail', 0.75, 0.2, 0.15); }
      return { root, lat: b.lat, lon: b.lon, cos };
    }

    /* ---------- airports ---------- */
    function runwayTexture(a, end) {
      const t = new BABYLON.DynamicTexture('rw' + a.id, { width: 128, height: 2048 }, scene, true), g = t.getContext();
      const fict = a.type === 'fiction', ppm = 2048 / a.len; // pixels per metre along the runway
      g.fillStyle = fict ? '#5e584a' : '#33353a'; g.fillRect(0, 0, 128, 2048);
      for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${geo.hash(i, 1) > 0.5 ? '255,255,255' : '0,0,0'},0.07)`; g.fillRect(geo.hash(i, 2) * 128, geo.hash(i, 3) * 2048, 4, 7); }
      g.fillStyle = '#e9e9e4';
      g.fillRect(5, 0, 3, 2048); g.fillRect(120, 0, 3, 2048); // edge lines
      for (let d = 120; d < a.len - 140; d += 50) g.fillRect(62, d * ppm, 4, 30 * ppm); // centre line
      const hdgs = [end, (end + 180) % 360];
      for (let s = 0; s < 2; s++) {
        g.save(); if (s === 1) { g.translate(128, 2048); g.rotate(Math.PI); } // bottom of canvas = threshold for first direction
        const bar = (x, w, d, len) => g.fillRect(x, 2048 - (d + len) * ppm, w, len * ppm); // d = metres from this threshold
        for (let i = 0; i < 6; i++) { bar(13 + i * 7.6, 4.5, 8, 30); bar(70 + i * 7.6, 4.5, 8, 30); } // threshold "piano keys"
        g.font = 'bold 46px sans-serif'; g.textAlign = 'center'; g.fillText(String(Math.round(hdgs[s] / 10) || 36).padStart(2, '0'), 64, 2048 - 48 * ppm);
        if (!fict) {
          const far = a.len / 2 - 60;
          for (const [d, n] of [[150, 3], [300, 3], [600, 2], [750, 2], [900, 1]]) if (d < far) for (let i = 0; i < n; i++) { bar(40 - i * 8, 5, d, 23); bar(83 + i * 8, 5, d, 23); } // touchdown zone
          if (400 < far) { bar(24, 18, 400, 50); bar(86, 18, 400, 50); } // aiming point
        }
        g.restore();
      }
      t.update(); t.anisotropicFilteringLevel = 16; return t;
    }
    /* distance-remaining board: two faces, each readable from its own direction */
    function signMaterial(text) {
      const key = 'sign' + text; if (mats[key]) return mats[key];
      const t = new BABYLON.DynamicTexture(key, { width: 128, height: 64 }, scene, true), g = t.getContext();
      g.fillStyle = '#101010'; g.fillRect(0, 0, 128, 64); g.strokeStyle = '#f0f0f0'; g.lineWidth = 4; g.strokeRect(3, 3, 122, 58);
      g.fillStyle = '#ffffff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 35); t.update();
      const m = new BABYLON.StandardMaterial(key, scene); m.emissiveTexture = t; m.disableLighting = true; return (mats[key] = m);
    }
    function buildAirport(a) {
      const root = new BABYLON.TransformNode('ap_' + a.id, scene), cos = Math.cos(a.lat * D);
      const inner = new BABYLON.TransformNode('api', scene); inner.parent = root; inner.rotation.y = a.hdg * D; inner.position.y = a.elev;
      const full = a.type === 'real' || a.type === 'intl', L = a.len, W = a.width;
      const flat = (name, w, d, x, z, y, material) => { const m = BABYLON.MeshBuilder.CreateGround(name, { width: w, height: d }, scene); m.parent = inner; m.position.set(x, y, z); m.material = material; m.receiveShadows = true; return m; };
      const rwm = new BABYLON.StandardMaterial('rwm' + a.id, scene); rwm.diffuseTexture = runwayTexture(a, a.hdg); rwm.specularColor = C(0, 0, 0); rwm.backFaceCulling = false; rwm.zOffset = -4;
      flat('rwy', W, L, 0, 0, 0.25, rwm);
      const asphalt = M('asphalt', 0.27, 0.28, 0.3, { zOffset: -3 }), yellow = emissive('yellowP', 0.85, 0.7, 0.1), concrete = M('concrete', 0.56, 0.56, 0.55, { zOffset: -2 });
      const hangM = M('hangar', 0.55, 0.62, 0.7), white = M('tWhite', 0.9, 0.9, 0.88), red = M('tRed', 0.78, 0.15, 0.12), glass = M('tGlass', 0.15, 0.35, 0.5, { emissiveColor: C(0.08, 0.16, 0.24), specularColor: C(0.8, 0.8, 0.8) });
      const put = (mesh, x, y, z, material) => { mesh.parent = inner; mesh.position.set(x, y, z); mesh.material = material; return mesh; };
      if (a.type !== 'fiction') {
        flat('twy', 23, L * 0.8, 142, 0, 0.18, asphalt); flat('tline', 0.6, L * 0.8, 142, 0, 0.3, yellow);
        for (const z of [-L * 0.4, 0, L * 0.4]) { flat('conn', 142 - W / 2, 23, (142 + W / 2) / 2, z, 0.2, asphalt); flat('cline', 142 - W / 2, 0.6, (142 + W / 2) / 2, z, 0.32, yellow); }
        flat('apron', 150, full ? 440 : 160, 230, 0, 0.14, concrete);
        /* terminal with glazed front */
        const tl = full ? 190 : 45, th = full ? 16 : 7;
        put(box('term', 36, th, tl), 326, th / 2, 0, white); put(box('glass', 0.6, th * 0.55, tl * 0.96), 307.7, th * 0.45, 0, glass); put(box('lit', 0.8, 1.2, tl * 0.96), 307.6, th * 0.45, 0, glowM); put(box('roofT', 42, 1.2, tl + 6), 326, th + 0.6, 0, hangM);
        label((a.iata !== '—' ? a.iata + ' · ' : '') + a.name[F.lang], inner, full ? 75 : 40, '#ffd86b', full ? 260 : 160).position.x = 326;
        /* tower */
        const tx = 330, tz = (full ? 190 : 80), tH = full ? 38 : 16;
        put(cone('tower', 9, tH, 10, 6), tx, tH / 2, tz, white); put(cone('cab', 9, 6, 8, 13), tx, tH + 3, tz, glass); put(cone('cabroof', 14, 1.5, 8, 9), tx, tH + 6.7, tz, red);
        /* stands, lead-in lines and boarding gates */
        for (const z of full ? [-140, -50, 50, 140] : [-30, 40]) {
          flat('lead', 60, 0.6, 232, z, 0.34, yellow); flat('stop', 0.8, 12, 204, z, 0.34, yellow);
          if (full) { put(box('walk', 23, 2.6, 3), 296, 3.85, z + 24, hangM); put(cone('rotunda', 4.8, 3, 14, 4.8), 284, 3.85, z + 24, white); put(box('stub', 7, 2.4, 2.6), 280, 3.8, z + 24, white); put(box('leg', 1.4, 2.6, 1.4), 284, 1.3, z + 24, concrete); }
        }
        /* hangars */
        for (let i = 0; i < (full ? 3 : 1); i++) {
          const z = -(full ? 290 : 130) - i * 75;
          put(box('hangar', 55, 14, 60), 300, 7, z, hangM);
          const vault = cone('vault', 55, 60, 20, 55); vault.rotation.x = Math.PI / 2; vault.scaling.z = 0.35; put(vault, 300, 14, z, hangM);
          put(box('hdoor', 0.6, 12, 46), 272.3, 6, z, M('hdoor', 0.25, 0.28, 0.33));
        }
        /* fuel farm */
        for (let i = 0; i < 3; i++) { put(cone('tank', 16, 11, 18, 16), 300, 5.5, (full ? 260 : 110) + i * 22, white); put(cone('band', 16.3, 1.4, 18, 16.3), 300, 9, (full ? 260 : 110) + i * 22, red); }
        /* ground service vehicles */
        const veh = (x, z, material, big) => { const n = new BABYLON.TransformNode('veh', scene); n.parent = inner; n.position.set(x, 0, z);
          const b = box('vb', big ? 7 : 4, big ? 2.4 : 1.6, 2.6); b.parent = n; b.position.y = 1.6; b.material = material; const c = box('vc', 2, 1.8, 2.5); c.parent = n; c.position.set(big ? 4.6 : 2.6, 1.5, 0); c.material = white; return n; };
        const orange = M('orange', 0.95, 0.5, 0.05), blue = M('vblue', 0.1, 0.3, 0.7);
        veh(190, 75, orange, true); veh(200, -95, blue, false); if (full) { veh(215, 165, red, true); veh(185, -170, orange, false); }
        root.tug = veh(175, 0, M('vy', 0.9, 0.75, 0.05), false);
      } else {
        label((F.lang === 'en' ? 'FICTIONAL · ' : F.lang === 'ru' ? 'ВЫМЫШЛЕННАЯ · ' : 'ХАЁЛӢ · ') + a.name[F.lang], inner, 45, '#ff9f6b', 260).position.x = 70;
        put(cone('sock', 0.4, 7, 6, 0.4), 45, 3.5, -L / 2 + 100, M('tWhite', 0.9, 0.9, 0.88)); const s = cone('sockc', 1.6, 4, 8, 0.4); s.rotation.z = Math.PI / 2; put(s, 47, 7, -L / 2 + 100, M('orange', 0.95, 0.5, 0.05));
      }
      /* lights */
      const edge = [], thrG = [], thrR = [], appr = [];
      for (let z = -L / 2; z <= L / 2 + 1; z += 60) for (const s of [-1, 1]) edge.push({ x: s * (W / 2 + 2), y: 0.6, z });
      for (let x = -W / 2; x <= W / 2; x += W / 8) { thrG.push({ x, y: 0.6, z: -L / 2 - 2 }); thrR.push({ x, y: 0.6, z: L / 2 + 2 }); }
      if (full) for (let d = 60; d <= 600; d += 60) for (const x of [-8, 0, 8]) { appr.push({ x, y: 0.8, z: -L / 2 - d }); appr.push({ x, y: 0.8, z: L / 2 + d }); }
      if (a.type !== 'fiction') {
        for (let d = 300; d < L - 100; d += 300) { // metres left to the far end
          const z = -L / 2 + d, x = -(W / 2 + 16);
          for (const [turn, left, dz] of [[0, L - d, -0.06], [Math.PI, d, 0.06]]) {
            const p = BABYLON.MeshBuilder.CreatePlane('dsign', { width: 3.6, height: 1.8 }, scene); put(p, x, 1.7, z + dz, signMaterial(String(Math.round(left / 100) * 100))); p.rotation.y = turn; p.isPickable = false;
          }
        }
        const centre = [], blue = [], green = [];
        if (full) for (let z = -L / 2 + 30; z < L / 2; z += 30) centre.push({ x: 0, y: 0.35, z });
        for (let z = -L * 0.4; z <= L * 0.4 + 1; z += 60) { blue.push({ x: 155.5, y: 0.5, z }); if (Math.abs(z + L * 0.4) > 20 && Math.abs(z) > 20 && Math.abs(z - L * 0.4) > 20) blue.push({ x: 128.5, y: 0.5, z }); }
        for (let z = -L * 0.4; z <= L * 0.4; z += 30) green.push({ x: 142, y: 0.4, z });
        instanced(box('lc', 0.45, 0.25, 0.9), centre, inner, emissive('lc', 0.95, 0.97, 1));
        instanced(box('lb', 0.6, 0.6, 0.6), blue, inner, emissive('lb', 0.15, 0.35, 1));
        instanced(box('ltg', 0.4, 0.2, 0.8), green, inner, emissive('ltg', 0.1, 0.9, 0.35));
      }
      instanced(box('le', 0.8, 0.8, 0.8), edge, inner, emissive('lw', 1, 0.95, 0.75));
      instanced(box('lg', 1, 0.8, 0.8), thrG, inner, emissive('lg', 0.1, 1, 0.3));
      instanced(box('lr', 1, 0.8, 0.8), thrR, inner, emissive('lr', 1, 0.12, 0.08));
      instanced(box('la', 1, 0.7, 1), appr, inner, emissive('la', 1, 1, 1));
      /* PAPI: two sets of four lamps, colour follows the viewer's glide angle */
      const papi = [];
      for (const dirn of [1, -1]) { const set = []; for (let i = 0; i < 4; i++) { const m = new BABYLON.StandardMaterial('papi', scene); m.disableLighting = true; const l = put(box('papiL', 2.2, 1.2, 1.2), dirn * -(W / 2 + 10 + i * 7), 0.9, dirn * (-L / 2 + 300), m); set.push(l); } papi.push({ set, dirn }); }
      return { root, lat: a.lat, lon: a.lon, cos, a, papi, tug: root.tug };
    }

    /* ---------- streaming of nearby objects ---------- */
    const live = new Map();
    function refreshObjects(lat, lon) {
      const want = new Map();
      const near = (o, km) => Math.abs(o.lat - lat) < km / 111 && Math.abs(o.lon - lon) < km / 85;
      const far = { low: 14, medium: 20, high: 28, ultra: 40 }[world.quality];
      for (const t of geo.places) if (near(t, far)) want.set('t' + t.id, () => buildTown(t));
      for (const a of geo.airports) if (near(a, 30)) want.set('a' + a.id, () => buildAirport(a));
      F.terrain.vectors().bridges.forEach((b, i) => { if (near(b, 12)) want.set('b' + i, () => buildBridge(b)); });
      if (near({ lat: 38.37, lon: 69.35 }, 60)) want.set('dam', buildDam);
      const vr = { low: 4, medium: 7, high: 10, ultra: 14 }[world.quality];
      F.terrain.vectors().villages.forEach((v, i) => { if (near(v, vr)) want.set('v' + i, () => buildVillage(v)); });
      for (const [k, o] of live) if (!want.has(k)) { disposeNode(o.root); live.delete(k); }
      for (const [k, make] of want) if (!live.has(k)) { live.set(k, make()); break; } // one per call keeps frames smooth
    }
    world.resetObjects = function () { for (const [, o] of live) disposeNode(o.root); live.clear(); };
    let tick = 0;
    world.update = function (lat, lon, alt, agl, dt, t, wind) {
      const cos = Math.cos(lat * D), place = (node, o) => { node.position.x = (o.lon - lon) * geo.MLON * cos; node.position.z = (o.lat - lat) * geo.MLAT; };
      stepWeather(dt);
      if (tick++ % 3 === 0) refreshObjects(lat, lon);
      if (tick % 4 === 1) applySky(alt, agl);
      if (world.sunDir) sun.position.set(world.sunDir.x * 400, alt + world.sunDir.y * 400, world.sunDir.z * 400);
      world.env.flash = world.env.weather === 'storm' && Math.random() < 0.006 ? 2.2 : world.env.flash * 0.8;
      for (const [, o] of live) {
        place(o.root, o); o.root.scaling.x = cos / o.cos;
        if (o.tug) o.tug.position.z = Math.sin(t * 0.18) * 190;
        if (o.papi) {
          for (const p of o.papi) {
            const c = geo.rwyCoords(o.a, lat, lon), dist = p.dirn * (-c.along) - o.a.len / 2 + 300;
            const ang = Math.atan2(alt - o.a.elev, Math.max(1, dist)) / D;
            p.set.forEach((l, i) => { const white = ang > 2.5 + i * 0.33; l.material.emissiveColor = white ? C(1, 1, 1) : C(1, 0.08, 0.05); });
          }
        }
      }
      for (const l of lakeMeshes) { l.m.position.x = (l.lon - lon) * geo.MLON * cos; l.m.position.z = (l.lat - lat) * geo.MLAT; l.m.scaling.x = cos / l.cos; }
      const count = cloudCount(), base = 5200 - Math.max(0, Math.min(1, (cur.cloud - 8) / 50)) * 1900;
      const ax = lon * geo.MLON * C0, az = lat * geo.MLAT, wrap = v => ((v % 60000) + 90000) % 60000 - 30000;
      drift[0] = (drift[0] + dt * wind[0]) % 60000; drift[1] = (drift[1] + dt * wind[1]) % 60000;
      clouds.forEach((c, i) => {
        const on = i < count; if (c.on !== on) { c.on = on; for (const q of c.puffs) q.p.setEnabled(on); }
        if (!on) return;
        const x = wrap(c.x - ax + drift[0]), z = wrap(c.z - az + drift[1]);
        for (const q of c.puffs) q.p.position.set(x + q.dx, base + c.y + q.dy, z + q.dz);
      });
      shadowTex.uOffset = -drift[0] / 60000; shadowTex.vOffset = -drift[1] / 60000;
    };
    world.setQuality(settings.quality);
    world.setEnvironment(settings.weather, settings.hour);
    world.snapWeather();
    window.addEventListener('resize', () => engine.resize());
    return world;
  };
})();
