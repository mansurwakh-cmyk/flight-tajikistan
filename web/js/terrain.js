/* terrain.js — streaming quadtree terrain; each tile gets a painted texture (fields, rivers, roads, towns). */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, D = geo.D2R;
  const S0 = 1.28, RATIO = 1.28, N = 32, MAXL = 6, C0 = Math.cos(38.5 * D);
  const Q = { low: { k: 1.15, tex: 128, roots: 1 }, medium: { k: 1.5, tex: 256, roots: 2 }, high: { k: 1.9, tex: 256, roots: 2 }, ultra: { k: 2.3, tex: 512, roots: 3 } };

  /* precomputed natural-looking vector features */
  let vectors = null;
  /* surveyed vectors (OpenStreetMap): rivers, roads, bridges and every village of the country */
  function realVectors() {
    const rw = geo.real;
    for (const r of rw.rivers) r.hw = r.w * 1.6;
    const bridges = [];
    for (const r of rw.roads) if (r.b && r.c <= 2) {
      const a = r.pts[0], b = r.pts[r.pts.length - 1], len = geo.haversine(a[0], a[1], b[0], b[1]);
      const lat = (a[0] + b[0]) / 2, lon = (a[1] + b[1]) / 2;
      if (len > 40 && len < 700 && !bridges.some(x => geo.haversine(x.lat, x.lon, lat, lon) < 400)) bridges.push({ lat, lon, hdg: geo.bearing(a[0], a[1], b[0], b[1]), len });
    }
    const surveyedCity = (lat, lon) => rw.cities.some(c => !c.pack && c.count > 500 && geo.haversine(lat, lon, c.lat, c.lon) < c.km * 700);
    const villages = rw.places.filter(p => p.kind >= 1 && !surveyedCity(p.lat, p.lon) && geo.buildingsNear(p.lat, p.lon, 450) < 8).map((p, i) => ({
      lat: p.lat, lon: p.lon, n: Math.max(8, Math.min(40, Math.round(p.pop / 120) || (p.kind === 3 ? 9 : p.kind === 2 ? 18 : 30))), roof: geo.hash(i, 77) > 0.6, name: p.name
    }));
    return { rivers: rw.rivers, roads: rw.roads, bridges, villages, real: true };
  }
  function prepVectors() {
    if (vectors && (!geo.real.loaded || vectors.real)) return vectors;
    if (geo.real.loaded) return (vectors = realVectors());
    const mk = (pts, extra) => { const la = pts.map(p => p[0]), lo = pts.map(p => p[1]); return Object.assign({ pts, box: [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)] }, extra); };
    const rivers = geo.rivers.filter(r => r.draw > 0).map(r => mk(geo.meander(r.pts, Math.min(r.w * 0.45, 600), 900), { w: r.draw, id: r.id }));
    const roads = geo.roads.map(r => mk(geo.meander(r, 350, 1500)));
    const bridges = [];
    const X = (a, b, c, d) => { const den = (b[1] - a[1]) * (d[0] - c[0]) - (b[0] - a[0]) * (d[1] - c[1]); if (!den) return null;
      const t = ((c[1] - a[1]) * (d[0] - c[0]) - (c[0] - a[0]) * (d[1] - c[1])) / den, u = ((c[1] - a[1]) * (b[0] - a[0]) - (c[0] - a[0]) * (b[1] - a[1])) / den;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] : null; };
    for (const rd of roads) for (let i = 0; i < rd.pts.length - 1; i++) for (const rv of rivers) for (let j = 0; j < rv.pts.length - 1; j++) {
      const p = X(rd.pts[i], rd.pts[i + 1], rv.pts[j], rv.pts[j + 1]);
      if (p && !bridges.some(b => geo.haversine(b.lat, b.lon, p[0], p[1]) < 1500)) bridges.push({ lat: p[0], lon: p[1], hdg: geo.bearing(rd.pts[i][0], rd.pts[i][1], rd.pts[i + 1][0], rd.pts[i + 1][1]), len: rv.w * 2 + 60 });
    }
    /* villages: beside the roads every few kilometres and along the big farming valleys */
    const villages = [];
    const clear = (lat, lon) => !geo.waterAt(lat, lon) && geo.height(lat, lon) < 3700 && !geo.places.some(p => geo.haversine(lat, lon, p.lat, p.lon) < 3800)
      && !geo.airports.some(a => geo.haversine(lat, lon, a.lat, a.lon) < 3500) && !villages.some(v => geo.haversine(lat, lon, v.lat, v.lon) < 2200);
    const along = (pts, every, off, spread, seed) => {
      let acc = every * 0.5;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1]; acc += geo.haversine(a[0], a[1], b[0], b[1]); if (acc < every) continue; acc = 0;
        const k = geo.hash(i, seed), p = geo.offset(a[0], a[1], geo.bearing(a[0], a[1], b[0], b[1]) + (geo.hash(i, seed + 1) > 0.5 ? 90 : -90), off + k * spread);
        if (clear(p.lat, p.lon)) villages.push({ lat: p.lat, lon: p.lon, n: 10 + (geo.hash(i, seed + 2) * 16 | 0), roof: geo.hash(i, seed + 3) > 0.6 });
      }
    };
    roads.forEach((r, n) => along(r.pts, 5200, 170, 220, 40 + n));
    rivers.filter(r => ['vakhsh2', 'kofar', 'hisor', 'kyzylsu', 'zeravshan', 'syr', 'yovon'].includes(r.id)).forEach((r, n) => along(r.pts, 7500, r.w + 900, 1200, 140 + n));
    return (vectors = { rivers, roads, bridges, villages });
  }

  /* houses and trees of one village as metre offsets from its centre; shared by the ground painting and the 3D models */
  function villageLayout(v) {
    const out = [], sx = (v.lat * 1e4) | 0, sy = (v.lon * 1e4) | 0;
    for (let i = 0; i < v.n * 2; i++) {
      const a = geo.hash(sx + i, sy) * 6.283, r = Math.sqrt(geo.hash(sx, sy + i)) * (90 + v.n * 7);
      const x = Math.round(Math.cos(a) * r / 34) * 34 + 6, z = Math.round(Math.sin(a) * r / 30) * 30 - 4;
      if (i % 2) out.push({ tree: true, x: x + 13, z: z + 9, s: 0.7 + geo.hash(sx + i, sy + 3) * 0.6 });
      else if (!out.some(h => !h.tree && h.x === x && h.z === z)) out.push({ x, z, w: 9 + geo.hash(sx + i, sy + 1) * 7, r: geo.hash(sx + i, sy + 2) > 0.5 ? 1.571 : 0, lit: geo.hash(sx + i, sy + 4) > 0.6 });
    }
    return out;
  }

  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function groundColor(h, slope, lat, lon, mpp, season) {
    const surveyed = geo.real.loaded; // real farm and forest polygons are painted on top instead of guessed ones
    const wx = lon * geo.MLON * 0.78, wy = lat * geo.MLAT;
    const n1 = geo.noise(wx / 1700, wy / 1700), n2 = geo.noise(wx / 260, wy / 260), n3 = mpp < 40 ? geo.noise(wx / 45, wy / 45) : 0.5;
    const winter = season === 'winter';
    let c = winter ? [150, 137, 112] : [168, 148, 102];                      // dry steppe
    const desert = lon < 66.5 || (lat < 33 && lon > 45);
    if (h > 900) c = mix(c, winter ? [126, 112, 92] : [128, 128, 78], Math.min(1, (h - 900) / 700));   // hill grass
    if (h > 2400) c = mix(c, [132, 114, 96], Math.min(1, (h - 2400) / 900));  // high rock
    if (desert) c = [196, 170, 122];
    if (!surveyed && h > 1000 && h < 2900 && n1 > 0.56 && slope < 0.8 && !desert) c = mix(c, [58, 84, 46], Math.min(1, (n1 - 0.56) * 6) * (n2 > 0.4 ? 0.9 : 0.4)); // forest
    let farm = !surveyed && h < 1150 && slope < 0.07 && !desert && lat < 42 && lat > 36.2 && geo.noise(wx / 9000 + 5, wy / 9000) > 0.3;
    if (farm) {
      if (mpp < 90) {
        const row = Math.floor(wy / 260), cx = Math.floor((wx + geo.hash(row, 7) * 400) / 430), r = geo.hash(cx, row);
        const pal = winter ? [[120, 100, 74], [142, 126, 96], [104, 110, 70], [134, 112, 86]] : [[92, 128, 56], [128, 148, 62], [176, 156, 82], [150, 118, 80], [74, 112, 52]];
        c = pal[(r * pal.length) | 0];
        const bx = ((wx + geo.hash(row, 7) * 400) % 430 + 430) % 430, by = ((wy % 260) + 260) % 260;
        if (mpp < 16 && (bx < 9 || by < 9)) c = [80, 100, 52];
      } else c = winter ? [124, 112, 82] : [118, 132, 68];
    }
    if (slope > 0.55) c = mix(c, [112, 101, 92], Math.min(1, (slope - 0.55) * 2.2));
    const line = (winter ? 1500 : 3900) + (n2 - 0.5) * 700 + (n1 - 0.5) * 500;
    if (h > line) { const t = Math.min(1, (h - line) / 350) * (slope > 1.1 ? 0.45 : 1); c = mix(c, [238, 243, 250], t); }
    const sh = 0.9 + n2 * 0.14 + (n3 - 0.5) * 0.16;
    return [c[0] * sh, c[1] * sh, c[2] * sh];
  }

  /* ---------- the rest of the world (outside the surveyed area of Tajikistan) ---------- */
  const HOME = { lat0: 36.6, lat1: 41.1, lon0: 67.4, lon1: 75.1 };
  const isHome = (lat, lon) => lat > HOME.lat0 && lat < HOME.lat1 && lon > HOME.lon0 && lon < HOME.lon1;
  const inHome = b => b.lat0 >= HOME.lat0 && b.lat1 <= HOME.lat1 && b.lon0 >= HOME.lon0 && b.lon1 <= HOME.lon1;
  function worldColor(h, slope, lat, lon, mpp, season) {
    const lw = geo.wrap180(lon), wx = lw * geo.MLON * Math.max(0.2, Math.cos(lat * D)), wy = lat * geo.MLAT;
    const n1 = geo.noise(wx / 2100, wy / 2100), n2 = geo.noise(wx / 300, wy / 300), n3 = mpp < 40 ? geo.noise(wx / 52, wy / 52) : 0.5;
    let c = F.earth.color(lat, lw) || [112, 116, 90];
    c = [Math.min(255, c[0] * 1.08 + 8), Math.min(255, c[1] * 1.08 + 8), Math.min(255, c[2] * 1.08 + 8)]; // the satellite picture is dark at ground level
    const green = c[1] > c[0] * 1.02 && c[1] > c[2] * 1.05, dry = c[0] > 140 && c[0] > c[1] * 1.08;
    if (green && slope < 0.07 && h < 900 && Math.abs(lat) < 62 && geo.noise(wx / 9000 + 5, wy / 9000) > 0.45) {
      if (mpp < 90) {
        const row = Math.floor(wy / 280), cx = Math.floor((wx + geo.hash(row, 7) * 400) / 450), r = geo.hash(cx, row);
        c = mix(c, [[96, 132, 60], [134, 150, 70], [178, 158, 90], [142, 116, 82], [66, 104, 48]][(r * 5) | 0], 0.6);
      } else c = mix(c, [120, 134, 76], 0.3);
    } else if (green && n1 > 0.52 && slope < 0.8) c = mix(c, [44, 70, 36], Math.min(1, (n1 - 0.52) * 5) * (n2 > 0.4 ? 0.8 : 0.35)); // woods
    if (dry && mpp < 200) c = mix(c, [c[0] * 0.86, c[1] * 0.84, c[2] * 0.82], Math.min(1, Math.abs(n1 - 0.5) * 3)); // dune and rock bands
    if (slope > 0.5) c = mix(c, [112, 103, 94], Math.min(1, (slope - 0.5) * 2));
    /* snow line: high in the tropics, at sea level near the poles; lower in the hemisphere's winter */
    const winter = season === 'winter', south = lat < 0;
    const line = 5100 - Math.max(0, Math.abs(lat) - 25) * 95 - (winter !== south && Math.abs(lat) > 35 ? 1600 : 0) + (n2 - 0.5) * 500 + (n1 - 0.5) * 400;
    if (h > line && h > 1) c = mix(c, [238, 243, 250], Math.min(1, (h - line) / 350) * (slope > 1.1 ? 0.45 : 1));
    const sh = 0.91 + n2 * 0.13 + (n3 - 0.5) * 0.15;
    return [c[0] * sh, c[1] * sh, c[2] * sh];
  }

  /* coast, lakes, rivers, glaciers and built-up land of the world data */
  function paintWorld(ctx, b, v) {
    const { X, Y, k, kx, mppT, season } = v, pad = 0.02;
    const vec = F.earth.vectors(b.lat0 - pad, b.lat1 + pad, b.lon0 - pad, b.lon1 + pad);
    const trace = f => { const p = f.pts; for (let i = 0; i < p.length; i++) i ? ctx.lineTo(X(p[i][1]), Y(p[i][0])) : ctx.moveTo(X(p[i][1]), Y(p[i][0])); ctx.closePath(); };
    const water = season === 'winter' && b.lat0 > 0 ? '#2f5a74' : '#1d5f7d';
    const area = (list, holes, fill) => { if (!list.length) return; ctx.beginPath(); list.forEach(trace); holes.forEach(trace); ctx.fillStyle = fill; ctx.fill('evenodd'); };
    area(vec.ice, vec.ice_hole, 'rgba(236,242,250,0.92)');
    if (vec.urban.length) {
      area(vec.urban, vec.urban_hole, 'rgba(152,142,132,0.72)');
      if (mppT < 14) {
        ctx.save(); ctx.beginPath(); vec.urban.forEach(trace); ctx.clip();
        const step = 62 * k, oy = ((Y(Math.floor(b.lat0 * 400) / 400)) % step), ox = ((X(Math.floor(b.lon0 * 400) / 400)) % step);
        for (let y = oy - step; y < ctx.canvas.height && step > 2; y += step) for (let x = ox - step; x < ctx.canvas.width; x += step) {
          const q = geo.hash((x * 7 + b.lat0 * 1e4) | 0, (y * 3 + b.lon0 * 1e4) | 0);
          ctx.fillStyle = q < 0.18 ? '#61804c' : q < 0.45 ? '#9b8f82' : q < 0.6 ? '#a86450' : q < 0.85 ? '#c2b9aa' : '#85878c';
          ctx.fillRect(x + step * 0.12, y + step * 0.12, step * 0.72, step * 0.72);
        }
        ctx.restore();
      }
    }
    for (const r of vec.river) { ctx.strokeStyle = water; ctx.lineWidth = Math.max(0.8, 160 * k); ctx.beginPath(); r.pts.forEach((p, i) => i ? ctx.lineTo(X(p[1]), Y(p[0])) : ctx.moveTo(X(p[1]), Y(p[0]))); ctx.stroke(); }
    area(vec.lake, vec.lake_hole, water);
    if (!vec.missing) { // everything that is not land is sea
      const W = ctx.canvas.width, H = ctx.canvas.height;
      ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(W + 4, -4); ctx.lineTo(W + 4, H + 4); ctx.lineTo(-4, H + 4); ctx.closePath();
      vec.land.forEach(trace); vec.land_hole.forEach(trace); ctx.fillStyle = water; ctx.fill('evenodd');
    }
  }

  function create(scene, opts) {
    prepVectors();
    let version = 0, dirty = false;
    const tiles = new Map();
    let shown = [], pending = null, queue = [], stamp = 0, shadowTex = null;
    const api = { quality: opts.quality || 'medium', season: opts.season || 'summer', tiles, ready: false };

    /* tiles get wider (in degrees) towards the poles so that they stay roughly square on the ground */
    const lonFactor = lat => 2 ** Math.max(0, Math.round(Math.log2(C0 / Math.max(0.05, Math.cos(lat * D)))));
    const tileBox = (l, i, j, f) => { const s = S0 / (1 << l), sx = s * RATIO * (f || 1); return { s, sx, lat0: j * s, lon0: i * sx, lat1: (j + 1) * s, lon1: (i + 1) * sx }; };

    /* The surveyed map is thousands of paths per tile. On a GPU canvas that work queues up behind the 3D frames and stalls them
       (measured: loading went from 7 s to over 5 minutes), so ground textures are painted in ordinary memory and uploaded once. */
    const softCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; };

    function paint(ctx, size, b, H, hMin, season) {
      const res = Math.min(size, 160), img = ctx.createImageData(res, res), d = img.data;
      const wm = (b.lon1 - b.lon0) * geo.MLON * Math.cos((b.lat0 + b.lat1) / 2 * D), hm = (b.lat1 - b.lat0) * geo.MLAT;
      const mpp = hm / res, cw = wm / N, ch = hm / N;
      for (let py = 0; py < res; py++) {
        const fy = (1 - (py + 0.5) / res) * N, j = Math.min(N - 1, fy | 0), ty = fy - j, lat = b.lat0 + (fy / N) * (b.lat1 - b.lat0);
        for (let px = 0; px < res; px++) {
          const fx = (px + 0.5) / res * N, i = Math.min(N - 1, fx | 0), tx = fx - i, k = j * (N + 1) + i;
          const h00 = H[k], h10 = H[k + 1], h01 = H[k + N + 1], h11 = H[k + N + 2];
          const h = (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
          const sx = ((h10 - h00) * (1 - ty) + (h11 - h01) * ty) / cw, sz = ((h01 - h00) * (1 - tx) + (h11 - h10) * tx) / ch;
          const lon = b.lon0 + (fx / N) * (b.lon1 - b.lon0), slope = Math.hypot(sx, sz);
          const c = !F.earth || !F.earth.loaded || isHome(lat, lon) ? groundColor(h, slope, lat, lon, mpp, season) : worldColor(h, slope, lat, lon, mpp, season);
          const o = (py * res + px) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
        }
      }
      if (res === size) ctx.putImageData(img, 0, 0);
      else { const tmp = softCanvas(res, res); tmp.getContext('2d').putImageData(img, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(tmp, 0, 0, size, size); }

      const k = size / hm, kx = size / wm, mppT = hm / size;
      const X = lon => (lon - b.lon0) / (b.lon1 - b.lon0) * size, Y = lat => (b.lat1 - lat) / (b.lat1 - b.lat0) * size;
      const pad = 0.08;
      const hit = bx => !(bx[1] < b.lat0 - pad || bx[0] > b.lat1 + pad || bx[3] < b.lon0 - pad || bx[2] > b.lon1 + pad);
      const line = (pts, width, color) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(p[1]), Y(p[0])) : ctx.moveTo(X(p[1]), Y(p[0]))); ctx.stroke(); };
      ctx.lineCap = ctx.lineJoin = 'round';
      if (F.earth && F.earth.loaded && !inHome(b)) paintWorld(ctx, b, { X, Y, k, kx, mppT, season });
      if (vectors.real) return paintSurveyed(ctx, b, { X, Y, k, kx, mppT, hit, line, season, pad });
      for (const r of vectors.rivers) if (hit(r.box)) {
        const w = r.w * k; if (w < 0.25 && r.w < 60) continue;
        line(r.pts, Math.max(1.1, w * 3), 'rgba(176,164,132,0.55)'); line(r.pts, Math.max(0.8, w * 1.6), '#4d7f8c');
      }
      for (const l of geo.lakes) if (hit([l.box[0] + 0.15, l.box[1] - 0.15, l.box[2] + 0.2, l.box[3] - 0.2])) line(l.pts, Math.max(1.5, l.w * 2 * k), '#23798f');
      if (mppT < 250) for (const r of vectors.roads) if (hit(r.box)) line(r.pts, Math.max(0.9, 14 * k), mppT > 40 ? 'rgba(92,86,80,0.6)' : '#55555a');
      for (const t of geo.places) {
        const rad = 500 + t.size * 450;
        if (!hit([t.lat - 0.05, t.lat + 0.05, t.lon - 0.06, t.lon + 0.06])) continue;
        const cx = X(t.lon), cy = Y(t.lat);
        if (mppT > 60) { ctx.fillStyle = 'rgba(160,148,136,0.75)'; ctx.beginPath(); ctx.ellipse(cx, cy, rad * kx, rad * k, 0, 0, 7); ctx.fill(); continue; }
        const step = 130;
        for (let y = -rad; y < rad; y += step) for (let x = -rad; x < rad; x += step) {
          const q = geo.hash((x + t.lat * 1e5) | 0, (y + t.lon * 1e5) | 0); if (x * x + y * y > rad * rad * (0.6 + q * 0.5)) continue;
          ctx.fillStyle = q < 0.25 ? '#6f8a52' : q < 0.55 ? '#a89d90' : q < 0.8 ? '#8e8880' : '#b7a894';
          ctx.fillRect(cx + (x + 8) * kx, cy + (y + 8) * k, Math.max(1, (step - 18) * kx), Math.max(1, (step - 18) * k));
        }
      }
      if (mppT < 90) for (const v of vectors.villages) {
        if (!hit([v.lat - 0.006, v.lat + 0.006, v.lon - 0.008, v.lon + 0.008])) continue;
        const cx = X(v.lon), cy = Y(v.lat);
        ctx.fillStyle = 'rgba(150,132,104,0.7)'; ctx.beginPath(); ctx.ellipse(cx, cy, (110 + v.n * 7) * kx, (110 + v.n * 7) * k, 0, 0, 7); ctx.fill();
        for (const h of villageLayout(v)) { ctx.fillStyle = h.tree ? '#4f7038' : v.roof ? '#6d8d80' : '#a9735f'; ctx.fillRect(cx + (h.x - 4) * kx, cy - (h.z + 4) * k, Math.max(1, 9 * kx), Math.max(1, 9 * k)); }
      }
      paintAirports(ctx, { X, Y, k, kx, hit });
    }

    /* land use, water, rivers and roads from the survey; detail follows the zoom level of the tile */
    function paintSurveyed(ctx, b, v) {
      const { X, Y, k, kx, mppT, hit, line, season, pad } = v, rw = geo.real, winter = season === 'winter';
      const find = kind => rw.index[kind].find(b.lat0 - pad / 4, b.lat1 + pad / 4, b.lon0 - pad / 4, b.lon1 + pad / 4);
      const trace = pts => { pts.forEach((p, i) => i ? ctx.lineTo(X(p[1]), Y(p[0])) : ctx.moveTo(X(p[1]), Y(p[0]))); ctx.closePath(); };
      const big = bx => (bx[1] - bx[0]) * geo.MLAT > mppT * 2.5 || (bx[3] - bx[2]) * geo.MLON * 0.78 > mppT * 2.5;
      const FILL = winter ? ['#a9a197', '#8d8a86', '#968a6c', '#55624a', '#8d8468', '#eef2f8'] : ['#b3a899', '#97928c', '#7f9447', '#3f5f34', '#6f8f43', '#e8eef7'];
      for (const x of find('land')) {
        if (!hit(x.box) || !big(x.box)) continue;
        ctx.beginPath(); trace(x.pts); ctx.fillStyle = FILL[x.k]; ctx.fill();
        if (mppT < 14 && (x.k === 0 || x.k === 2 || x.k === 4)) { // texture inside: roofs and yards, or field rows
          ctx.save(); ctx.clip();
          const x0 = X(x.box[2]), x1 = X(x.box[3]), y0 = Y(x.box[1]), y1 = Y(x.box[0]), step = (x.k === 0 ? 34 : 70) * k;
          for (let yy = Math.max(-step, y0); yy < Math.min(ctx.canvas.height, y1) && step > 1.5; yy += step) for (let xx = Math.max(-step, x0); xx < Math.min(ctx.canvas.width, x1); xx += step) {
            const q = geo.hash((xx * 3 + x.box[0] * 1e4) | 0, (yy * 5 + x.box[2] * 1e4) | 0);
            if (x.k === 0) { ctx.fillStyle = q < 0.3 ? '#6f8a52' : q < 0.6 ? '#9d8f80' : q < 0.8 ? '#b5654a' : '#c9bfae'; ctx.fillRect(xx + step * 0.1, yy + step * 0.1, step * 0.72, step * 0.72); }
            else if (q > 0.45) { ctx.fillStyle = q > 0.75 ? 'rgba(196,170,96,0.55)' : 'rgba(60,96,40,0.45)'; ctx.fillRect(xx, yy, step * 0.94, step * 0.94); }
          }
          ctx.restore();
        }
      }
      const water = winter ? '#3f6e85' : '#23798f';
      for (const r of find('rivers')) {
        if (!hit(r.box) || (mppT > 120 && r.w < 40)) continue;
        if (r.w >= 40) line(r.pts, Math.max(1.1, r.w * 2.6 * k), 'rgba(176,164,132,0.55)');
        line(r.pts, Math.max(0.8, r.w * 1.3 * k), water);
      }
      for (const w of find('water')) if (hit(w.box) && big(w.box)) { ctx.beginPath(); for (const ring of w.rings) trace(ring); ctx.fillStyle = water; ctx.fill(); }
      const WIDTH = [20, 15, 11, 8], maxClass = mppT > 200 ? 0 : mppT > 90 ? 1 : mppT > 40 ? 2 : 3;
      for (const r of find('roads')) {
        if (r.c > maxClass || r.t || !hit(r.box)) continue;
        line(r.pts, Math.max(r.c < 2 ? 1 : 0.7, WIDTH[r.c] * k), mppT > 40 ? 'rgba(92,86,80,0.7)' : '#4d4e53');
      }
      if (mppT < 90) for (const vl of vectors.villages) {
        if (!hit([vl.lat - 0.006, vl.lat + 0.006, vl.lon - 0.008, vl.lon + 0.008])) continue;
        const cx = X(vl.lon), cy = Y(vl.lat);
        ctx.fillStyle = 'rgba(150,132,104,0.55)'; ctx.beginPath(); ctx.ellipse(cx, cy, (110 + vl.n * 7) * kx, (110 + vl.n * 7) * k, 0, 0, 7); ctx.fill();
        for (const h of villageLayout(vl)) { ctx.fillStyle = h.tree ? '#4f7038' : vl.roof ? '#6d8d80' : '#a9735f'; ctx.fillRect(cx + (h.x - 4) * kx, cy - (h.z + 4) * k, Math.max(1, 9 * kx), Math.max(1, 9 * k)); }
      }
      paintAirports(ctx, v);
    }
    function paintAirports(ctx, v) {
      const { X, Y, k, kx, hit } = v;
      const all = geo.airports.flatMap(a => [a, ...(a.extra || [])]);
      for (const a of all) if (hit([a.lat - 0.04, a.lat + 0.04, a.lon - 0.07, a.lon + 0.07])) {
        ctx.save(); ctx.translate(X(a.lon), Y(a.lat)); ctx.scale(kx, k); ctx.rotate(a.hdg * D);
        ctx.fillStyle = a.type === 'fiction' ? '#8d8362' : '#86836c'; ctx.fillRect(-170, -a.len / 2 - 120, 520, a.len + 240);
        ctx.fillStyle = a.type === 'fiction' ? '#5d594e' : '#3a3c40'; ctx.fillRect(-a.width / 2, -a.len / 2, a.width, a.len);
        if (a.type !== 'fiction') { ctx.fillStyle = '#54565a'; ctx.fillRect(130, -a.len * 0.4, 25, a.len * 0.8); ctx.fillStyle = '#8a8a8c'; ctx.fillRect(155, -220, 150, 440); }
        ctx.restore();
      }
    }

    function buildTile(key, l, i, j, f) {
      const b = tileBox(l, i, j, f), cLat = (b.lat0 + b.lat1) / 2, cLon = (b.lon0 + b.lon1) / 2, cosC = Math.cos(cLat * D);
      const M = N + 1, H = new Float32Array(M * M);
      let hMin = 1e9;
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const h = geo.height(b.lat0 + b.s * y / N, b.lon0 + b.sx * x / N); H[y * M + x] = h; if (h < hMin) hMin = h; }
      const cw = b.sx * geo.MLON * cosC / N, ch = b.s * geo.MLAT / N;
      const pos = [], nrm = [], uv = [], ind = [], uv2 = [];
      /* second UV set: one repeat per 60 km of ground, for the drifting cloud shadows (kept small for precision) */
      const uw = geo.MLON * C0 / 60000, vw = geo.MLAT / 60000, ub = Math.floor(b.lon0 * uw), vb = Math.floor(b.lat0 * vw);
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
        pos.push((x - N / 2) * cw, H[y * M + x], (y - N / 2) * ch);
        const dx = (H[y * M + Math.min(N, x + 1)] - H[y * M + Math.max(0, x - 1)]) / (cw * (x > 0 && x < N ? 2 : 1));
        const dz = (H[Math.min(N, y + 1) * M + x] - H[Math.max(0, y - 1) * M + x]) / (ch * (y > 0 && y < N ? 2 : 1));
        const nl = Math.hypot(dx, 1, dz); nrm.push(-dx / nl, 1 / nl, -dz / nl);
        uv.push(x / N, y / N);
        uv2.push((b.lon0 + b.sx * x / N) * uw - ub, (b.lat0 + b.s * y / N) * vw - vb);
      }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * M + x; ind.push(a, a + 1, a + M, a + 1, a + M + 1, a + M); }
      // skirts hide cracks between detail levels
      const drop = Math.max(40, ch * 3);
      const edges = [[...Array(M).keys()], [...Array(M).keys()].map(x => N * M + x), [...Array(M).keys()].map(y => y * M), [...Array(M).keys()].map(y => y * M + N)];
      for (const e of edges) {
        const base = pos.length / 3;
        for (const v of e) { pos.push(pos[v * 3], pos[v * 3 + 1] - drop, pos[v * 3 + 2]); nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]); uv.push(uv[v * 2], uv[v * 2 + 1]); uv2.push(uv2[v * 2], uv2[v * 2 + 1]); }
        for (let q = 0; q < N; q++) ind.push(e[q], e[q + 1], base + q, e[q + 1], base + q + 1, base + q);
      }
      const mesh = new BABYLON.Mesh('t' + key, scene), vd = new BABYLON.VertexData();
      vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.uvs2 = uv2; vd.indices = ind; vd.applyToMesh(mesh);
      const size = Q[api.quality].tex;
      const tex = new BABYLON.DynamicTexture('tx' + key, softCanvas(size, size), scene, true);
      paint(tex.getContext(), size, b, H, hMin, api.season); tex.update();
      const cv = tex.getContext().canvas; if (cv) cv.width = cv.height = 1; // the GPU copy is enough; frees canvas memory on iPhone
      tex.wrapU = tex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE; tex.anisotropicFilteringLevel = 8;
      const mat = new BABYLON.StandardMaterial('m' + key, scene);
      mat.diffuseTexture = tex; mat.specularColor = new BABYLON.Color3(0, 0, 0); mat.backFaceCulling = false;
      if (shadowTex) { mat.lightmapTexture = shadowTex; mat.useLightmapAsShadowmap = true; }
      mesh.material = mat; mesh.isPickable = false; mesh.setEnabled(false); mesh.receiveShadows = true;
      tiles.set(key, { mesh, mat, tex, cLat, cLon, cosC, used: stamp });
    }

    function wanted(lat, lon, alt) {
      const q = Q[api.quality], out = [], cos = Math.cos(lat * D);
      const agl = Math.max(0, alt - geo.height(lat, lon));
      const f = lonFactor(lat), ri = Math.floor(lon / (S0 * RATIO * f)), rj = Math.floor(lat / S0);
      const rec = (l, i, j) => {
        const b = tileBox(l, i, j, f);
        const dx = Math.max(b.lon0 - lon, 0, lon - b.lon1) * geo.MLON * cos, dz = Math.max(b.lat0 - lat, 0, lat - b.lat1) * geo.MLAT;
        const dist = Math.hypot(dx, dz, agl);
        if (l < MAXL && dist < b.s * geo.MLAT * q.k) for (let c = 0; c < 4; c++) rec(l + 1, i * 2 + (c & 1), j * 2 + (c >> 1));
        else out.push({ key: api.quality[0] + api.season[0] + version + '.' + f + '.' + l + '/' + i + '/' + j, l, i, j, f, dist });
      };
      for (let y = -q.roots; y <= q.roots; y++) for (let x = -q.roots; x <= q.roots; x++) rec(0, ri + x, rj + y);
      return out;
    }

    /* call every frame; budget = milliseconds allowed for building */
    api.update = function (lat, lon, alt, budget) {
      stamp++;
      if (!pending) {
        if (dirty) { version++; dirty = false; }
        pending = wanted(lat, lon, alt);
        queue = pending.filter(t => !tiles.has(t.key)).sort((a, b) => b.dist - a.dist);
        api.total = queue.length;
      }
      const t0 = performance.now();
      while (queue.length) { const t = queue.pop(); if (!tiles.has(t.key)) buildTile(t.key, t.l, t.i, t.j, t.f); if (performance.now() - t0 > budget) break; }
      if (!queue.length) {
        const next = new Set(pending.map(t => t.key));
        for (const k of shown) if (!next.has(k)) { const t = tiles.get(k); if (t) t.mesh.setEnabled(false); }
        for (const k of next) { const t = tiles.get(k); t.mesh.setEnabled(true); t.used = stamp; }
        shown = [...next]; pending = null; api.ready = true;
        if (tiles.size > shown.length + 90) {
          const old = [...tiles].filter(([k]) => !next.has(k)).sort((a, b) => a[1].used - b[1].used).slice(0, tiles.size - shown.length - 60);
          for (const [k, t] of old) { t.mesh.dispose(); t.mat.dispose(); t.tex.dispose(); tiles.delete(k); }
        }
      }
      api.progress = api.total ? 1 - queue.length / api.total : 1;
      const cos = Math.cos(lat * D);
      for (const k of shown) { const t = tiles.get(k); if (!t) continue; t.mesh.position.x = geo.wrap180(t.cLon - lon) * geo.MLON * cos; t.mesh.position.z = (t.cLat - lat) * geo.MLAT; t.mesh.scaling.x = cos / t.cosC; }
    };
    /* build everything around a new position at once (used when a flight starts) */
    api.prime = function (lat, lon, alt) { pending = null; api.update(lat, lon, alt, 15000); };
    api.clear = function () { for (const [, t] of tiles) { t.mesh.dispose(); t.mat.dispose(); t.tex.dispose(); } tiles.clear(); shown = []; pending = null; queue = []; api.ready = false; };
    api.paintPreview = paint;
    /* new ground data arrived (world blocks, sharper tiles): repaint, keeping the old picture until the new one is ready */
    api.invalidate = function () { dirty = true; };
    api.setShadow = function (tex) {
      if (tex === shadowTex) return;
      shadowTex = tex;
      for (const [, t] of tiles) { t.mat.lightmapTexture = tex; t.mat.useLightmapAsShadowmap = !!tex; }
    };
    return api;
  }
  F.terrain = { create, vectors: prepVectors, groundColor, villageLayout, reset: () => { vectors = null; prepVectors(); } };
})();
