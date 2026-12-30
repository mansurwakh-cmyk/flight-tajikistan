// Builds the downloadable region packs: finer elevation (tiles of zoom 11) and the real building footprints of every
// village outside the cities that ship with the game. Run after tools/geodata.sh:  node tools/packs.js <workdir> <outdir>
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const G = require('./geodata.js');
const D = Math.PI / 180, MLAT = 110950, MLON = 111320, Z = 11, PART = 1000000;
const T = (tj, ru, en) => ({ tj, ru, en });

/* box: [south, west, north, east]; step: degrees between elevation samples */
const PACKS = [
  { id: 'dushanbe', box: [38.30, 68.15, 38.90, 69.15], step: 0.001, name: T('Душанбе ва водии Ҳисор', 'Душанбе и Гиссарская долина', 'Dushanbe and the Hisor valley') },
  { id: 'vakhsh', box: [37.05, 68.35, 38.15, 69.25], step: 0.001, name: T('Вахш', 'Вахш', 'Vakhsh') },
  { id: 'norak', box: [38.15, 69.05, 38.85, 69.90], step: 0.001, name: T('Норак', 'Нурек', 'Norak') },
  { id: 'khatlon', box: [36.90, 67.70, 38.45, 70.45], step: 0.0011, name: T('Вилояти Хатлон', 'Хатлонская область', 'Khatlon region') },
  { id: 'sughd', box: [38.90, 67.30, 41.05, 70.85], step: 0.0012, name: T('Вилояти Суғд', 'Согдийская область', 'Sughd region') },
  { id: 'gbao', box: [36.65, 70.30, 39.45, 75.20], step: 0.0013, name: T('ВМКБ (Бадахшон)', 'ГБАО (Бадахшан)', 'GBAO (Badakhshan)') },
  { id: 'pamir', box: [38.30, 71.50, 39.50, 73.60], step: 0.0008, name: T('Помири баланд', 'Высокий Памир', 'High Pamir') }
];
const describe = n => T(`Релефи дақиқтар (${n} м) ва биноҳои воқеии деҳаҳо`, `Более точный рельеф (${n} м) и настоящие здания сёл`, `Finer terrain (${n} m) and the real buildings of the villages`);

const tileX = (lon, n) => (lon + 180) / 360 * n;
const tileY = (lat, n) => (1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2 * n;

async function download(work, x, y) {
  const file = path.join(work, 'dem', `${Z}_${x}_${y}.png`);
  if (!fs.existsSync(file)) {
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); break;
      } catch (e) { if (attempt >= 5) throw new Error(`elevation tile ${x}/${y}: ${e.message}`); await new Promise(res => setTimeout(res, attempt * 2000)); }
    }
  }
  return G.png(fs.readFileSync(file));
}

/* returns (lat0, lon0, step, nx, ny) -> Int16Array of heights */
function elevation(work) {
  fs.mkdirSync(path.join(work, 'dem'), { recursive: true });
  return async function grid(lat0, lon0, step, nx, ny) {
    const n = 2 ** Z, tiles = new Map(), want = [];
    const x0 = Math.floor(tileX(lon0, n) - 0.01), x1 = Math.floor(tileX(lon0 + (nx - 1) * step, n) + 0.01);
    const y0 = Math.floor(tileY(lat0 + (ny - 1) * step, n) - 0.01), y1 = Math.floor(tileY(lat0, n) + 0.01);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) want.push([x, y]);
    let next = 0;
    await Promise.all(Array.from({ length: 8 }, async () => { while (next < want.length) { const [x, y] = want[next++]; tiles.set(x + ',' + y, await download(work, x, y)); } }));
    const H = new Int16Array(nx * ny);
    const at = (px, py) => {
      const t = tiles.get(Math.floor(px / 256) + ',' + Math.floor(py / 256)); if (!t) return null;
      const o = ((py % 256) * 256 + (px % 256)) * t.bpp; return t.data[o] * 256 + t.data[o + 1] + t.data[o + 2] / 256 - 32768;
    };
    for (let j = 0; j < ny; j++) {
      const fy = tileY(lat0 + j * step, n) * 256 - 0.5, y = Math.floor(fy), v = fy - y;
      for (let i = 0; i < nx; i++) {
        const fx = tileX(lon0 + i * step, n) * 256 - 0.5, x = Math.floor(fx), u = fx - x;
        const a = at(x, y), b = at(x + 1, y), c = at(x, y + 1), d = at(x + 1, y + 1), base = a ?? b ?? c ?? d ?? 0;
        H[j * nx + i] = Math.round(((a ?? base) * (1 - u) + (b ?? base) * u) * (1 - v) + ((c ?? base) * (1 - u) + (d ?? base) * u) * v);
      }
    }
    return H;
  };
}

/* in a village a big footprint with no tags is a courtyard house, not a block of flats */
function villageKind(t, w, d) {
  const kind = G.buildingKind(t, w, d);
  return kind === 1 && !/^(apartments|dormitory)$/.test(t.building) && !(parseFloat(t['building:levels']) > 2) ? 0 : kind;
}

/* every mapped building outside the shipped city boxes, grouped in cells of a tenth of a degree */
async function villageBuildings(features, cities) {
  const boxes = cities.map(c => Object.assign({ k: Math.cos(c.lat * D) }, c)), cells = new Map();
  for await (const f of features) {
    for (const ring of G.outerRings(f.geometry)) {
      if (ring.length < 4) continue;
      const [lon0, lat0] = ring[0];
      if (boxes.some(c => Math.abs(lat0 - c.lat) * MLAT < c.km * 1000 && Math.abs(lon0 - c.lon) * MLON * c.k < c.km * 1000)) continue;
      const b = G.box(ring); if (!b || b.w * b.d < 20) continue;
      const i = Math.floor(b.lat * 10), j = Math.floor(b.lon * 10), id = 'pk' + i + '_' + j;
      let cell = cells.get(id);
      if (!cell) cells.set(id, cell = { id, lat: (i + 0.5) / 10, lon: (j + 0.5) / 10, rec: [] });
      const kind = villageKind(f.properties, b.w, b.d), x = (b.lon - cell.lon) * MLON * Math.cos(cell.lat * D), z = (b.lat - cell.lat) * MLAT;
      cell.rec.push([Math.round(x), Math.round(z), Math.min(255, Math.round(b.w)), Math.min(255, Math.round(b.d)), Math.round(b.ang / Math.PI * 255) & 255,
        Math.min(255, Math.round(G.buildingHeight(f.properties, kind, b.w, b.d, cell.rec.length))), kind]);
    }
  }
  return cells;
}

/* one pack: elevation as row-wise differences (they compress far better), then the building records, gzipped and split */
async function buildPack(spec, grid, cells, out) {
  const [s, w, n, e] = spec.box, nx = Math.round((e - w) / spec.step) + 1, ny = Math.round((n - s) / spec.step) + 1;
  const H = await grid(s, w, spec.step, nx, ny), diff = new Int16Array(H.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) diff[j * nx + i] = H[j * nx + i] - (i ? H[j * nx + i - 1] : 0);
  const mine = [...cells.values()].filter(c => c.lat >= s && c.lat <= n && c.lon >= w && c.lon <= e).sort((a, b) => (a.id < b.id ? -1 : 1));
  const total = mine.reduce((t, c) => t + c.rec.length, 0), bld = Buffer.alloc(total * 9);
  let o = 0;
  for (const c of mine) for (const r of c.rec) { bld.writeInt16LE(r[0], o); bld.writeInt16LE(r[1], o + 2); for (let j = 2; j < 7; j++) bld[o + 2 + j] = r[j]; o += 9; }
  const raw = Buffer.concat([Buffer.from(diff.buffer), bld]), packed = zlib.gzipSync(raw, { level: 9 });
  const meta = { dem: { lat0: s, lon0: w, step: spec.step, nx, ny }, cells: mine.map(c => [c.id, c.lat, c.lon, c.rec.length]) };
  const version = crypto.createHash('sha256').update(raw).update(JSON.stringify(meta)).digest('hex').slice(0, 12), parts = [];
  for (let p = 0; p * PART < packed.length; p++) {
    const chunk = packed.subarray(p * PART, (p + 1) * PART), file = `${spec.id}-${version}-${p}.bin`;
    fs.writeFileSync(path.join(out, file), chunk);
    parts.push({ file, size: chunk.length, sha256: crypto.createHash('sha256').update(chunk).digest('hex') });
  }
  const metres = Math.round(spec.step * 100000 / 5) * 5;
  return Object.assign({ id: spec.id, version, name: spec.name, desc: describe(metres), box: spec.box, buildings: total, raw: raw.length, size: packed.length, parts }, meta);
}

const ATTRIBUTION = 'Buildings: © OpenStreetMap contributors, Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright\nElevation: Terrain Tiles on AWS (Mapzen; SRTM, GMTED and others) — https://registry.opendata.aws/terrain-tiles/\n';

async function build(out, specs, grid, features, cities) {
  fs.mkdirSync(out, { recursive: true });
  const cells = await villageBuildings(features, cities), packs = [];
  for (const spec of specs) {
    const p = await buildPack(spec, grid, cells, out); packs.push(p);
    console.log(`     ${p.id}: ${p.dem.nx}x${p.dem.ny} heights, ${p.buildings} buildings in ${p.cells.length} cells, ${(p.size / 1e6).toFixed(1)} MB (${(p.raw / 1e6).toFixed(1)} MB unpacked), ${p.parts.length} parts`);
  }
  const index = { v: 1, built: new Date().toISOString().slice(0, 10), attribution: ATTRIBUTION, packs };
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index));
  fs.writeFileSync(path.join(out, 'ATTRIBUTION.txt'), ATTRIBUTION);
  return index;
}

module.exports = { build, buildPack, villageBuildings, villageKind, PACKS };
if (require.main === module) {
  const [work, out] = process.argv.slice(2);
  const grid = elevation(work);
  build(out, PACKS, grid, G.features(path.join(work, 'layers', 'buildings.geojsonseq')), require('./cities.json')).then(async index => {
    /* the build fails if the data is wrong: known places, and packs that would be empty */
    const problems = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) problems.push(m); };
    for (const [id, lat, lon, lo, hi] of [['dushanbe', 38.56, 68.787, 700, 950], ['norak', 38.39, 69.33, 600, 1100], ['pamir', 38.943, 72.016, 6900, 7600], ['gbao', 38.17, 73.965, 3500, 3800], ['sughd', 40.283, 69.622, 280, 450], ['vakhsh', 37.71, 68.83, 360, 520]]) {
      const p = index.packs.find(x => x.id === id), m = p.dem, h = (await grid(m.lat0 + Math.round((lat - m.lat0) / m.step) * m.step, m.lon0 + Math.round((lon - m.lon0) / m.step) * m.step, m.step, 1, 1))[0];
      ok(h >= lo && h <= hi, `${id}: elevation ${h} m at ${lat}, ${lon}`);
    }
    for (const p of index.packs) ok(p.buildings > 500 || p.id === 'pamir', `${p.id}: ${p.buildings} village buildings`);
    if (problems.length) process.exit(1);
  }).catch(e => { console.error(e); process.exit(1); });
}
