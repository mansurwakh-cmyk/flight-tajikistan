// Converts the OSM layers (GeoJSON sequences) and elevation tiles into the compact files the game loads.
// node tools/geodata.js <workdir> <outdir> [--no-checks]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), readline = require('readline');
const D = Math.PI / 180, MLAT = 110950, MLON = 111320;
const DEM = { lat0: 36.55, lon0: 67.25, lat1: 41.15, lon1: 75.25, step: 0.0033, z: 10 };

async function* features(file) {
  if (!fs.existsSync(file)) return;
  for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
    const s = line.replace(/^\x1e/, '').trim(); if (s) yield JSON.parse(s);
  }
}

/* ---------- geometry (GeoJSON order is [lon, lat]) ---------- */
const metres = (p, k) => [p[0] * MLON * k, p[1] * MLAT];
/* Douglas-Peucker with the tolerance in metres */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const k = Math.cos(pts[0][1] * D), m = pts.map(p => metres(p, k)), keep = new Uint8Array(pts.length), stack = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), dx = m[b][0] - m[a][0], dy = m[b][1] - m[a][1], l2 = dx * dx + dy * dy;
    let best = -1, bd = tol * tol;
    for (let i = a + 1; i < b; i++) {
      let t = l2 ? ((m[i][0] - m[a][0]) * dx + (m[i][1] - m[a][1]) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = m[i][0] - m[a][0] - dx * t, ey = m[i][1] - m[a][1] - dy * t, d = ex * ex + ey * ey;
      if (d > bd) { bd = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((p, i) => keep[i]);
}
/* integer deltas in 1e-5 degrees: [lat0, lon0, dlat, dlon, ...] */
function enc(pts) {
  const out = []; let pa = 0, po = 0;
  for (const [lon, lat] of pts) { const a = Math.round(lat * 1e5), o = Math.round(lon * 1e5); out.push(a - pa, o - po); pa = a; po = o; }
  return out;
}
function ringArea(r) { // km2
  const k = Math.cos(r[0][1] * D); let s = 0;
  for (let i = 0; i < r.length - 1; i++) { const a = metres(r[i], k), b = metres(r[i + 1], k); s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2e6;
}
const outerRings = g => g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : [];
const centre = pts => { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; };
function inside(lon, lat, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > lat) !== (b[1] > lat) && lon < (b[0] - a[0]) * (lat - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/* minimum-area rectangle around a building footprint */
function box(ring) {
  const k = Math.cos(ring[0][1] * D), c = centre(ring.slice(0, -1)), pts = ring.slice(0, -1).map(p => [(p[0] - c[0]) * MLON * k, (p[1] - c[1]) * MLAT]);
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), cs = Math.cos(ang), sn = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of pts) { const u = p[0] * cs + p[1] * sn, v = -p[0] * sn + p[1] * cs; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) { const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2; best = { area, w: u1 - u0, d: v1 - v0, ang, dx: mu * cs - mv * sn, dy: mu * sn + mv * cs }; }
  }
  if (!best) return null;
  return { lon: c[0] + best.dx / (MLON * k), lat: c[1] + best.dy / MLAT, w: best.w, d: best.d, ang: ((best.ang % Math.PI) + Math.PI) % Math.PI };
}

/* building types: 0 house, 1 apartments, 2 shop/office/hotel, 3 industrial, 4 public, 5 place of worship */
function buildingKind(t, w, d) {
  const b = t.building;
  if (/^(apartments|residential|dormitory)$/.test(b)) return 1;
  if (/^(commercial|retail|office|hotel|supermarket|kiosk)$/.test(b) || t.shop || t.office || t.tourism === 'hotel') return 2;
  if (/^(industrial|warehouse|hangar|manufacture|shed|garage|garages)$/.test(b)) return 3;
  if (/^(public|civic|government|school|university|kindergarten|hospital|college|train_station|stadium|terminal)$/.test(b) || /^(school|hospital|university|townhall)$/.test(t.amenity || '')) return 4;
  if (/^(mosque|church|temple)$/.test(b) || t.amenity === 'place_of_worship') return 5;
  if (/^(house|detached|hut|farm|cabin|bungalow)$/.test(b)) return 0;
  const area = w * d;
  return area > 900 ? (Math.min(w, d) > 30 ? 3 : 1) : area > 350 ? 1 : 0;
}
/* height in metres: from tags when mapped, otherwise an estimate by type */
function buildingHeight(t, kind, w, d, seed) {
  const h = parseFloat(t.height), lv = parseFloat(t['building:levels']);
  if (h > 1) return Math.min(200, h);
  if (lv > 0) return Math.min(200, lv * 3.1 + 1);
  const r = seed % 3;
  return [3.5 + r, [13, 16, 28][w * d > 500 ? r : 0], 7 + r * 3, 7 + r, 10 + r * 2, 9 + r * 2][kind];
}

/* a runway is often mapped as several pieces in one line: join the pieces that are collinear with the longest */
function joinRunways(list) {
  const left = [...list], out = [];
  const len = r => { const k = Math.cos(r.a[1] * D); return Math.hypot((r.b[0] - r.a[0]) * MLON * k, (r.b[1] - r.a[1]) * MLAT); };
  left.sort((a, b) => len(b) - len(a));
  while (left.length) {
    const r = left.shift(), k = Math.cos(r.a[1] * D), L = len(r) || 1;
    const ux = (r.b[0] - r.a[0]) * MLON * k / L, uy = (r.b[1] - r.a[1]) * MLAT / L;
    const along = p => (p[0] - r.a[0]) * MLON * k * ux + (p[1] - r.a[1]) * MLAT * uy;
    const off = p => Math.abs((p[0] - r.a[0]) * MLON * k * uy - (p[1] - r.a[1]) * MLAT * ux);
    let lo = 0, hi = L, a = r.a, b = r.b;
    for (let grew = true; grew;) {
      grew = false;
      for (let i = left.length - 1; i >= 0; i--) {
        const s = left[i], u = along(s.a), v = along(s.b);
        if (off(s.a) > 40 || off(s.b) > 40 || Math.max(u, v) < lo - 150 || Math.min(u, v) > hi + 150) continue;
        for (const [q, at] of [[s.a, u], [s.b, v]]) { if (at < lo) { lo = at; a = q; } if (at > hi) { hi = at; b = q; } }
        left.splice(i, 1); grew = true;
      }
    }
    out.push({ a, b, surface: r.surface, width: r.width });
  }
  return out;
}

/* ---------- PNG (8-bit RGB/RGBA, not interlaced): all that the elevation tiles use ---------- */
function png(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, w, h, type; const idat = [];
  while (off < buf.length) {
    const n = buf.readUInt32BE(off), name = buf.toString('ascii', off + 4, off + 8), d = buf.subarray(off + 8, off + 8 + n);
    if (name === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || d[12] || (type !== 2 && type !== 6)) throw new Error('unsupported PNG'); }
    else if (name === 'IDAT') idat.push(d); else if (name === 'IEND') break;
    off += n + 12;
  }
  const bpp = type === 6 ? 4 : 3, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[row + x - bpp] : 0, b = y ? out[row - stride + x] : 0, c = y && x >= bpp ? out[row - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[row + x] = v & 255;
    }
  }
  return { w, h, bpp, data: out };
}
const tileX = (lon, n) => (lon + 180) / 360 * n;
const tileY = (lat, n) => (1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2 * n;

async function buildDem(work) {
  const n = 2 ** DEM.z, dir = path.join(work, 'dem'), tiles = new Map(), want = [];
  fs.mkdirSync(dir, { recursive: true });
  for (let x = Math.floor(tileX(DEM.lon0, n)); x <= Math.floor(tileX(DEM.lon1, n)); x++)
    for (let y = Math.floor(tileY(DEM.lat1, n)); y <= Math.floor(tileY(DEM.lat0, n)); y++) want.push([x, y]);
  let next = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < want.length) {
      const [x, y] = want[next++], file = path.join(dir, `${x}_${y}.png`);
      if (!fs.existsSync(file)) {
        for (let attempt = 1; ; attempt++) {
          try {
            const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${DEM.z}/${x}/${y}.png`);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); break;
          } catch (e) { if (attempt >= 5) throw new Error(`elevation tile ${x}/${y}: ${e.message}`); await new Promise(res => setTimeout(res, attempt * 2000)); }
        }
      }
      tiles.set(x + ',' + y, png(fs.readFileSync(file)));
    }
  }));
  const nx = Math.round((DEM.lon1 - DEM.lon0) / DEM.step) + 1, ny = Math.round((DEM.lat1 - DEM.lat0) / DEM.step) + 1, H = new Int16Array(nx * ny);
  const at = (px, py) => {
    const t = tiles.get(Math.floor(px / 256) + ',' + Math.floor(py / 256)); if (!t) return null;
    const o = ((py % 256) * 256 + (px % 256)) * t.bpp; return t.data[o] * 256 + t.data[o + 1] + t.data[o + 2] / 256 - 32768;
  };
  for (let j = 0; j < ny; j++) {
    const fy = tileY(DEM.lat0 + j * DEM.step, n) * 256 - 0.5;
    for (let i = 0; i < nx; i++) {
      const fx = tileX(DEM.lon0 + i * DEM.step, n) * 256 - 0.5, x = Math.floor(fx), y = Math.floor(fy), u = fx - x, v = fy - y;
      const a = at(x, y), b = at(x + 1, y), c = at(x, y + 1), d = at(x + 1, y + 1), base = a ?? b ?? c ?? d ?? 0;
      H[j * nx + i] = Math.round(((a ?? base) * (1 - u) + (b ?? base) * u) * (1 - v) + ((c ?? base) * (1 - u) + (d ?? base) * u) * v);
    }
  }
  return { H, meta: { lat0: DEM.lat0, lon0: DEM.lon0, step: DEM.step, nx, ny } };
}

const names = t => [t['name:tg'] || t.name || t['name:ru'] || t['name:en'] || '', t['name:ru'] || t.name || '', t['name:en'] || t.int_name || t['name:tg-Latn'] || t.name || ''];

async function convert(work, out, opts = {}) {
  const L = n => features(path.join(work, 'layers', n + '.geojsonseq'));
  fs.mkdirSync(path.join(out, 'buildings'), { recursive: true });
  const world = { v: 1, border: [], regions: [], districts: [], places: [], roads: [], rivers: [], water: [], land: [], airports: [], cities: [] };

  /* administrative areas */
  const admin = [];
  for await (const f of L('admin')) {
    const t = f.properties, level = +t.admin_level, rings = outerRings(f.geometry);
    if (!rings.length || ![2, 4, 6].includes(level)) continue;
    admin.push({ level, t, rings });
  }
  const isTJ = a => a.level === 2 && (a.t['ISO3166-1'] === 'TJ' || a.t['ISO3166-1:alpha2'] === 'TJ');
  const country = admin.find(isTJ);
  const big = r => [...r].sort((a, b) => ringArea(b) - ringArea(a));
  let area = 0;
  if (country) {
    area = country.rings.reduce((s, r) => s + ringArea(r), 0);
    world.border = big(country.rings).filter(r => ringArea(r) > 1).map(r => enc(simplify(r, 250)));
  }
  const inTJ = (lon, lat) => !country || country.rings.some(r => inside(lon, lat, r));
  for (const a of admin) {
    if (a.level === 2) continue;
    const c = centre(big(a.rings)[0]); if (!inTJ(c[0], c[1])) continue;
    const item = { n: names(a.t), r: big(a.rings).filter(r => ringArea(r) > 1).map(r => enc(simplify(r, 200))), c: [+c[1].toFixed(4), +c[0].toFixed(4)] };
    (a.level === 4 ? world.regions : world.districts).push(item);
  }

  /* settlements */
  const KIND = { city: 0, town: 1, village: 2, hamlet: 3 };
  for await (const f of L('places')) {
    const t = f.properties, k = KIND[t.place], [lon, lat] = f.geometry.coordinates, n = names(t);
    if (k === undefined || !n[0] || !inTJ(lon, lat)) continue;
    world.places.push([+lat.toFixed(5), +lon.toFixed(5), k, parseInt(t.population, 10) || 0, ...n]);
  }
  world.places.sort((a, b) => a[2] - b[2] || b[3] - a[3]);

  /* roads, rivers */
  const CLASS = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3 };
  for await (const f of L('roads')) {
    const t = f.properties, c = CLASS[t.highway]; if (c === undefined) continue;
    const p = simplify(f.geometry.coordinates, c > 2 ? 40 : 25); if (p.length < 2) continue;
    const r = { c, p: enc(p) }; if (t.bridge && t.bridge !== 'no') r.b = 1; if (t.tunnel && t.tunnel !== 'no') r.t = 1;
    world.roads.push(r);
  }
  for await (const f of L('rivers')) {
    const t = f.properties, p = simplify(f.geometry.coordinates, 35); if (p.length < 2) continue;
    const r = { w: t.waterway === 'river' ? (parseFloat(t.width) || 45) : 12, p: enc(p) };
    if (t.name) r.n = names(t)[0];
    world.rivers.push(r);
  }

  /* lakes and reservoirs, land use */
  for await (const f of L('water')) {
    const t = f.properties, rings = outerRings(f.geometry).filter(r => ringArea(r) > 0.08 && t.water !== 'river');
    if (rings.length) world.water.push({ n: t.name ? names(t) : undefined, r: rings.map(r => enc(simplify(r, 30))) });
  }
  const LAND = { residential: 0, industrial: 1, farmland: 2, forest: 3, orchard: 4, vineyard: 4, wood: 3, glacier: 5 };
  for await (const f of L('land')) {
    const t = f.properties, k = LAND[t.landuse] ?? LAND[t.natural]; if (k === undefined) continue;
    for (const r of outerRings(f.geometry)) if (ringArea(r) > (k < 2 ? 0.02 : 0.08)) world.land.push({ k, p: enc(simplify(r, 50)) });
  }

  /* airfields: aerodrome points plus the runways mapped near them */
  const fields = [], runways = [];
  for await (const f of L('aero')) {
    const t = f.properties, g = f.geometry;
    const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : outerRings(g)[0];
    if (!pts || !inTJ(...centre(pts))) continue;
    if (t.aeroway === 'aerodrome') fields.push({ t, c: centre(pts) });
    else if (t.aeroway === 'runway' && g.type === 'LineString') runways.push({ a: pts[0], b: pts[pts.length - 1], surface: t.surface || '', width: parseFloat(t.width) || 0 });
  }
  for (const a of fields) {
    if (world.airports.some(x => Math.hypot((x.lat - a.c[1]) * MLAT, (x.lon - a.c[0]) * MLON * 0.78) < 1500)) continue;
    const near = joinRunways(runways.filter(r => Math.hypot(((r.a[1] + r.b[1]) / 2 - a.c[1]) * MLAT, ((r.a[0] + r.b[0]) / 2 - a.c[0]) * MLON * 0.78) < 4000));
    world.airports.push({ n: names(a.t), icao: a.t.icao || '', iata: a.t.iata || '', lat: +a.c[1].toFixed(5), lon: +a.c[0].toFixed(5),
      runways: near.map(r => ({ a: [+r.a[1].toFixed(6), +r.a[0].toFixed(6)], b: [+r.b[1].toFixed(6), +r.b[0].toFixed(6)], surface: r.surface, width: r.width })) });
  }

  /* city buildings: one pass over every building of the country */
  const cities = require('./cities.json').map(c => Object.assign({ k: Math.cos(c.lat * D), rec: [] }, c));
  let total = 0;
  for await (const f of L('buildings')) {
    for (const ring of outerRings(f.geometry)) {
      total++;
      if (ring.length < 4) continue;
      const [lon, lat] = ring[0];
      const city = cities.find(c => Math.abs(lat - c.lat) * MLAT < c.km * 1000 && Math.abs(lon - c.lon) * MLON * c.k < c.km * 1000);
      if (!city) continue;
      const b = box(ring); if (!b || b.w * b.d < 20) continue;
      const x = (b.lon - city.lon) * MLON * city.k, z = (b.lat - city.lat) * MLAT, kind = buildingKind(f.properties, b.w, b.d);
      city.rec.push([Math.round(x), Math.round(z), Math.min(255, Math.round(b.w)), Math.min(255, Math.round(b.d)), Math.round(b.ang / Math.PI * 255) & 255,
        Math.min(255, Math.round(buildingHeight(f.properties, kind, b.w, b.d, city.rec.length))), kind]);
    }
  }
  console.log(`     ${total} buildings mapped in the country`);
  for (const city of cities) {
    const buf = Buffer.alloc(city.rec.length * 9);
    city.rec.forEach((r, i) => { const o = i * 9; buf.writeInt16LE(r[0], o); buf.writeInt16LE(r[1], o + 2); for (let j = 2; j < 7; j++) buf[o + 2 + j] = r[j]; });
    fs.writeFileSync(path.join(out, 'buildings', city.id + '.bin'), buf);
    world.cities.push({ id: city.id, lat: city.lat, lon: city.lon, km: city.km, count: city.rec.length });
  }

  const dem = opts.dem === undefined ? await buildDem(work) : opts.dem;
  if (dem) { fs.writeFileSync(path.join(out, 'dem.bin'), Buffer.from(dem.H.buffer)); world.dem = dem.meta; }
  fs.writeFileSync(path.join(out, 'world.json'), JSON.stringify(world));
  return { world, dem, area };
}

/* sanity checks against well known facts: the build fails if the data is wrong or incomplete */
function check({ world, dem, area }) {
  const problems = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) problems.push(m); };
  const h = (lat, lon) => { const m = dem.meta; return dem.H[Math.round((lat - m.lat0) / m.step) * m.nx + Math.round((lon - m.lon0) / m.step)]; };
  const count = c => world.cities.find(x => x.id === c).count;
  ok(area > 130000 && area < 155000, `country area ${Math.round(area)} km2 (official about 142,600)`);
  ok(world.regions.length >= 3, `regions: ${world.regions.map(r => r.n[2]).join(', ')}`);
  ok(world.districts.length >= 40, `districts: ${world.districts.length}`);
  ok(world.places.length >= 1500, `settlements: ${world.places.length}`);
  const find = (re, lat, lon) => world.places.some(p => (re.test(p[4]) || re.test(p[5]) || re.test(p[6])) && Math.hypot((p[0] - lat) * 111, (p[1] - lon) * 88) < 12);
  for (const [n, re, lat, lon] of [['Dushanbe', /Душанбе/, 38.56, 68.79], ['Khujand', /Хуҷанд|Худжанд/, 40.28, 69.62], ['Bokhtar', /Бохтар/, 37.84, 68.78], ['Kulob', /Кӯлоб|Куляб/, 37.91, 69.78], ['Khorog', /Хоруғ|Хорог/, 37.49, 71.55], ['Norak', /Норак|Нурек/, 38.39, 69.33], ['Vakhsh', /Вахш/, 37.71, 68.83], ['Murghob', /Мурғоб|Мургаб/, 38.17, 73.97], ['Panjakent', /Панҷакент|Пенджикент/, 39.50, 67.61]]) ok(find(re, lat, lon), n + ' is in the settlement list at the right place');
  ok(world.roads.length > 3000, `road segments: ${world.roads.length}`);
  ok(world.rivers.length > 200, `river segments: ${world.rivers.length}`);
  ok(world.water.length > 20, `lakes and reservoirs: ${world.water.length}`);
  ok(world.land.length > 500, `land-use areas: ${world.land.length}`);
  console.log('     airfields: ' + world.airports.map(a => `${a.n[2]} [${a.icao || '-'}] rwy ${a.runways.length}`).join('; '));
  for (const [code, lat, lon] of [['Dushanbe', 38.543, 68.825], ['Khujand', 40.215, 69.695], ['Bokhtar', 37.866, 68.865], ['Kulob', 37.988, 69.805], ['Khorog', 37.502, 71.513]]) {
    const a = world.airports.find(x => Math.hypot((x.lat - lat) * 111, (x.lon - lon) * 88) < 6 && x.runways.length);
    console.log('     ' + code + ' runway: ' + (a ? a.runways.map(r => { const len = Math.hypot((r.b[0] - r.a[0]) * MLAT, (r.b[1] - r.a[1]) * MLON * 0.78); return `${Math.round(len)} m at ${((r.a[0] + r.b[0]) / 2).toFixed(4)},${((r.a[1] + r.b[1]) / 2).toFixed(4)}`; }).join(' / ') : 'not found in OSM'));
  }
  console.log('     buildings: ' + world.cities.map(c => c.id + ' ' + c.count).join(', '));
  ok(count('dushanbe') > 10000, `Dushanbe buildings: ${count('dushanbe')}`);
  for (const [n, lat, lon, lo, hi] of [['Dushanbe', 38.56, 68.787, 700, 950], ['Khujand', 40.283, 69.622, 280, 450], ['Khorog', 37.49, 71.553, 1900, 2500], ['Murghob', 38.17, 73.965, 3500, 3800], ['Ismoil Somoni peak', 38.943, 72.016, 6800, 7600]]) ok(h(lat, lon) >= lo && h(lat, lon) <= hi, `elevation at ${n}: ${h(lat, lon)} m`);
  return problems;
}

module.exports = { convert, check, simplify, box, png, enc, ringArea, inside, buildingKind, joinRunways, features, outerRings, buildingHeight };
if (require.main === module) {
  const [work, out] = process.argv.slice(2);
  convert(work, out).then(res => {
    const problems = check(res);
    const size = f => (fs.statSync(path.join(out, f)).size / 1e6).toFixed(1) + ' MB';
    console.log(`     world.json ${size('world.json')}, dem.bin ${size('dem.bin')}`);
    if (problems.length && !process.argv.includes('--no-checks')) process.exit(1);
  }).catch(e => { console.error(e); process.exit(1); });
}
