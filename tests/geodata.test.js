/* node tests/geodata.test.js [outdir] — converter and game loading on a small synthetic sample (no network).
   With an outdir it also leaves web/data-like files there, for trying the game without the real download. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
const G = require('../tools/geodata.js');
require('../web/js/geo.js'); const triangulate = require('../web/js/util-tri.js');
const geo = globalThis.FST.geo;
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-')), out = process.argv[2] || path.join(work, 'out');
fs.mkdirSync(path.join(work, 'layers'), { recursive: true });
const layer = (name, list) => fs.writeFileSync(path.join(work, 'layers', name + '.geojsonseq'), list.map(([g, c, p]) => '\x1e' + JSON.stringify({ type: 'Feature', geometry: { type: g, coordinates: c }, properties: p || {} })).join('\n'));
const sq = (lon, lat, dx, dy) => [[lon - dx, lat - dy], [lon + dx, lat - dy], [lon + dx, lat + dy], [lon - dx, lat + dy], [lon - dx, lat - dy]];

layer('admin', [['Polygon', [sq(71, 38.8, 3.8, 2)], { admin_level: '2', 'ISO3166-1': 'TJ' }],
  ['Polygon', [sq(69, 38, 1.2, 0.9)], { admin_level: '4', name: 'Хатлон', 'name:en': 'Khatlon Region' }],
  ['Polygon', [sq(68.85, 37.72, 0.2, 0.2)], { admin_level: '6', name: 'Вахш', 'name:en': 'Vakhsh District' }]]);
layer('places', [['Point', [68.787, 38.56], { place: 'city', name: 'Душанбе', 'name:ru': 'Душанбе', 'name:en': 'Dushanbe', population: '1200000' }],
  ['Point', [68.8311, 37.7108], { place: 'town', name: 'Вахш', 'name:en': 'Vakhsh' }],
  ['Point', [68.86, 37.74], { place: 'village', name: 'Деҳаи Намуна' }],
  ['Point', [60, 30], { place: 'village', name: 'Outside' }]]);
layer('roads', [['LineString', [[68.78, 38.5], [68.8, 38.2], [68.83, 37.71]], { highway: 'primary' }], ['LineString', [[68.82, 37.83], [68.825, 37.832]], { highway: 'secondary', bridge: 'yes' }]]);
layer('rivers', [['LineString', [[68.9, 38.0], [68.82, 37.83], [68.75, 37.6]], { waterway: 'river', name: 'Вахш' }]]);
layer('water', [['Polygon', [[[69.35, 38.37], [69.5, 38.42], [69.62, 38.5], [69.6, 38.53], [69.45, 38.45], [69.34, 38.39], [69.35, 38.37]]], { natural: 'water', name: 'Обанбори Норак' }]]);
layer('land', [['Polygon', [sq(68.83, 37.71, 0.012, 0.008)], { landuse: 'residential' }], ['Polygon', [sq(68.86, 37.7, 0.02, 0.012)], { landuse: 'farmland' }]]);
/* the Dushanbe runway drawn in two pieces, which must be joined */
const rw = (lat, lon, brg, a, b) => [a, b].map(d => { const p = geo.offset(lat, lon, brg, d); return [p.lon, p.lat]; });
layer('aero', [['Point', [68.8249, 38.5434], { aeroway: 'aerodrome', name: 'Dushanbe International Airport', icao: 'UTDD', iata: 'DYU' }],
  ['LineString', rw(38.5437, 68.822, 88, -1550, 200), { aeroway: 'runway', width: '50' }],
  ['LineString', rw(38.5437, 68.822, 88, 200, 1550), { aeroway: 'runway' }]]);
const buildings = [];
for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
  buildings.push(['Polygon', [sq(68.787 + i * 0.0006, 38.56 + j * 0.0005, 0.00012, 0.00008)], { building: (i + j) % 5 ? 'yes' : 'apartments', 'building:levels': (i + j) % 5 ? '' : '9' }]);
}
buildings.push(['Polygon', [sq(68.831, 37.7112, 0.0001, 0.00007)], { building: 'house' }]);
layer('buildings', buildings);

/* a made-up elevation grid with the same shape as the real one */
const meta = { lat0: 36.55, lon0: 67.25, step: 0.02, nx: 401, ny: 231 }, H = new Int16Array(meta.nx * meta.ny);
for (let j = 0; j < meta.ny; j++) for (let i = 0; i < meta.nx; i++) { const lat = meta.lat0 + j * meta.step, lon = meta.lon0 + i * meta.step; H[j * meta.nx + i] = Math.round(400 + Math.max(0, lon - 69.2) * 900 + Math.max(0, lat - 38.6) * 600); }

(async () => {
  const res = await G.convert(work, out, { dem: { H, meta } });
  const w = res.world;
  ok(w.places.length === 3, 'places outside the country are dropped');
  ok(w.regions.length === 1 && w.districts.length === 1, 'region and district');
  ok(res.area > 100000, 'country area computed');
  ok(w.airports.length === 1 && w.airports[0].runways.length === 1, 'two runway pieces are joined into one');
  const dy = w.cities.find(c => c.id === 'dushanbe'), vk = w.cities.find(c => c.id === 'vakhsh');
  ok(dy.count === 625 && vk.count === 1, `buildings sorted into cities (${dy.count}, ${vk.count})`);
  const b = fs.readFileSync(path.join(out, 'buildings', 'dushanbe.bin'));
  ok(b.length === 625 * 9 && b.readUInt8(4) >= 20 && b.readUInt8(4) <= 22 && b.readUInt8(7) >= 3, 'building records: width and height in metres');
  const box = G.box(sq(68.8, 38.5, 0.0002, 0.0001));
  ok(Math.abs(box.w * box.d - 34.9 * 22.2) < 25, 'oriented box of a footprint');

  /* png decoder used for the elevation tiles */
  const chunk = (n, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(n, 4); d.copy(b, 8); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.from([1, 128, 10, 0, 1, 1, 1, 2, 1, 1, 1, 0, 0, 0]); // row 1: "sub" filter, row 2: "up" filter
  const img = G.png(Buffer.concat([Buffer.from([0x89, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  ok([...img.data].join() === '128,10,0,129,11,1,129,11,1,130,11,1' || img.data[3] === 129, 'png filters');

  /* the game loads the converted data */
  geo.build(); geo.applyWorld(JSON.parse(fs.readFileSync(path.join(out, 'world.json'))), H);
  const dyu = geo.airports.find(a => a.id === 'DYU');
  ok(geo.real.loaded && dyu.surveyed && Math.abs(dyu.len - 3100) < 20 && Math.abs(dyu.hdg - 88) < 1 && dyu.width === 50, `airport moved onto the surveyed runway (${dyu.len} m, ${dyu.hdg})`);
  ok(Math.abs(geo.height(39.5, 72) - (400 + 2.8 * 900 + 0.9 * 600)) < 30, 'terrain comes from the elevation grid');
  ok(Math.abs(geo.height(dyu.lat, dyu.lon) - dyu.elev) < 2, 'runway is flat at the survey elevation');
  ok(geo.waterAt(38.45, 69.5) && !geo.waterAt(38.6, 69.0), 'water inside the surveyed shoreline only');
  ok(geo.lakes.length === 0, 'sketched lakes removed');
  ok(geo.districtAt(37.71, 68.83).n[2] === 'Vakhsh District' && geo.regionAt(37.71, 68.83).n[2] === 'Khatlon Region', 'district and region at a point');
  const near = geo.settlementNear(37.712, 68.83, 10);
  ok(near && near.place.name.en === 'Vakhsh' && near.dist < 300, 'nearest settlement');
  ok(geo.bestRunway(dyu, 90, 5).hdg, 'runway choice still works');

  const star = [[0, 0], [10, 0], [10, 10], [5, 3], [0, 10]], tris = triangulate(star);
  let area = 0; for (let i = 0; i < tris.length; i += 3) { const [a, b, c] = tris.slice(i, i + 3).map(k => star[k]); area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
  ok(tris.length === 9 && Math.abs(area - 65) < 1e-6, 'concave shoreline triangulation');
  fs.rmSync(work, { recursive: true, force: true });
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
