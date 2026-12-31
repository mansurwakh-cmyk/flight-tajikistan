/* citybuild.js — real building footprints of the cities, streamed around the aircraft.
   One thin-instanced mesh per building type, so a whole neighbourhood costs a handful of draw calls. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo;
  const CELL = 500; // metres
  const REACH = { low: 1100, medium: 1900, high: 3000, ultra: 4500 };
  const LIMIT = { low: 2500, medium: 6000, high: 11000, ultra: 20000 };

  /* kinds as written by tools/geodata.js: 0 house, 1 apartments, 2 shop/office/hotel, 3 industrial, 4 public, 5 worship */
  const STYLE = [
    { wall: '#d9c9ac', win: '#4a5560', floors: 1, cols: 3 },
    { wall: '#cfc9bd', win: '#3b4c60', floors: 5, cols: 6 },
    { wall: '#9fb4c6', win: '#27425f', floors: 4, cols: 8 },
    { wall: '#b5b4ae', win: '#6b6f72', floors: 1, cols: 4 },
    { wall: '#e2d5bd', win: '#43566b', floors: 3, cols: 7 },
    { wall: '#e9e2d0', win: '#2f7d86', floors: 2, cols: 4 }
  ];

  function texture(scene, name, s, lit) {
    const t = new BABYLON.DynamicTexture(name, { width: 128, height: 128 }, scene, true), g = t.getContext();
    g.fillStyle = lit ? '#000' : s.wall; g.fillRect(0, 0, 128, 128);
    const ch = 128 / s.floors, cw = 128 / s.cols;
    for (let y = 0; y < s.floors; y++) for (let x = 0; x < s.cols; x++) {
      if (lit && geo.hash(x * 7 + s.cols, y * 13 + s.floors) > 0.45) continue;
      g.fillStyle = lit ? '#ffd58a' : s.win; g.fillRect(x * cw + cw * 0.22, y * ch + ch * 0.25, cw * 0.56, ch * 0.45);
    }
    t.update(); return t;
  }

  F.citybuild = function ({ scene, world, instancedRaw }) {
    const mats = STYLE.map((s, k) => {
      const m = new BABYLON.StandardMaterial('city' + k, scene);
      m.diffuseTexture = texture(scene, 'cityD' + k, s, false); m.emissiveTexture = texture(scene, 'cityE' + k, s, true);
      m.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05); m.emissiveColor = new BABYLON.Color3(0, 0, 0);
      return m;
    });
    const roofM = new BABYLON.StandardMaterial('cityRoof', scene); roofM.diffuseColor = new BABYLON.Color3(0.55, 0.24, 0.17); roofM.specularColor = new BABYLON.Color3(0, 0, 0);

    function build(city) {
      const root = new BABYLON.TransformNode('city_' + city.id, scene), cos = Math.cos(city.lat * geo.D2R);
      let data = null, cells = null, ground = null, meshes = [], last = null, dead = false;
      F.worlddata.city(city).then(b => {
        if (!b || dead) return;
        data = b; ground = new Float32Array(b.n).fill(NaN); cells = new Map();
        for (let i = 0; i < b.n; i++) { const key = Math.floor(b.x[i] / CELL) + ',' + Math.floor(b.z[i] / CELL); let l = cells.get(key); if (!l) cells.set(key, l = []); l.push(i); }
        api.count = b.n;
      });
      const groundAt = i => { if (Number.isNaN(ground[i])) ground[i] = geo.height(city.lat + data.z[i] / geo.MLAT, city.lon + data.x[i] / (geo.MLON * cos)); return ground[i]; };

      function rebuild(px, pz, reach, max) {
        for (const m of meshes) m.dispose(); meshes = [];
        const near = [];
        for (let i = Math.floor((px - reach) / CELL); i <= Math.floor((px + reach) / CELL); i++)
          for (let j = Math.floor((pz - reach) / CELL); j <= Math.floor((pz + reach) / CELL); j++) {
            const d = Math.hypot((i + 0.5) * CELL - px, (j + 0.5) * CELL - pz);
            if (d < reach + CELL * 0.7 && cells.has(i + ',' + j)) near.push([d, cells.get(i + ',' + j)]);
          }
        near.sort((a, b) => a[0] - b[0]); // nearest first, so the limit drops the far ones
        const lists = STYLE.map(() => []), roofs = [];
        let n = 0;
        for (const [, ids] of near) {
          for (const i of ids) {
            if (n >= max) break; n++;
            const k = Math.min(5, data.k[i]), w = data.w[i], d = data.d[i], h = data.h[i], y = groundAt(i), r = -data.a[i] / 255 * Math.PI;
            lists[k].push({ x: data.x[i], z: data.z[i], y: y + h / 2 - 0.5, sx: w, sy: h + 1, sz: d, r });
            if (k === 0) roofs.push({ x: data.x[i], z: data.z[i], y: y + h + 0.9, sx: w * 0.74, sy: 1, sz: d * 0.74, r });
          }
          if (n >= max) break;
        }
        lists.forEach((list, k) => { if (list.length) meshes.push(instancedRaw(BABYLON.MeshBuilder.CreateBox('b' + k, { size: 1 }, scene), list, root, mats[k])); });
        if (roofs.length) {
          const pyr = BABYLON.MeshBuilder.CreateCylinder('broof', { diameterBottom: 1.41, diameterTop: 0, height: 2, tessellation: 4 }, scene);
          pyr.rotation.y = Math.PI / 4; pyr.bakeCurrentTransformIntoVertices(); meshes.push(instancedRaw(pyr, roofs, root, roofM));
        }
        api.shown = n;
      }

      const api = {
        root, lat: city.lat, lon: city.lon, cos, count: 0, shown: 0,
        refresh(lat, lon, agl) {
          if (!data) return;
          const px = geo.wrap180(lon - city.lon) * geo.MLON * cos, pz = (lat - city.lat) * geo.MLAT, q = world.quality;
          const reach = REACH[q] * (1 + Math.min(1, Math.max(0, agl) / 900));
          if (last && Math.hypot(px - last.px, pz - last.pz) < reach * 0.18 && Math.abs(reach - last.reach) < reach * 0.2 && q === last.q) return;
          last = { px, pz, reach, q };
          rebuild(px, pz, reach, LIMIT[q]);
        },
        dispose() { dead = true; for (const m of meshes) m.dispose(); meshes = []; }
      };
      return api;
    }

    return {
      build,
      /* night: the windows light up */
      setNight(k) { for (const m of mats) m.emissiveColor.set(k, k, k); }
    };
  };
})();
